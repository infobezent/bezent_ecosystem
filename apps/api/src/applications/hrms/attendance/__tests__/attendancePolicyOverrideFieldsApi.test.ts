import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { attendancePolicies, companies, departments, employees } from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * Audit ATT-09: a department override that set only the grace period stored
 * and applied every policy field, so the department silently stopped
 * following later company changes to everything else.
 *
 * Uses a company created for this suite. The company policy sets a 10-minute
 * grace, a 9-hour full day and "half day" below the minimum. The tests run in
 * order.
 */
describe.skipIf(!isDatabaseConfigured)('Policy overrides store only the fields they set', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_override_fields_test';
  const departmentId = 'dept_att_override_fields';
  const employeeId = 'emp_att_override_fields';
  const base = '/api/v1/hrms/attendance/settings/policies';
  let headers: Record<string, string>;
  let departmentPolicyId = '';

  const lateArrivalConfig = {
    enabled: true,
    graceMinutes: 10,
    countingMode: 'after_grace',
    extendedLateThresholdMinutes: 45,
    extendedLateAction: 'flag_review',
  };

  const removeCompanyRows = async () => {
    const db = getDb();
    await db.delete(attendancePolicies).where(eq(attendancePolicies.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
    await db.delete(departments).where(eq(departments.companyId, companyId));
  };

  const createAndPublish = async (body: Record<string, unknown>) => {
    const created = await request(app).post(base).set(headers).send(body);
    expect(created.status).toBe(201);
    const published = await request(app)
      .post(`${base}/${created.body.data.id}/publish`)
      .set(headers)
      .send({ changeReason: 'Override fields regression test', effectiveFrom: '2026-01-01' });
    expect(published.status).toBe(200);
    return created.body.data as { id: string; overriddenFields: string[] | null };
  };

  const effective = async (query: string) => {
    const res = await request(app).get(`${base}/effective?${query}`).set(headers);
    expect(res.status).toBe(200);
    return res.body.data as {
      policy: Record<string, unknown> & { classificationRules: Record<string, unknown> };
      provenance: Record<string, string>;
    };
  };

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Override Fields Test', code: 'OFT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);

    await db
      .insert(departments)
      .values({ id: departmentId, tenantId, companyId, name: 'Override Fields Dept' });
    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      departmentId,
      employeeNumber: 'OFT-001',
      firstName: 'Override',
      lastName: 'Fields',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });

    await createAndPublish({
      policyName: 'Override test company policy',
      scope: 'company',
      gracePeriodMinutes: 10,
      fullDayThresholdHours: 9,
      halfDayThresholdHours: 4,
      classificationRules: {
        thresholdMode: 'fixed_hours',
        insufficientHoursAction: 'half_day',
        lateArrivalConfig,
      },
    });
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it('a department override that sends only the grace period overrides only that', async () => {
    const policy = await createAndPublish({
      policyName: 'Grace only',
      scope: 'department',
      scopeId: departmentId,
      gracePeriodMinutes: 30,
    });
    departmentPolicyId = policy.id;
    expect(policy.overriddenFields).toEqual(['gracePeriodMinutes']);

    const { policy: resolved, provenance } = await effective(`departmentId=${departmentId}`);
    expect(resolved.gracePeriodMinutes).toBe(30);
    expect(provenance.gracePeriodMinutes).toBe('department');
    expect(Number(resolved.fullDayThresholdHours)).toBe(9);
    expect(provenance.fullDayThresholdHours).toBe('company');
    expect(resolved.classificationRules.insufficientHoursAction).toBe('half_day');
    expect(provenance.classificationRules).toBe('company');
  });

  it('an employee override can replace one part of the classification rules', async () => {
    await createAndPublish({
      policyName: 'Extended late only',
      scope: 'employee',
      scopeId: employeeId,
      overriddenFields: ['classificationRules.lateArrivalConfig'],
      // Sent with the whole block, as the settings screen does; only the
      // listed part may apply.
      classificationRules: {
        thresholdMode: 'percentage_of_shift',
        insufficientHoursAction: 'absent',
        lateArrivalConfig: { ...lateArrivalConfig, extendedLateThresholdMinutes: 90 },
      },
      gracePeriodMinutes: 5,
    });

    const { policy: resolved, provenance } = await effective(`employeeId=${employeeId}`);
    expect(resolved.classificationRules.lateArrivalConfig).toMatchObject({
      extendedLateThresholdMinutes: 90,
    });
    expect(provenance['classificationRules.lateArrivalConfig']).toBe('employee');
    expect(resolved.classificationRules.thresholdMode).toBe('fixed_hours');
    expect(resolved.classificationRules.insufficientHoursAction).toBe('half_day');
    expect(provenance.classificationRules).toBe('company');
    // Not listed, so the department's grace still applies.
    expect(resolved.gracePeriodMinutes).toBe(30);
    expect(provenance.gracePeriodMinutes).toBe('department');
  });

  it('rejects a field name an override cannot set', async () => {
    const res = await request(app)
      .post(base)
      .set(headers)
      .send({
        policyName: 'Bad field',
        scope: 'department',
        scopeId: departmentId,
        overriddenFields: ['effectiveFrom'],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('effectiveFrom');
  });

  it('an override saved before the field list existed still sets every field', async () => {
    await getDb()
      .update(attendancePolicies)
      .set({ overriddenFields: null })
      .where(eq(attendancePolicies.id, departmentPolicyId));

    const { policy: resolved, provenance } = await effective(`departmentId=${departmentId}`);
    expect(Number(resolved.fullDayThresholdHours)).toBe(8);
    expect(provenance.fullDayThresholdHours).toBe('department');
  });
});
