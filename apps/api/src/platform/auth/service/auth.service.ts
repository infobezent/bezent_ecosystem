import { authRepository, AuthRepository } from '../repository/auth.repository.js';
import { auditService, AuditService } from '../../audit/service/audit.service.js';
import {
  accessResolverService,
  AccessResolverService,
} from '../../access/service/accessResolver.service.js';
import { generateSessionToken, isWellFormedSessionToken, verifyPassword } from '../security.js';
import { isReviewPasswordAuthEnabled } from '../../../app/config/env.js';
import {
  UnauthorizedError,
  ForbiddenError,
  SessionCreationError,
} from '../../../app/errors/AppError.js';
import {
  assertSessionFresh,
  PASSWORD_SESSION_TTL_HOURS,
  SESSION_TTL_HOURS,
  sessionTierForOverview,
} from '../sessionPolicy.js';
import type { AuthenticatedUser, LoginResult } from '../types/auth.types.js';
import type { User } from '../../../db/schema.js';

const DUMMY_SALT = '00000000000000000000000000000000';
const DUMMY_HASH = '0'.repeat(128);

/**
 * Platform sessions (ADR-018). Provides session issuance for verified identities:
 * primary production sign-in via Email OTP, and gated review/dev password authentication.
 * Authorization is never decided here; it is resolved per request (ADR-017).
 */
export class AuthService {
  constructor(
    private readonly repo: AuthRepository = authRepository,
    private readonly audit: AuditService = auditService,
    private readonly access: AccessResolverService = accessResolverService,
  ) {}

  /**
   * Authenticates a user with email + password in approved review/development environments.
   * Gated strictly server-side; fails closed in production.
   * Constant-time verification prevents username enumeration.
   */
  async passwordLogin(email: string, password: string): Promise<LoginResult> {
    if (!isReviewPasswordAuthEnabled()) {
      throw new ForbiddenError('Password login is not available in this environment');
    }

    const user = await this.repo.findUserByEmail(email);
    if (!user || !user.passwordHash || !user.salt) {
      verifyPassword(password, DUMMY_HASH, DUMMY_SALT);
      throw new UnauthorizedError('Invalid email or password');
    }

    const isMatch = verifyPassword(password, user.passwordHash, user.salt);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return this.issueSession(user, 'password');
  }

  /**
   * Opens a session for an already-verified identity and resolves what it may
   * reach: platform workspaces, companies, roles, permissions and workspaces.
   */
  async issueSession(
    user: User,
    method: 'email_otp' | 'password' = 'email_otp',
  ): Promise<LoginResult> {
    if (user.status === 'suspended') {
      throw new ForbiddenError('Account is suspended. Please contact administrator.');
    }
    if (user.status !== 'active') {
      throw new UnauthorizedError('Account is inactive.');
    }

    const authenticatedUser = await this.toAuthenticatedUser(user);

    // Resolved before the session is stored: access decides how long it lasts.
    let access;
    try {
      access = await this.access.resolveOverview(authenticatedUser);
    } catch (err) {
      console.error('[auth] Failed to initialize session and resolve access overview:', err);
      throw new SessionCreationError(
        'Unable to initialize user workspace session. Please try again shortly or contact your administrator.',
      );
    }

    const token = generateSessionToken();
    const tierTtlHours = SESSION_TTL_HOURS[sessionTierForOverview(access)];
    const ttlHours =
      method === 'password' ? Math.min(PASSWORD_SESSION_TTL_HOURS, tierTtlHours) : tierTtlHours;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    await this.repo.createSession(user.id, token, expiresAt);
    await this.repo.updateLastLogin(user.id);

    await this.audit.logEvent({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'user_logged_in',
      targetType: 'user',
      targetId: user.id,
      metadata: { method },
    });

    // Landing destination follows the workspaces the user's effective
    // permissions actually grant, never a role name.
    const workspaces = new Set(access.companies.flatMap((c) => c.workspaces));
    const isTenantAdmin = Boolean(
      access.isTenantAdmin || access.companies.some((c) => c.isTenantAdmin),
    );
    const defaultDestination = user.isSuperAdmin
      ? '/super-admin'
      : isTenantAdmin
        ? '/tenant-admin'
        : workspaces.has('company_admin')
          ? '/company-admin'
          : workspaces.has('hrms')
            ? '/hrms/dashboard'
            : workspaces.has('ess')
              ? '/ess'
              : '/hrms/dashboard';

    return {
      token,
      user: authenticatedUser,
      expiresAt: expiresAt.toISOString(),
      defaultDestination,
      access,
    };
  }

  async logout(token: string, userId?: string, email?: string): Promise<void> {
    await this.repo.revokeSession(token);
    if (userId) {
      await this.audit.logEvent({
        actorUserId: userId,
        actorEmail: email,
        action: 'user_logged_out',
        // Never record any part of the session token.
        targetType: 'user',
        targetId: userId,
      });
    }
  }

  async validateToken(token: string): Promise<AuthenticatedUser> {
    return (await this.authenticate(token)).user;
  }

  /** Validates a token and also reports when its session began (ADR-034 age checks). */
  async authenticate(token: string): Promise<{ user: AuthenticatedUser; sessionStartedAt: Date }> {
    // Only raw tokens as issued are accepted; a stored digest is never a credential.
    if (!isWellFormedSessionToken(token)) {
      throw new UnauthorizedError('Session expired or invalid');
    }
    const session = await this.repo.findActiveSession(token);
    if (!session) {
      throw new UnauthorizedError('Session expired or invalid');
    }

    const { user } = session;
    if (user.status !== 'active') {
      throw new ForbiddenError('Account is not active');
    }
    if (user.isSuperAdmin) assertSessionFresh(session.createdAt, 'admin');

    return { user: await this.toAuthenticatedUser(user), sessionStartedAt: session.createdAt };
  }

  private async toAuthenticatedUser(user: User): Promise<AuthenticatedUser> {
    const memberships = await this.repo.getUserMemberships(user.id);
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      status: user.status,
      isSuperAdmin: user.isSuperAdmin,
      memberships: memberships.map((m) => ({
        tenantId: m.tenantId,
        companyId: m.companyId,
        role: m.role,
        status: m.status,
        companyName: m.companyName,
        companyCode: m.companyCode,
        companyStatus: m.companyStatus,
        tenantName: m.tenantName,
        tenantStatus: m.tenantStatus,
      })),
    };
  }
}

export const authService = new AuthService();
