import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendancePolicies,
  attendanceRegularizationSettings,
  attendanceRegularizations,
  companies,
  employees,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * Audit ATT-26: a regularization request showed the attendance policy's
 * window and "allowed" flag, while eligibility applies the Regularization
 * tab's settings. Found in passing: the request detail and the approval both
 * looked up the policy with the employee id in place of the date, so they
 * used the company policy instead of the employee's.
 */
describe.skipIf(!isDatabaseConfigured)('Regularization request rules', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_reg_rules_test';
  const employeeId = 'emp_att_reg_rules';
  const requestId = 'reg_att_reg_rules_1';
  const policies = '/api/v1/hrms/attendance/settings/policies';
  let headers: Record<string, string>;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db
      .delete(attendanceRegularizations)
      .where(eq(attendanceRegularizations.companyId, companyId));
    await db
      .delete(attendanceRegularizationSettings)
      .where(eq(attendanceRegularizationSettings.companyId, companyId));
    await db.delete(attendancePolicies).where(eq(attendancePolicies.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
  };

  const createAndPublish = async (body: Record<string, unknown>) => {
    const created = await request(app).post(policies).set(headers).send(body);
    expect(created.status).toBe(201);
    const published = await request(app)
      .post(`${policies}/${created.body.data.id}/publish`)
      .set(headers)
      .send({ changeReason: 'Regularization rules test', effectiveFrom: '2026-01-01' });
    expect(published.status).toBe(200);
  };

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Regularization Rules Test', code: 'RRT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);

    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      employeeNumber: 'RRT-001',
      firstName: 'Rules',
      lastName: 'Source',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });
    await db.insert(attendanceRegularizationSettings).values({
      id: 'regset_att_reg_rules',
      tenantId,
      companyId,
      submissionWindowDays: 15,
    });
    await createAndPublish({
      policyName: 'Company policy',
      scope: 'company',
      missingPunchPolicy: 'flag_exception',
      regularizationCutoffDays: 3,
    });
    await createAndPublish({
      policyName: 'Employee missing punch rule',
      scope: 'employee',
      scopeId: employeeId,
      missingPunchPolicy: 'mark_absent',
    });
    await db.insert(attendanceRegularizations).values({
      id: requestId,
      requestNumber: 'RRT-REG-1',
      tenantId,
      companyId,
      employeeId,
      workday: '2026-12-02',
      requestType: 'missing_out',
      reason: 'Forgot to punch out',
    });
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it("shows the Regularization tab's window and the employee's own policy", async () => {
    const res = await request(app)
      .get(`/api/v1/hrms/attendance/regularization/${requestId}`)
      .set(headers);

    expect(res.status).toBe(200);
    const rules = res.body.data.evidenceContext.policyRules;
    expect(rules.submissionWindowDays).toBe(15);
    expect(rules.allowRegularization).toBe(true);
    expect(rules.missingPunchPolicy).toBe('mark_absent');
  });
});
