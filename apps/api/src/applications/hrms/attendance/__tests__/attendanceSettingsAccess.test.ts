import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { users, memberships, roleAssignments } from '../../../../db/schema.js';
import { hashPassword } from '../../../../platform/auth/security.js';
import {
  hrmsTestHeaders,
  signInForTest,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * Audit ATT-18 and ATT-19: a line manager (hrms.attendance.view and
 * .regularize) could read security, device and audit settings and run
 * company-wide jobs. These are HR-only; general settings stay readable.
 */
describe.skipIf(!isDatabaseConfigured)('Attendance settings and jobs: HR-only access', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_demo_01';
  const managerUserId = 'usr_mgr_att_settings_access';
  const managerEmail = 'manager.att-settings@bezent-test.example';
  let hrHeaders: Record<string, string>;
  let managerHeaders: Record<string, string>;

  beforeAll(async () => {
    const db = getDb();
    hrHeaders = await hrmsTestHeaders(companyId, tenantId);
    const unused = hashPassword('not-used-by-otp');
    await db.insert(users).ignore().values({
      id: managerUserId,
      email: managerEmail,
      passwordHash: unused.hash,
      salt: unused.salt,
      firstName: 'Manager',
      lastName: 'SettingsAccess',
      status: 'active',
    });
    await db
      .insert(memberships)
      .values({
        id: `mem_mgr_att_settings_${companyId}`,
        userId: managerUserId,
        tenantId,
        companyId,
        role: 'employee',
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { role: 'employee', status: 'active' } });
    await db
      .insert(roleAssignments)
      .values({
        id: `ra_mgr_att_settings_${companyId}`,
        userId: managerUserId,
        roleId: 'role_sys_manager',
        tenantId,
        companyId,
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    const { token } = await signInForTest(managerEmail);
    managerHeaders = { authorization: `Bearer ${token}`, 'x-company-id': companyId };
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(roleAssignments).where(eq(roleAssignments.userId, managerUserId));
    await db.delete(memberships).where(eq(memberships.userId, managerUserId));
    await db.delete(users).where(eq(users.id, managerUserId));
  });

  it.each([
    '/api/v1/hrms/attendance/settings/security',
    '/api/v1/hrms/attendance/settings/devices',
    '/api/v1/hrms/attendance/settings/audit',
  ])('refuses %s to a line manager and allows it to HR', async (path) => {
    const asManager = await request(app).get(path).set(managerHeaders);
    const asHr = await request(app).get(path).set(hrHeaders);

    expect(asManager.status).toBe(403);
    expect(asHr.status).toBe(200);
  });

  it('still lets a line manager read general attendance settings', async () => {
    const res = await request(app)
      .get('/api/v1/hrms/attendance/settings/general')
      .set(managerHeaders);

    expect(res.status).toBe(200);
  });

  it.each([
    ['/api/v1/hrms/attendance/missing-punch/sweep', {}],
    ['/api/v1/hrms/attendance/comp-off/entitlements/auto-lapse', {}],
    ['/api/v1/hrms/attendance/monthly-summary/ams_does_not_exist/recalculate', {}],
  ])('refuses the company job %s to a line manager', async (path, body) => {
    const res = await request(app).post(path).set(managerHeaders).send(body);

    expect(res.status).toBe(403);
  });
});
