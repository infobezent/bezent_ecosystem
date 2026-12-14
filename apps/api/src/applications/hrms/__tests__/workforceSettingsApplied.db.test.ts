import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import { createApp } from '../../../app/server/createApp.js';
import { getDb, pingDatabase } from '../../../db/connection.js';
import {
  employeeLeaveBalances,
  employeeClearanceItems,
  employeeActionHistory,
  employeeActions,
  employeeDocuments,
  employees,
} from '../../../db/schema.js';
import {
  counterForPeriod,
  numberingPeriod,
} from '../workforce/repository/workforceSettings.repository.js';
import { LeavePoliciesRepository } from '../leave/repository/leavePolicies.repository.js';

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

describe('Workforce settings are applied (numbering periods)', () => {
  const base = { currentCounter: 1042, startingNumber: 1001 };

  it('names periods by calendar year and April-March financial year', () => {
    expect(numberingPeriod('never', new Date('2026-06-01'))).toBe('all');
    expect(numberingPeriod('calendar_year', new Date('2026-06-01'))).toBe('2026');
    expect(numberingPeriod('financial_year', new Date('2026-03-31'))).toBe('FY2025');
    expect(numberingPeriod('financial_year', new Date('2026-04-01'))).toBe('FY2026');
  });

  it('restarts the sequence only when the period changes', () => {
    const now = new Date('2027-01-02');
    expect(
      counterForPeriod({ ...base, resetFrequency: 'calendar_year', counterPeriod: '2026' }, now),
    ).toEqual({ counter: 1000, period: '2027' });
    expect(
      counterForPeriod({ ...base, resetFrequency: 'calendar_year', counterPeriod: '2027' }, now),
    ).toEqual({ counter: 1042, period: '2027' });
    // first adoption of a period (or switching from "never") never resets
    expect(
      counterForPeriod({ ...base, resetFrequency: 'calendar_year', counterPeriod: null }, now)
        .counter,
    ).toBe(1042);
    expect(
      counterForPeriod({ ...base, resetFrequency: 'never', counterPeriod: '2025' }, now).counter,
    ).toBe(1042);
  });
});

describe('Workforce settings are applied (policies against MySQL)', { timeout: 30_000 }, () => {
  const app = createApp();
  let hrms: ReturnType<typeof request.agent>;
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const employeeIds: string[] = [];
  let masters: {
    departments: { id: string; name: string }[];
    designations: { id: string; name: string }[];
    locations: { id: string; name: string }[];
  };
  const originals: Record<string, Record<string, unknown>> = {};
  let employmentTypes: { id: string; code: string; isBenefitsEligible: boolean }[] = [];

  const settingsUrl = (key: string) => `/api/v1/hrms/workforce/settings/${key}`;

  async function setPolicy(key: 'lifecycle' | 'offboarding' | 'probation', patch: object) {
    const res = await hrms.put(settingsUrl(key)).send(patch);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async function newEmployee(label: string, extra: Record<string, unknown> = {}) {
    const res = await hrms.post('/api/v1/hrms/employees').send({
      firstName: label,
      lastName: `Setting ${run}`,
      email: `${label.toLowerCase()}.${run}@example.com`,
      joiningDate: '2025-01-06',
      employmentType: 'full_time',
      employmentStatus: 'active',
      departmentId: masters.departments[0]!.id,
      designationId: masters.designations[0]!.id,
      locationId: masters.locations[0]!.id,
      ...extra,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    employeeIds.push(res.body.data.id);
    return res.body.data as { id: string; employeeNumber: string };
  }

  const createAction = (body: Record<string, unknown>) =>
    hrms.post('/api/v1/hrms/employee-actions').send(body);

  beforeAll(async () => {
    hrms = request.agent(app).set(await hrmsTestHeaders());
    if (!(await pingDatabase())) throw new Error('MySQL database is unreachable.');
    masters = (await hrms.get('/api/v1/hrms/organization/masters')).body.data;
    for (const key of ['lifecycle', 'offboarding', 'probation']) {
      originals[key] = (await hrms.get(settingsUrl(key))).body.data;
    }
    employmentTypes = (await hrms.get(settingsUrl('employment-types'))).body.data;
  });

  afterAll(async () => {
    for (const key of ['lifecycle', 'offboarding', 'probation'] as const) {
      const o = originals[key];
      if (o) {
        const { id, tenantId, companyId, createdAt, updatedAt, ...rest } = o as Record<
          string,
          unknown
        >;
        void id;
        void tenantId;
        void companyId;
        void createdAt;
        void updatedAt;
        await hrms.put(settingsUrl(key)).send(rest);
      }
    }
    for (const t of employmentTypes) {
      await hrms
        .put(`${settingsUrl('employment-types')}/${t.id}`)
        .send({ isBenefitsEligible: t.isBenefitsEligible });
    }
    if (employeeIds.length === 0) return;
    const db = getDb();
    const actions = await db
      .select({ id: employeeActions.id })
      .from(employeeActions)
      .where(inArray(employeeActions.employeeId, employeeIds));
    const actionIds = actions.map((a) => a.id);
    await db
      .delete(employeeClearanceItems)
      .where(inArray(employeeClearanceItems.employeeId, employeeIds));
    if (actionIds.length > 0) {
      await db
        .delete(employeeActionHistory)
        .where(inArray(employeeActionHistory.actionId, actionIds));
      await db.delete(employeeActions).where(inArray(employeeActions.id, actionIds));
    }
    await db
      .delete(employeeLeaveBalances)
      .where(inArray(employeeLeaveBalances.employeeId, employeeIds));
    await db.delete(employeeDocuments).where(inArray(employeeDocuments.employeeId, employeeIds));
    await db
      .update(employees)
      .set({ reportingManagerId: null })
      .where(inArray(employees.id, employeeIds));
    await db.delete(employees).where(inArray(employees.id, employeeIds));
  });

  it('Transfers & Lifecycle: effective date alignment follows the setting', async () => {
    const emp = await newEmployee('Align');
    const body = (dept: number) => ({
      employeeId: emp.id,
      actionType: 'department_change',
      effectiveDate: '2026-03-15',
      reason: 'Alignment check',
      values: { departmentId: masters.departments[dept]!.id },
    });

    await setPolicy('lifecycle', { effectiveDateAlignment: 'immediate' });
    const immediate = await createAction(body(1));
    expect(immediate.status, JSON.stringify(immediate.body)).toBe(201);
    expect(immediate.body.data.effectiveDate).toBe('2026-03-15');
    await hrms
      .post(`/api/v1/hrms/employee-actions/${immediate.body.data.id}/cancel`)
      .send({ version: 1, reason: 'next case' })
      .expect(200);

    await setPolicy('lifecycle', { effectiveDateAlignment: 'next_payroll_month' });
    const aligned = await createAction(body(1));
    expect(aligned.status).toBe(201);
    expect(aligned.body.data.effectiveDate).toBe('2026-04-01');
    expect(aligned.body.data.policy.alignedFrom).toBe('2026-03-15');
  });

  it('Transfers & Lifecycle: releasing-manager approval gates the transfer when enabled', async () => {
    const manager = await newEmployee('Releaser');
    const emp = await newEmployee('Gated', { reportingManagerId: manager.id });
    await setPolicy('lifecycle', {
      effectiveDateAlignment: 'immediate',
      requireReleasingManagerApproval: true,
    });
    const created = await createAction({
      employeeId: emp.id,
      actionType: 'location_transfer',
      effectiveDate: '2026-02-02',
      reason: 'Relocation',
      values: { locationId: masters.locations[1]!.id },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.data.policy.requiresReleaseApproval).toBe(true);
    const id = created.body.data.id;

    const blocked = await hrms
      .post(`/api/v1/hrms/employee-actions/${id}/apply`)
      .send({ version: 1 });
    expect(blocked.status).toBe(409);
    const approved = await hrms
      .post(`/api/v1/hrms/employee-actions/${id}/approve-release`)
      .send({ version: 1 });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.data.policy.releaseApprovedAt).toBeTruthy();
    await hrms
      .post(`/api/v1/hrms/employee-actions/${id}/apply`)
      .send({ version: approved.body.data.version })
      .expect(200);

    // switched off: no approval needed
    await setPolicy('lifecycle', { requireReleasingManagerApproval: false });
    const emp2 = await newEmployee('Free', { reportingManagerId: manager.id });
    const free = await createAction({
      employeeId: emp2.id,
      actionType: 'location_transfer',
      effectiveDate: '2026-02-02',
      reason: 'Relocation',
      values: { locationId: masters.locations[1]!.id },
    });
    expect(free.body.data.policy?.requiresReleaseApproval).toBeFalsy();
    await hrms
      .post(`/api/v1/hrms/employee-actions/${free.body.data.id}/apply`)
      .send({ version: 1 })
      .expect(200);
  });

  it('Offboarding: notice shortfall, buyout, leave offset and the withdrawal window', async () => {
    const emp = await newEmployee('Leaver');
    const resign = (lastWorkingDate: string, requestDate = iso(0)) =>
      createAction({
        employeeId: emp.id,
        actionType: 'resignation',
        reason: 'Personal',
        requestDate,
        values: { lastWorkingDate, requestDate },
      });

    await setPolicy('offboarding', {
      allowNoticeBuyout: false,
      allowLeaveOffset: false,
      confirmedNoticeDays: 60,
      resignationWithdrawalWindowDays: 7,
    });
    const tooShort = await resign(iso(10));
    expect(tooShort.status).toBe(400);
    expect(JSON.stringify(tooShort.body)).toContain('NOTICE_PERIOD_NOT_SERVED');

    await setPolicy('offboarding', { allowNoticeBuyout: true });
    const bought = await resign(iso(10));
    expect(bought.status, JSON.stringify(bought.body)).toBe(201);
    expect(bought.body.data.policy.notice).toMatchObject({
      requiredDays: 60,
      servedDays: 10,
      shortfallDays: 50,
      buyoutDays: 50,
      leaveOffsetDays: 0,
    });

    await hrms
      .post(`/api/v1/hrms/employee-actions/${bought.body.data.id}/cancel`)
      .send({ version: 1, reason: 'next case' })
      .expect(200);

    // withdrawal window: closed when the request is older than the window
    await setPolicy('offboarding', { resignationWithdrawalWindowDays: 0 });
    const old = await resign(iso(70), iso(-3));
    expect(old.status, JSON.stringify(old.body)).toBe(201);
    const closed = await hrms
      .post(`/api/v1/hrms/employee-actions/${old.body.data.id}/cancel`)
      .send({ version: 1, reason: 'changed mind' });
    expect(closed.status).toBe(409);
    expect(JSON.stringify(closed.body)).toContain('WITHDRAWAL_WINDOW_CLOSED');

    await setPolicy('offboarding', { resignationWithdrawalWindowDays: 30 });
    await hrms
      .post(`/api/v1/hrms/employee-actions/${old.body.data.id}/cancel`)
      .send({ version: 1, reason: 'changed mind' })
      .expect(200);
  });

  it('Probation: auto_confirm confirms due employees and files the confirmation letter', async () => {
    await setPolicy('probation', { confirmationMode: 'auto_confirm', autoGenerateLetter: true });
    const emp = await newEmployee('Probie', {
      employmentStatus: 'probation',
      joiningDate: '2026-01-05',
      probationEndDate: '2026-04-05',
    });
    const list = await hrms.get('/api/v1/hrms/employees').query({ search: run, pageSize: 50 });
    expect(list.status).toBe(200);
    const after = await hrms.get(`/api/v1/hrms/employees/${emp.id}`);
    expect(after.body.data.employmentStatus).toBe('active');
    expect(after.body.data.confirmationDate).toBe('2026-04-05');
    const docs = await hrms
      .get('/api/v1/hrms/employee-documents')
      .query({ employeeId: emp.id, pageSize: 20 });
    expect(docs.body.data.map((d: { documentName: string }) => d.documentName)).toContain(
      'Confirmation Letter',
    );

    // manual review: nobody is confirmed automatically
    await setPolicy('probation', { confirmationMode: 'manager_review' });
    const manual = await newEmployee('Manual', {
      employmentStatus: 'probation',
      joiningDate: '2026-01-05',
      probationEndDate: '2026-04-05',
    });
    await hrms.get('/api/v1/hrms/employees').query({ search: run, pageSize: 50 });
    const still = await hrms.get(`/api/v1/hrms/employees/${manual.id}`);
    expect(still.body.data.employmentStatus).toBe('probation');
  });

  it('Employment types: employees of a non-benefits-eligible type are left out of leave', async () => {
    const pt = employmentTypes.find((t) => t.code === 'PT');
    if (!pt) return;
    const emp = await newEmployee('Parttimer', { employmentType: 'part_time' });
    const repo = new LeavePoliciesRepository();
    const companyScope = await getDb()
      .select({ tenantId: employees.tenantId, companyId: employees.companyId })
      .from(employees)
      .where(eq(employees.id, emp.id));
    const { tenantId, companyId } = companyScope[0]!;

    await hrms
      .put(`${settingsUrl('employment-types')}/${pt.id}`)
      .send({ isBenefitsEligible: true })
      .expect(200);
    expect((await repo.findEmployeesForResolution(tenantId, companyId)).map((e) => e.id)).toContain(
      emp.id,
    );
    await hrms
      .put(`${settingsUrl('employment-types')}/${pt.id}`)
      .send({ isBenefitsEligible: false })
      .expect(200);
    expect(
      (await repo.findEmployeesForResolution(tenantId, companyId)).map((e) => e.id),
    ).not.toContain(emp.id);
  });
});
