import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceCompOffPolicies,
  attendanceOvertimePolicies,
  attendanceSettingsAuditLogs,
  companies,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';
import { AttendanceCompOffExpiryService } from '../service/attendanceCompOffExpiry.service.js';
import type { AttendanceCompOffService } from '../service/attendanceCompOff.service.js';

/**
 * Audit ATT-40: the Audit tab had no Shifts or Overtime filter (overtime and
 * comp-off policy changes were not audited at all), and the sweep cards showed
 * a fixed "Active" badge instead of the job's real state.
 */
describe('Job status (ATT-40)', () => {
  it('reports how often a sweep runs and how its last run went', async () => {
    const compOff = {
      lapseExpiredCompOffEntitlements: async () => ({ lapsedCount: 0 }),
      creditPendingHandoffs: async () => ({ creditedCount: 0 }),
    } as unknown as AttendanceCompOffService;
    const job = new AttendanceCompOffExpiryService(compOff);

    expect(job.status()).toEqual({ intervalMinutes: null, lastRunAt: null, lastRunOk: null });
    job.start(60 * 60 * 1000);
    await new Promise((r) => setTimeout(r, 0));
    const status = job.status();
    job.stop();

    expect(status.intervalMinutes).toBe(60);
    expect(status.lastRunOk).toBe(true);
    expect(status.lastRunAt).not.toBeNull();
  });
});

describe.skipIf(!isDatabaseConfigured)('Settings audit topics (ATT-40)', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_settings_ux_test';
  const base = '/api/v1/hrms/attendance';
  let headers: Record<string, string>;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db
      .delete(attendanceSettingsAuditLogs)
      .where(eq(attendanceSettingsAuditLogs.companyId, companyId));
    await db
      .delete(attendanceOvertimePolicies)
      .where(eq(attendanceOvertimePolicies.companyId, companyId));
    await db
      .delete(attendanceCompOffPolicies)
      .where(eq(attendanceCompOffPolicies.companyId, companyId));
  };

  const auditActions = async (category: string) => {
    const res = await request(app)
      .get(`${base}/settings/audit?category=${category}&limit=50`)
      .set(headers);
    expect(res.status).toBe(200);
    return (res.body.data as Array<{ action: string }>).map((i) => i.action).sort();
  };

  beforeAll(async () => {
    await getDb()
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Settings Usability Test', code: 'SUT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);

    // A general setting and a shift change, both logged as "general".
    await getDb()
      .insert(attendanceSettingsAuditLogs)
      .values([
        {
          id: 'att_aud_ux_general',
          tenantId,
          companyId,
          category: 'general',
          action: 'update_general_settings',
          entityType: 'attendance_general_settings',
        },
        {
          id: 'att_aud_ux_shift',
          tenantId,
          companyId,
          category: 'general',
          action: 'shift_created',
          entityType: 'company_shifts',
        },
      ]);
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it('audits overtime and comp-off policy changes', async () => {
    const created = await request(app)
      .post(`${base}/overtime/policies`)
      .set(headers)
      .send({ policyName: 'Factory overtime' });
    expect(created.status).toBe(201);
    const updated = await request(app)
      .put(`${base}/overtime/policies/${created.body.data.id}`)
      .set(headers)
      .send({ dailyCapMinutes: 180 });
    expect(updated.status).toBe(200);
    const compOff = await request(app)
      .post(`${base}/comp-off/policies`)
      .set(headers)
      .send({ policyName: 'Weekend work', effectiveFrom: '2026-01-01' });
    expect(compOff.status).toBe(201);

    expect(await auditActions('overtime_compoff')).toEqual([
      'comp_off_policy_created',
      'overtime_policy_created',
      'overtime_policy_updated',
    ]);
    expect(await auditActions('policy')).toEqual([]);
  });

  it('files shift changes under Shifts, not General', async () => {
    expect(await auditActions('shifts')).toEqual(['shift_created']);
    expect(await auditActions('general')).toEqual(['update_general_settings']);
  });

  it('reports the scheduled sweeps', async () => {
    const res = await request(app).get(`${base}/settings/jobs`).set(headers);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['compOffExpiry', 'missingPunchSweep']);
    expect(res.body.data.missingPunchSweep).toHaveProperty('lastRunOk');
  });
});
