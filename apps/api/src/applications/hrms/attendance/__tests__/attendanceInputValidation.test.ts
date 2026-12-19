import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceCompOffPolicies,
  attendancePolicies,
  companies,
  departments,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * Audit ATT-23: a policy with a half day of -2 hours and a full day of 30
 * hours was accepted. Audit ATT-39: an empty comp-off policy failed with 500.
 * Uses a company created for this suite.
 */
describe.skipIf(!isDatabaseConfigured)('Attendance settings input validation', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_input_validation_test';
  const departmentId = 'dept_att_input_validation';
  const policies = '/api/v1/hrms/attendance/settings/policies';
  const compOffPolicies = '/api/v1/hrms/attendance/comp-off/policies';
  let headers: Record<string, string>;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db
      .delete(attendanceCompOffPolicies)
      .where(eq(attendanceCompOffPolicies.companyId, companyId));
    await db.delete(attendancePolicies).where(eq(attendancePolicies.companyId, companyId));
    await db.delete(departments).where(eq(departments.companyId, companyId));
  };

  const createPolicy = (body: Record<string, unknown>) =>
    request(app)
      .post(policies)
      .set(headers)
      .send({ policyName: 'Validation test', scope: 'company', ...body });

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Input Validation Test', code: 'IVT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);
    await db
      .insert(departments)
      .values({ id: departmentId, tenantId, companyId, name: 'Input Validation Dept' });
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it.each([
    ['a negative half day', { halfDayThresholdHours: -2, fullDayThresholdHours: 8 }],
    ['a full day over 24 hours', { halfDayThresholdHours: 4, fullDayThresholdHours: 30 }],
    ['a zero half day', { halfDayThresholdHours: 0, fullDayThresholdHours: 8 }],
    ['a half day not below the full day', { halfDayThresholdHours: 6, fullDayThresholdHours: 5 }],
    ['text instead of hours', { halfDayThresholdHours: 'four', fullDayThresholdHours: 8 }],
  ])('rejects %s (ATT-23)', async (_label, body) => {
    const res = await createPolicy(body);
    expect(res.status).toBe(400);
  });

  it('rejects day percentages outside 0-100 (ATT-23)', async () => {
    const res = await createPolicy({
      classificationRules: {
        thresholdMode: 'percentage_of_shift',
        fullDayPercentage: 150,
        halfDayPercentage: 50,
      },
    });
    expect(res.status).toBe(400);
  });

  it('accepts valid thresholds, and an override that sets no hours at all', async () => {
    const company = await createPolicy({ halfDayThresholdHours: 4, fullDayThresholdHours: 24 });
    expect(company.status).toBe(201);

    const override = await request(app).post(policies).set(headers).send({
      policyName: 'Grace only',
      scope: 'department',
      scopeId: departmentId,
      gracePeriodMinutes: 20,
    });
    expect(override.status).toBe(201);
  });

  it('rejects an empty comp-off policy with 400, not 500 (ATT-39)', async () => {
    const empty = await request(app).post(compOffPolicies).set(headers).send({});
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toContain('name is required');

    const noDate = await request(app)
      .post(compOffPolicies)
      .set(headers)
      .send({ policyName: 'Weekend work' });
    expect(noDate.status).toBe(400);
    expect(noDate.body.error.message).toContain('Effective from date');

    const valid = await request(app)
      .post(compOffPolicies)
      .set(headers)
      .send({ policyName: 'Weekend work', effectiveFrom: '2026-12-01' });
    expect(valid.status).toBe(201);
  });
});
