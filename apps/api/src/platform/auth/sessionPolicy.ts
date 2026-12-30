import {
  expandPermissionKeys,
  findPermission,
  SELF_SERVICE_PERMISSIONS,
  SYSTEM_ROLES,
} from '../access/catalog/accessCatalog.js';
import type { AccessOverview, CompanyAccess } from '../access/types/access.types.js';
import { UnauthorizedError } from '../../app/errors/AppError.js';

/**
 * How long an Email OTP sign-in lasts (ADR-034). The more a user can reach,
 * the sooner they must verify again. Decided from effective permissions, never
 * from a role name, so custom roles are covered.
 */
export type SessionTier = 'standard' | 'elevated' | 'admin';

export const SESSION_TTL_HOURS: Record<SessionTier, number> = {
  /** Self-service and what the system Manager role grants. */
  standard: 30 * 24,
  /** Any other company permission: HR, payroll, compensation, reports, settings. */
  elevated: 7 * 24,
  /** Super Admin, Tenant Admin, and anyone who can change company administration. */
  admin: 24,
};

/** Review/development password sign-in proves less than an emailed code, so it stays short. */
export const PASSWORD_SESSION_TTL_HOURS = 24;

const HOUR_MS = 60 * 60 * 1000;

/** Read when needed: modules can add permissions to system roles at startup. */
function standardPermissions(): Set<string> {
  const manager = SYSTEM_ROLES.find((r) => r.code === 'manager');
  return new Set(
    expandPermissionKeys([...(manager?.permissions ?? []), ...SELF_SERVICE_PERMISSIONS]),
  );
}

function changesCompanyAdministration(permission: string): boolean {
  const definition = findPermission(permission);
  return definition?.group === 'company_administration' && definition.action !== 'view';
}

export function sessionTierForCompany(access: CompanyAccess): SessionTier {
  if (access.isTenantAdmin || access.isPlatformOversight) return 'admin';
  if (access.permissions.some(changesCompanyAdministration)) return 'admin';
  const standard = standardPermissions();
  return access.permissions.every((p) => standard.has(p)) ? 'standard' : 'elevated';
}

/** The strictest tier across everything the user can enter. */
export function sessionTierForOverview(overview: AccessOverview): SessionTier {
  if (overview.user.isSuperAdmin || overview.isTenantAdmin) return 'admin';
  const tiers = overview.companies.map(sessionTierForCompany);
  if (tiers.includes('admin')) return 'admin';
  return tiers.includes('elevated') ? 'elevated' : 'standard';
}

/**
 * Rejects a session older than the user's CURRENT access allows. Expiry is set
 * at sign-in, so without this a user promoted during a 30-day session would
 * keep it with their new access.
 */
export function assertSessionFresh(startedAt: Date | undefined, tier: SessionTier): void {
  if (!startedAt) return;
  if (Date.now() - startedAt.getTime() > SESSION_TTL_HOURS[tier] * HOUR_MS) {
    throw new UnauthorizedError(
      'Please sign in again to continue with your current access.',
      'SESSION_REVERIFICATION_REQUIRED',
    );
  }
}
