import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendancePeriods,
  attendancePolicies,
  companies,
  employeeAttendance,
  employees,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * Audit ATT-11 and ATT-21: publishing a policy changed nothing already
 * calculated and said nothing about it, and a back-dated version was accepted
 * even into a locked payroll month.
 *
 * Uses a company created for this suite. November 2026 is a locked payroll
 * period. Each recorded day has full 09:00-18:00 times but a stale "absent"
 * status, as if calculated under an older policy; 4 December was corrected
 * by hand (regularized). The tests run in order.
 */
describe.skipIf(!isDatabaseConfigured)('Policy publish impact and recalculation', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_policy_impact_test';
  const employeeId = 'emp_att_policy_impact';
  const base = '/api/v1/hrms/attendance/settings/policies';
  let headers: Record<string, string>;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db.delete(employeeAttendance).where(eq(employeeAttendance.companyId, companyId));
    await db.delete(attendancePeriods).where(eq(attendancePeriods.companyId, companyId));
    await db.delete(attendancePolicies).where(eq(attendancePolicies.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
  };

  const day = (date: string, isRegularized = false) => ({
    id: `att_impact_${date}`,
    tenantId,
    companyId,
    employeeId,
    date,
    checkInTime: '09:00:00',
    checkOutTime: '18:00:00',
    status: 'absent' as const,
    processingState: 'finalized' as const,
    workedMinutes: 0,
    isRegularized,
  });

  const statusOn = async (date: string) => {
    const [row] = await getDb()
      .select({ status: employeeAttendance.status })
      .from(employeeAttendance)
      .where(and(eq(employeeAttendance.employeeId, employeeId), eq(employeeAttendance.date, date)));
    return row?.status;
  };

  const createDraft = () =>
    request(app)
      .post(base)
      .set(headers)
      .send({ policyName: 'Impact test policy', scope: 'company' });

  const publish = (id: string, effectiveFrom: string) =>
    request(app)
      .post(`${base}/${id}/publish`)
      .set(headers)
      .send({ changeReason: 'Impact regression test', effectiveFrom });

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Policy Impact Test', code: 'PIT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);

    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      employeeNumber: 'PIT-001',
      firstName: 'Impact',
      lastName: 'Check',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });
    await db.insert(attendancePeriods).values({
      id: 'prd_att_policy_impact_nov',
      tenantId,
      companyId,
      periodCode: 'PIT-2026-11',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      status: 'locked',
      lockedAt: new Date(),
    });
    await db
      .insert(employeeAttendance)
      .values([
        day('2026-11-20'),
        day('2026-12-01'),
        day('2026-12-02'),
        day('2026-12-03'),
        day('2026-12-04', true),
      ]);
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it('reports what a back-dated version would change, including the locked month', async () => {
    const res = await request(app)
      .get(`${base}/impact?scope=company&effectiveFrom=2026-11-15`)
      .set(headers);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      isBackDated: true,
      employeeCount: 1,
      recordedDays: 5,
      lockedDays: 1,
      correctedDays: 1,
      recalculableDays: 3,
      lockedPeriod: { startDate: '2026-11-01', endDate: '2026-11-30' },
    });
  });

  it('refuses to publish a version that starts inside a locked payroll period', async () => {
    const draft = await createDraft();
    expect(draft.status).toBe(201);

    const res = await publish(draft.body.data.id, '2026-11-15');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('POLICY_EFFECTIVE_DATE_LOCKED');
    const after = await request(app).get(`${base}/${draft.body.data.id}`).set(headers);
    expect(after.body.data.status).toBe('draft');
  });

  it('publishes from the first unlocked day, then re-classifies recorded days on request', async () => {
    const draft = await createDraft();
    const published = await publish(draft.body.data.id, '2026-12-01');
    expect(published.status).toBe(200);

    const res = await request(app)
      .post(`${base}/recalculate`)
      .set(headers)
      .send({ scope: 'company', effectiveFrom: '2026-12-01' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      recalculated: 3,
      skippedLocked: 0,
      skippedCorrected: 1,
      failed: [],
      remaining: 0,
      next: null,
    });
    expect(await statusOn('2026-12-01')).toBe('present');
    expect(await statusOn('2026-12-03')).toBe('present');
    // The hand-corrected day and the locked month are left alone.
    expect(await statusOn('2026-12-04')).toBe('absent');
    expect(await statusOn('2026-11-20')).toBe('absent');
  });

  it('never re-classifies days in a locked period, even when asked to start there', async () => {
    const res = await request(app)
      .post(`${base}/recalculate`)
      .set(headers)
      .send({ scope: 'company', effectiveFrom: '2026-11-01' });

    expect(res.status).toBe(200);
    expect(res.body.data.skippedLocked).toBe(1);
    expect(await statusOn('2026-11-20')).toBe('absent');
  });
});
