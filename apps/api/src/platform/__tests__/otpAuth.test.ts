import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../db/connection.js';
import { env, assertProductionAuthConfig } from '../../app/config/env.js';
import {
  auditLogs,
  authOtpChallenges,
  companies,
  emailOutbox,
  employees,
  memberships,
  roleAssignments,
  rolePermissions,
  roles,
  sessions,
  tenants,
  users,
} from '../../db/schema.js';
import { hashPassword, hashSessionToken } from '../auth/security.js';
import { emailOutboxRepository } from '../email/repository/emailOutbox.repository.js';
import { OTP_MAX_ATTEMPTS, OtpAuthService } from '../auth/service/otpAuth.service.js';
import { otpRepository } from '../auth/repository/otp.repository.js';
import { authRepository } from '../auth/repository/auth.repository.js';
import { authService } from '../auth/service/auth.service.js';
import { SESSION_TTL_HOURS } from '../auth/sessionPolicy.js';
import { auditService } from '../audit/service/audit.service.js';
import type { EmailService } from '../email/service/email.service.js';

/**
 * ADR-018: one passwordless Email OTP flow for every BEZENT user. Runs with the
 * development `outbox` email transport, reading codes from `email_outbox`.
 */
describe.skipIf(!isDatabaseConfigured)('Email OTP authentication (ADR-018)', () => {
  const app = createApp();
  const tenantId = 'tent_otp';
  const companyId = 'comp_otp';
  const email = (name: string) => `otp_${name}@otp.example`;

  const USERS = {
    superAdmin: 'superadmin',
    companyAdmin: 'companyadmin',
    hr: 'hr',
    manager: 'manager',
    employee: 'employee',
    custom: 'custom',
    lockout: 'lockout',
    singleUse: 'singleuse',
    expiry: 'expiry',
    cooldown: 'cooldown',
    suspended: 'suspended',
    suspendedLater: 'suspendedlater',
    emailFailure: 'emailfailure',
    uat: 'uat',
    cookieVerify: 'cookieverify',
    cookieLogout: 'cookielogout',
  } as const;
  const UNKNOWN = email('nobody');
  const allEmails = [...Object.values(USERS).map(email), UNKNOWN];

  const requestCode = (address: string) =>
    request(app).post('/api/v1/platform/auth/otp/request').send({ email: address });
  const verify = (challengeId: string, code: string) =>
    request(app).post('/api/v1/platform/auth/otp/verify').send({ challengeId, code });

  async function codeSentTo(address: string): Promise<string> {
    const message = await emailOutboxRepository.latestFor(address);
    const match = message?.bodyText.match(/\b(\d{6})\b/);
    if (!match?.[1]) throw new Error(`No OTP email found for ${address}`);
    return match[1];
  }

  async function signIn(address: string) {
    const requested = await requestCode(address);
    expect(requested.status).toBe(202);
    const code = await codeSentTo(address);
    return verify(requested.body.data.challengeId, code);
  }

  beforeAll(async () => {
    const db = getDb();
    await db.delete(authOtpChallenges).where(inArray(authOtpChallenges.email, allEmails));
    await db.delete(emailOutbox).where(inArray(emailOutbox.recipient, allEmails));

    await db
      .insert(tenants)
      .values({ id: tenantId, name: 'OTP Tenant', status: 'active' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'OTP Company', code: 'OTPCO', status: 'active' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    // Password columns are still NOT NULL (additive schema); they grant nothing.
    const unused = hashPassword('unused-by-otp');
    for (const [key, name] of Object.entries(USERS)) {
      await db
        .insert(users)
        .values({
          id: `usr_otp_${name}`,
          email: email(name),
          passwordHash: unused.hash,
          salt: unused.salt,
          firstName: 'Otp',
          lastName: name,
          status: key === 'suspended' ? 'suspended' : 'active',
          isSuperAdmin: key === 'superAdmin',
        })
        .onDuplicateKeyUpdate({
          set: { status: key === 'suspended' ? 'suspended' : 'active' },
        });
    }

    const grants: Array<[string, string]> = [
      [USERS.companyAdmin, 'role_sys_company_admin'],
      [USERS.hr, 'role_sys_hr_manager'],
      [USERS.manager, 'role_sys_manager'],
      [USERS.employee, 'role_sys_employee'],
      [USERS.custom, 'role_otp_custom'],
      [USERS.uat, 'role_sys_manager'],
      [USERS.cookieVerify, 'role_sys_manager'],
      [USERS.cookieLogout, 'role_sys_manager'],
    ];
    await db
      .insert(roles)
      .values({
        id: 'role_otp_custom',
        tenantId,
        companyId,
        code: 'custom_otp_auditor',
        name: 'OTP Auditor',
        isSystem: false,
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await db
      .insert(rolePermissions)
      .values(
        ['company.profile.read', 'company.audit.read'].map((permissionId, i) => ({
          id: `rp_otp_custom_${i}`,
          tenantId,
          companyId,
          roleId: 'role_otp_custom',
          permissionId,
        })),
      )
      .onDuplicateKeyUpdate({ set: { tenantId } });

    for (const [name, roleId] of grants) {
      const userId = `usr_otp_${name}`;
      await db
        .insert(memberships)
        .values({
          id: `mem_otp_${name}`,
          userId,
          tenantId,
          companyId,
          role: 'user',
          status: 'active',
        })
        .onDuplicateKeyUpdate({ set: { status: 'active' } });
      await db
        .insert(roleAssignments)
        .values({ id: `ra_otp_${name}`, userId, roleId, tenantId, companyId, status: 'active' })
        .onDuplicateKeyUpdate({ set: { status: 'active' } });
    }

    await db
      .insert(employees)
      .values({
        id: 'emp_otp_employee',
        tenantId,
        companyId,
        userId: `usr_otp_${USERS.employee}`,
        employeeNumber: 'OTP-001',
        firstName: 'Otp',
        email: email(USERS.employee),
        joiningDate: '2025-01-01',
        employmentStatus: 'active',
      })
      .onDuplicateKeyUpdate({ set: { employmentStatus: 'active' } });
  });

  describe('One flow for every role', () => {
    it('signs in a Super Admin without any company membership', async () => {
      const res = await signIn(email(USERS.superAdmin));
      expect(res.status).toBe(200);
      expect(res.body.data.access.platformWorkspaces).toEqual(['super_admin']);
      expect(res.body.data.access.companies).toEqual([]);
      expect(res.body.data.defaultDestination).toBe('/super-admin');
    });

    it.each([
      ['Company Admin', USERS.companyAdmin, ['company_admin']],
      ['HR', USERS.hr, ['hrms']],
      ['Manager', USERS.manager, ['hrms']],
      ['Employee (linked record)', USERS.employee, ['ess']],
      ['custom role', USERS.custom, ['company_admin']],
    ])(
      'signs in %s and resolves only its authorized workspaces',
      async (_label, name, expected) => {
        const res = await signIn(email(name));
        expect(res.status).toBe(200);
        const { access, token } = res.body.data;
        expect(access.platformWorkspaces).toEqual([]);
        expect(access.companies).toHaveLength(1);
        expect(access.companies[0].companyId).toBe(companyId);
        expect(access.companies[0].workspaces).toEqual(expected);

        // The same session works on protected APIs, re-validated per request.
        const me = await request(app)
          .get('/api/v1/platform/access')
          .set('Authorization', `Bearer ${token}`);
        expect(me.status).toBe(200);
        expect(me.body.data.companies[0].workspaces).toEqual(expected);
      },
    );

    it('stores only a digest of the issued session token', async () => {
      const res = await signIn(email(USERS.singleUse));
      expect(res.status).toBe(200);
      const token: string = res.body.data.token;
      const stored = await getDb()
        .select({ token: sessions.token })
        .from(sessions)
        .where(eq(sessions.token, hashSessionToken(token)));
      expect(stored).toHaveLength(1);
      const raw = await getDb().select().from(sessions).where(eq(sessions.token, token));
      expect(raw).toHaveLength(0);
    });
  });

  describe('Session length follows access (ADR-034)', () => {
    const HOUR_MS = 60 * 60 * 1000;
    const access = (token: string) =>
      request(app).get('/api/v1/platform/access').set('Authorization', `Bearer ${token}`);
    const companyContext = (token: string) =>
      request(app)
        .get('/api/v1/platform/access/context')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', companyId);
    const userByName = async (name: string) => (await authRepository.findUserByEmail(email(name)))!;

    it.each([
      ['Employee', USERS.employee, SESSION_TTL_HOURS.standard],
      ['Manager', USERS.manager, SESSION_TTL_HOURS.standard],
      ['HR', USERS.hr, SESSION_TTL_HOURS.elevated],
      ['custom role beyond a manager', USERS.custom, SESSION_TTL_HOURS.elevated],
      ['Company Admin', USERS.companyAdmin, SESSION_TTL_HOURS.admin],
      ['Super Admin', USERS.superAdmin, SESSION_TTL_HOURS.admin],
    ])('%s', async (_label, name, hours) => {
      const { expiresAt } = await authService.issueSession(await userByName(name));
      expect((new Date(expiresAt).getTime() - Date.now()) / HOUR_MS).toBeCloseTo(hours, 1);
    });

    it('keeps password sessions at 24 hours for everyone', async () => {
      const user = await userByName(USERS.employee);
      const { expiresAt } = await authService.issueSession(user, 'password');
      expect((new Date(expiresAt).getTime() - Date.now()) / HOUR_MS).toBeCloseTo(24, 1);
    });

    it('asks for a new code when a user gains access their session is too old for', async () => {
      const { token } = await authService.issueSession(await userByName(USERS.manager));
      await getDb()
        .update(sessions)
        .set({ createdAt: new Date(Date.now() - 8 * 24 * HOUR_MS) })
        .where(eq(sessions.token, hashSessionToken(token)));
      expect((await access(token)).status).toBe(200);
      expect((await companyContext(token)).status).toBe(200);

      const grantId = 'ra_otp_manager_promoted';
      await getDb()
        .insert(roleAssignments)
        .values({
          id: grantId,
          userId: `usr_otp_${USERS.manager}`,
          roleId: 'role_sys_hr_manager',
          tenantId,
          companyId,
          status: 'active',
        });
      try {
        for (const res of [await access(token), await companyContext(token)]) {
          expect(res.status).toBe(401);
          expect(res.body.error.code).toBe('SESSION_REVERIFICATION_REQUIRED');
        }
      } finally {
        await getDb().delete(roleAssignments).where(eq(roleAssignments.id, grantId));
      }
    });
  });

  describe('Session cookie (HttpOnly, cookie-hardening fix)', () => {
    function sessionSetCookie(res: request.Response): string | undefined {
      const header = res.headers['set-cookie'];
      const values = Array.isArray(header) ? header : header ? [header] : [];
      return values.find((c) => c.startsWith('bezent_session='));
    }

    it('sets an HttpOnly session cookie on verify, which alone authenticates further requests', async () => {
      const agent = request.agent(app);
      const requested = await agent
        .post('/api/v1/platform/auth/otp/request')
        .send({ email: email(USERS.cookieVerify) });
      expect(requested.status).toBe(202);
      const code = await codeSentTo(email(USERS.cookieVerify));
      const verified = await agent
        .post('/api/v1/platform/auth/otp/verify')
        .send({ challengeId: requested.body.data.challengeId, code });
      expect(verified.status).toBe(200);

      const sessionCookie = sessionSetCookie(verified);
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).toMatch(/HttpOnly/i);
      // The test environment is treated as local (same-site): Lax, not Secure.
      // Every deployed environment (including cross-origin UAT) gets
      // SameSite=None; Secure instead — see auth/cookies.ts.
      expect(sessionCookie).toMatch(/SameSite=Lax/i);
      expect(sessionCookie).not.toMatch(/Secure/i);

      // ADR-034: a manager's browser keeps the cookie for 30 days, so no daily code.
      const expires = new Date(sessionCookie!.match(/Expires=([^;]+)/i)![1]!).getTime();
      expect((expires - Date.now()) / (24 * 60 * 60 * 1000)).toBeCloseTo(30, 2);

      // The cookie alone (no Authorization header at all) authenticates.
      const me = await agent.get('/api/v1/platform/access');
      expect(me.status).toBe(200);
      expect(me.body.data.companies[0].workspaces).toEqual(['hrms']);
    });

    it('clears the session cookie on logout; the cleared cookie no longer authenticates', async () => {
      const agent = request.agent(app);
      const requested = await agent
        .post('/api/v1/platform/auth/otp/request')
        .send({ email: email(USERS.cookieLogout) });
      const code = await codeSentTo(email(USERS.cookieLogout));
      await agent
        .post('/api/v1/platform/auth/otp/verify')
        .send({ challengeId: requested.body.data.challengeId, code });

      const loggedOut = await agent.post('/api/v1/platform/auth/logout');
      expect(loggedOut.status).toBe(200);
      const clearedCookie = sessionSetCookie(loggedOut);
      expect(clearedCookie).toBeDefined();
      expect(clearedCookie).toMatch(/bezent_session=;/);

      const me = await agent.get('/api/v1/platform/access');
      expect(me.status).toBe(401);
    });
  });

  describe('Challenge security', () => {
    it('rejects unknown emails with Invalid email and sends nothing', async () => {
      const unknown = await requestCode(UNKNOWN);
      expect(unknown.status).toBe(400);
      expect(unknown.body.error.code).toBe('INVALID_EMAIL');
      expect(unknown.body.error.message).toBe('Invalid email');
      expect(await emailOutboxRepository.latestFor(UNKNOWN)).toBeNull();
    });

    it('locks a challenge after too many wrong codes, even for the right code afterwards', async () => {
      const requested = await requestCode(email(USERS.lockout));
      expect(requested.status).toBe(202);
      const [challenge] = await getDb()
        .select()
        .from(authOtpChallenges)
        .where(eq(authOtpChallenges.id, requested.body.data.challengeId));
      const code = await codeSentTo(email(USERS.lockout));
      const wrong = code === '000000' ? '111111' : '000000';

      for (let i = 1; i <= OTP_MAX_ATTEMPTS; i++) {
        const res = await verify(challenge!.id, wrong);
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe(i < OTP_MAX_ATTEMPTS ? 'OTP_INVALID' : 'OTP_LOCKED');
      }
      const late = await verify(challenge!.id, code);
      expect(late.status).toBe(401);
      expect(late.body.error.code).toBe('OTP_LOCKED');
    });

    it('accepts a code only once', async () => {
      // USERS.singleUse already signed in above; reuse that consumed challenge.
      const [challenge] = await getDb()
        .select()
        .from(authOtpChallenges)
        .where(eq(authOtpChallenges.email, email(USERS.singleUse)));
      expect(challenge!.status).toBe('consumed');
      const replay = await verify(challenge!.id, await codeSentTo(email(USERS.singleUse)));
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe('OTP_INVALID');
    });

    it('rejects expired codes', async () => {
      const requested = await requestCode(email(USERS.expiry));
      const code = await codeSentTo(email(USERS.expiry));
      await getDb()
        .update(authOtpChallenges)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(authOtpChallenges.id, requested.body.data.challengeId));
      const res = await verify(requested.body.data.challengeId, code);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_EXPIRED');
    });

    it('enforces the resend cooldown with Retry-After', async () => {
      expect((await requestCode(email(USERS.cooldown))).status).toBe(202);
      const again = await requestCode(email(USERS.cooldown));
      expect(again.status).toBe(429);
      expect(again.body.error.code).toBe('OTP_RATE_LIMITED');
      expect(Number(again.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('never emails a suspended account and rejects with Invalid email', async () => {
      const res = await requestCode(email(USERS.suspended));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_EMAIL');
      expect(res.body.error.message).toBe('Invalid email');
      expect(await emailOutboxRepository.latestFor(email(USERS.suspended))).toBeNull();
    });

    it('blocks an account suspended between request and verification', async () => {
      const requested = await requestCode(email(USERS.suspendedLater));
      const code = await codeSentTo(email(USERS.suspendedLater));
      const userId = `usr_otp_${USERS.suspendedLater}`;
      await getDb().update(users).set({ status: 'suspended' }).where(eq(users.id, userId));
      try {
        const res = await verify(requested.body.data.challengeId, code);
        expect(res.status).toBe(403);
      } finally {
        await getDb().update(users).set({ status: 'active' }).where(eq(users.id, userId));
      }
    });

    it('validates request payloads', async () => {
      expect((await requestCode('not-an-email')).status).toBe(400);
      expect((await verify('otp_x', '12ab56')).status).toBe(400);
    });

    it('still returns a challenge when the code email fails to send (e.g. a rejected provider call)', async () => {
      const failingEmail = {
        send: vi.fn().mockRejectedValue(new Error('Resend email delivery failed (403): sandbox')),
      } as unknown as EmailService;
      const service = new OtpAuthService(
        otpRepository,
        authRepository,
        authService,
        failingEmail,
        auditService,
      );

      const result = await service.requestCode(email(USERS.emailFailure), '127.0.0.1');
      expect(result.challengeId).toBeDefined();
      expect(failingEmail.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('UAT Fixed OTP support (temporary non-production mechanism)', () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalUatOtp = process.env.UAT_FIXED_OTP;
    const originalEnableUat = process.env.ENABLE_UAT_FIXED_OTP;

    beforeEach(async () => {
      await getDb()
        .delete(authOtpChallenges)
        .where(
          inArray(authOtpChallenges.email, [email(USERS.uat), email(USERS.suspended), UNKNOWN]),
        );
      await getDb()
        .delete(emailOutbox)
        .where(inArray(emailOutbox.recipient, [email(USERS.uat), email(USERS.suspended), UNKNOWN]));
    });

    afterEach(async () => {
      if (originalNodeEnv !== undefined) {
        process.env.NODE_ENV = originalNodeEnv;
      } else {
        delete process.env.NODE_ENV;
      }
      if (originalUatOtp !== undefined) {
        process.env.UAT_FIXED_OTP = originalUatOtp;
      } else {
        delete process.env.UAT_FIXED_OTP;
      }
      if (originalEnableUat !== undefined) {
        process.env.ENABLE_UAT_FIXED_OTP = originalEnableUat;
      } else {
        delete process.env.ENABLE_UAT_FIXED_OTP;
      }
      await getDb()
        .delete(authOtpChallenges)
        .where(
          inArray(authOtpChallenges.email, [email(USERS.uat), email(USERS.suspended), UNKNOWN]),
        );
      await getDb()
        .delete(emailOutbox)
        .where(inArray(emailOutbox.recipient, [email(USERS.uat), email(USERS.suspended), UNKNOWN]));
    });

    it('staging + ENABLE_UAT_FIXED_OTP=true + configured fixed OTP -> success', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const res = await verify(challengeId, '123456');
      expect(res.status).toBe(200);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.email).toBe(email(USERS.uat));

      const [row] = await getDb()
        .select()
        .from(authOtpChallenges)
        .where(eq(authOtpChallenges.id, challengeId));
      expect(row?.status).toBe('consumed');
    });

    it('staging + ENABLE_UAT_FIXED_OTP missing -> fixed OTP must NOT work', async () => {
      process.env.NODE_ENV = 'staging';
      delete process.env.ENABLE_UAT_FIXED_OTP;
      process.env.UAT_FIXED_OTP = '123456';

      expect(env.enableUatFixedOtp).toBe(false);
      expect(env.uatFixedOtp).toBeUndefined();

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const res = await verify(challengeId, '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });

    it('staging + ENABLE_UAT_FIXED_OTP=false -> fixed OTP must NOT work', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'false';
      process.env.UAT_FIXED_OTP = '123456';

      expect(env.enableUatFixedOtp).toBe(false);
      expect(env.uatFixedOtp).toBeUndefined();

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const res = await verify(challengeId, '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });

    it('wrong fixed OTP -> failure', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const res = await verify(challengeId, '999999');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });

    it('expired challenge -> failure', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      await getDb()
        .update(authOtpChallenges)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(authOtpChallenges.id, challengeId));

      const res = await verify(challengeId, '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_EXPIRED');
    });

    it('unknown user -> rejected with Invalid email even with fixed OTP', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(UNKNOWN);
      expect(requested.status).toBe(400);
      expect(requested.body.error.code).toBe('INVALID_EMAIL');
      expect(requested.body.error.message).toBe('Invalid email');
    });

    it('inactive/suspended user -> rejected with Invalid email even with fixed OTP', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.suspended));
      expect(requested.status).toBe(400);
      expect(requested.body.error.code).toBe('INVALID_EMAIL');
      expect(requested.body.error.message).toBe('Invalid email');
    });

    it('consumed challenge cannot be reused', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const first = await verify(challengeId, '123456');
      expect(first.status).toBe(200);

      const replay = await verify(challengeId, '123456');
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe('OTP_INVALID');
    });

    it('production + ENABLE_UAT_FIXED_OTP + UAT_FIXED_OTP -> fixed OTP must NOT work', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      expect(env.enableUatFixedOtp).toBe(false);
      expect(env.uatFixedOtp).toBeUndefined();

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const res = await verify(challengeId, '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });

    it('assertProductionAuthConfig throws if fixed OTP flags are configured in production', () => {
      const origDepEnv = process.env.BEZENT_DEPLOYMENT_ENV;
      const origNodeEnv = process.env.NODE_ENV;
      const origReviewAuth = process.env.ENABLE_REVIEW_PASSWORD_AUTH;
      delete process.env.BEZENT_DEPLOYMENT_ENV;
      delete process.env.ENABLE_REVIEW_PASSWORD_AUTH;
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      try {
        expect(() => assertProductionAuthConfig()).toThrow(
          'Fixed OTP feature flags cannot be configured in production environment',
        );
      } finally {
        if (origDepEnv) process.env.BEZENT_DEPLOYMENT_ENV = origDepEnv;
        if (origNodeEnv) process.env.NODE_ENV = origNodeEnv;
        if (origReviewAuth) process.env.ENABLE_REVIEW_PASSWORD_AUTH = origReviewAuth;
      }
    });

    it('normal generated OTP still works', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const requested = await requestCode(email(USERS.uat));
      expect(requested.status).toBe(202);
      const { challengeId } = requested.body.data;

      const realCode = await codeSentTo(email(USERS.uat));
      expect(realCode).toMatch(/^\d{6}$/);

      const res = await verify(challengeId, realCode);
      expect(res.status).toBe(200);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.email).toBe(email(USERS.uat));
    });

    it('cannot login using fixed OTP without first requesting a challenge', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_UAT_FIXED_OTP = 'true';
      process.env.UAT_FIXED_OTP = '123456';

      const res = await verify('fake-challenge-id', '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });

    it('non-development responses never expose stack traces', async () => {
      process.env.NODE_ENV = 'staging';
      const res = await verify('fake-challenge-id', '123456');
      expect(res.status).toBe(401);
      expect(res.body.error.stack).toBeUndefined();
    });
  });

  describe('Retired and sensitive paths', () => {
    it('answers password sign-in with 410 for every account when password auth is disabled', async () => {
      const origFlag = process.env.ENABLE_REVIEW_PASSWORD_AUTH;
      delete process.env.ENABLE_REVIEW_PASSWORD_AUTH;

      try {
        const res = await request(app)
          .post('/api/v1/platform/auth/login')
          .send({ email: email(USERS.superAdmin), password: 'anything' });
        expect(res.status).toBe(410);
        expect(res.body.error.code).toBe('PASSWORD_LOGIN_DISABLED');
      } finally {
        if (origFlag) process.env.ENABLE_REVIEW_PASSWORD_AUTH = origFlag;
      }
    });

    it('never records codes in the audit trail', async () => {
      const challengeRows = await getDb()
        .select({ id: authOtpChallenges.id })
        .from(authOtpChallenges)
        .where(inArray(authOtpChallenges.email, allEmails));
      const logs = await getDb()
        .select()
        .from(auditLogs)
        .where(
          inArray(
            auditLogs.targetId,
            challengeRows.map((c) => c.id),
          ),
        );
      expect(logs.length).toBeGreaterThan(0);
      const actions = new Set(logs.map((l) => l.action));
      for (const action of ['otp_requested', 'otp_verified', 'otp_failed', 'otp_locked']) {
        expect(actions.has(action)).toBe(true);
      }
      const serialized = JSON.stringify(logs);
      for (const name of Object.values(USERS)) {
        const message = await emailOutboxRepository.latestFor(email(name));
        const code = message?.bodyText.match(/\b(\d{6})\b/)?.[1];
        if (code) expect(serialized).not.toContain(`"${code}"`);
      }
    });
  });
});
