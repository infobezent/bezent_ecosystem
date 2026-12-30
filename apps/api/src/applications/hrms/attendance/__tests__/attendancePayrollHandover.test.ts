import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceGeneralSettings,
  attendancePayrollHandoverBatches,
  attendancePeriods,
  employeeAttendance,
  employeeLeaveRequests,
  employees,
  hrmsShifts,
  leaveTypes,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';
import { DEFAULT_COMPANY_SHIFTS } from '../repository/attendanceSettings.repository.js';
import {
  summarizePayrollDays,
  type PayrollLeave,
} from '../service/attendancePayrollDays.service.js';
import { periodCodesUpTo } from '../service/attendancePeriodCalendar.js';
import type { MonthlySummaryDailyRecord } from '../types/attendanceMonthlySummary.types.js';

const day = (
  date: string,
  classification: MonthlySummaryDailyRecord['classification'],
  portions?: Partial<NonNullable<MonthlySummaryDailyRecord['portions']>>,
): MonthlySummaryDailyRecord => ({
  date,
  dayOfWeek: '',
  scheduledMinutes: 480,
  classification,
  actualWorkedMinutes: 0,
  policyCreditedMinutes: 0,
  onDutyMinutes: 0,
  isLate: false,
  lateMinutes: 0,
  isEarlyExit: false,
  earlyExitMinutes: 0,
  hasException: false,
  hasPendingRegularization: false,
  isLocked: false,
  isFuture: false,
  ...(portions ? { portions: { present: 0, onDuty: 0, leave: 0, absent: 0, ...portions } } : {}),
});

describe('Payroll day counts (pure)', () => {
  it('pays weekly offs, holidays and paid leave but not absence or unpaid leave', () => {
    const leaves: PayrollLeave[] = [
      { startDate: '2026-03-04', endDate: '2026-03-04', payrollImpact: 'paid' },
      { startDate: '2026-03-05', endDate: '2026-03-05', payrollImpact: 'unpaid' },
    ];
    const result = summarizePayrollDays(
      [
        day('2026-03-01', 'weekly_off'),
        day('2026-03-02', 'holiday'),
        day('2026-03-03', 'present', { present: 1 }),
        day('2026-03-04', 'on_leave', { leave: 1 }),
        day('2026-03-05', 'on_leave', { leave: 1 }),
        day('2026-03-06', 'absent', { absent: 1 }),
      ],
      leaves,
    );
    expect(result).toMatchObject({
      employedDays: 6,
      payableDays: 4,
      paidLeaveDays: 1,
      unpaidLeaveDays: 1,
      absentDays: 1,
      unresolvedDays: 0,
    });
  });

  it('deducts an off day that the leave policy charged to unpaid leave', () => {
    const result = summarizePayrollDays(
      [day('2026-03-07', 'weekly_off'), day('2026-03-08', 'weekly_off')],
      [
        {
          startDate: '2026-03-06',
          endDate: '2026-03-09',
          payrollImpact: 'unpaid',
          calculationSnapshot: {
            scheduleBreakdown: [
              { date: '2026-03-07', chargedDays: 1 },
              { date: '2026-03-08', chargedDays: 0 },
            ],
          },
        },
      ],
    );
    expect(result).toMatchObject({ weeklyOffDays: 1, unpaidLeaveDays: 1, payableDays: 1 });
  });

  it('splits a day shared by a paid and an unpaid half-day leave', () => {
    const half = { startDate: '2026-03-04', endDate: '2026-03-04' };
    const result = summarizePayrollDays(
      [day('2026-03-04', 'on_leave', { leave: 1 })],
      [
        { ...half, session: 'first_half', payrollImpact: 'unpaid' },
        { ...half, session: 'second_half', payrollImpact: 'paid' },
      ],
    );
    expect(result).toMatchObject({ paidLeaveDays: 0.5, unpaidLeaveDays: 0.5, payableDays: 0.5 });
  });

  it('asks for a review when a day was both worked and on approved leave, or is not over', () => {
    const result = summarizePayrollDays(
      [day('2026-03-04', 'present', { present: 1 }), day('2026-03-05', 'pending')],
      [{ startDate: '2026-03-04', endDate: '2026-03-04', payrollImpact: 'unpaid' }],
    );
    expect(result).toMatchObject({ payableDays: 1, pendingDays: 1, unresolvedDays: 2 });
  });

  it('asks for a review, without paying, when a day is on leave with no request on file', () => {
    const result = summarizePayrollDays([day('2026-03-04', 'on_leave', { leave: 1 })], []);
    expect(result).toMatchObject({ payableDays: 0, unpaidLeaveDays: 1, unresolvedDays: 1 });
  });

  it('lists every period from the earliest to the current one, within a limit', () => {
    expect(periodCodesUpTo('2025-11', '2026-02')).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    expect(periodCodesUpTo(null, '2026-02')).toEqual(['2026-02']);
    expect(periodCodesUpTo('2026-05', '2026-02')).toEqual(['2026-02']);
    expect(periodCodesUpTo('2001-01', '2026-02')).toHaveLength(24);
  });
});

/**
 * March 2026, default Monday-Friday week: 31 days, 22 working days, 9 weekly offs, no holidays.
 */
describe.skipIf(!isDatabaseConfigured)('Payroll handover and company shifts (MySQL)', () => {
  const app = createApp();
  const tenantId = 'tenant_payho_01';
  const companyId = 'comp_payho_01';
  const otherCompanyId = 'comp_payho_02';
  const base = '/api/v1/hrms/attendance/settings';
  const month = '2026-03';
  const workingDays = Array.from({ length: 31 }, (_, i) => i + 1).filter(
    (d) => ![0, 6].includes(new Date(Date.UTC(2026, 2, d)).getUTCDay()),
  );
  const date = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
  const emp = (key: string) => `emp_payho_${key}`;
  let headers: Record<string, string>;
  let otherHeaders: Record<string, string>;

  const cleanUp = async () => {
    const db = getDb();
    for (const table of [
      employeeAttendance,
      employeeLeaveRequests,
      attendancePayrollHandoverBatches,
      attendancePeriods,
      hrmsShifts,
      attendanceGeneralSettings,
    ]) {
      await db.delete(table).where(inArray(table.companyId, [companyId, otherCompanyId]));
    }
  };
  const generate = (periodCode: string, format = 'json') =>
    request(app)
      .post(`${base}/payroll/handover/generate`)
      .set(headers)
      .send({ periodCode, format });
  const shiftCodes = async (as: Record<string, string>) => {
    const res = await request(app).get(`${base}/shifts`).set(as);
    return (res.body.data.shifts as Array<{ code: string }>).map((s) => s.code);
  };

  beforeAll(async () => {
    headers = await hrmsTestHeaders(companyId, tenantId);
    otherHeaders = await hrmsTestHeaders(otherCompanyId, tenantId);
    await cleanUp();
    const db = getDb();
    await db.delete(employees).where(eq(employees.companyId, companyId));
    await db.delete(leaveTypes).where(eq(leaveTypes.companyId, companyId));

    const person = (
      key: string,
      over: Partial<typeof employees.$inferInsert> = {},
    ): typeof employees.$inferInsert => ({
      id: emp(key),
      tenantId,
      companyId,
      employeeNumber: `PH-${key}`.toUpperCase(),
      firstName: key,
      email: `payho.${key}@bezent-test.example`,
      joiningDate: '2025-01-01',
      employmentStatus: 'active',
      ...over,
    });
    await db
      .insert(employees)
      .values([
        person('full'),
        person('leave'),
        person('half', { employmentStatus: 'probation' }),
        person('joiner', { joiningDate: date(16) }),
        person('leaver', { employmentStatus: 'resigned', lastWorkingDate: date(13) }),
        person('gone', { employmentStatus: 'resigned', lastWorkingDate: '2026-02-27' }),
        person('future', { joiningDate: '2026-04-01' }),
      ]);
    await db.insert(leaveTypes).values(
      (['paid', 'unpaid'] as const).map((impact) => ({
        id: `lvt_payho_${impact}`,
        tenantId,
        companyId,
        name: impact,
        code: impact.toUpperCase(),
        shortLabel: impact,
        payrollImpact: impact,
        effectiveFrom: '2025-01-01',
      })),
    );
    const leave = (
      id: string,
      key: string,
      impact: 'paid' | 'unpaid',
      from: number,
      to = from,
    ) => ({
      id: `lvr_payho_${id}`,
      tenantId,
      companyId,
      employeeId: emp(key),
      leaveTypeId: `lvt_payho_${impact}`,
      startDate: date(from),
      endDate: date(to),
      totalDays: '1',
      reason: 'test',
      status: 'approved' as const,
    });
    await db
      .insert(employeeLeaveRequests)
      .values([
        leave('1', 'leave', 'paid', 10),
        leave('2', 'leave', 'unpaid', 11, 12),
        { ...leave('3', 'half', 'paid', 10), totalDays: '0.5', session: 'first_half' as const },
      ] as unknown as Array<typeof employeeLeaveRequests.$inferInsert>);

    const worked: Record<string, number[]> = {
      full: workingDays,
      leave: workingDays.filter((d) => ![10, 11, 12].includes(d)),
      // Half-day leave on the 10th with no punch for the other half.
      half: workingDays.filter((d) => d !== 10),
      joiner: workingDays.filter((d) => d >= 16),
      leaver: workingDays.filter((d) => d <= 13),
    };
    await db.insert(employeeAttendance).values(
      Object.entries(worked).flatMap(([key, days]) =>
        days.map((d) => ({
          id: `att_payho_${key}_${d}`,
          tenantId,
          companyId,
          employeeId: emp(key),
          date: date(d),
          checkInTime: '09:00',
          checkOutTime: '18:00',
          status: 'present' as const,
          workedMinutes: 480,
        })),
      ),
    );
    await request(app).put(`${base}/payroll`).set(headers).send({
      cycleType: 'calendar_month',
      requireApprovalBeforeLock: false,
      blockingSeverity: 'warning_only',
    });
  });

  afterAll(async () => {
    await cleanUp();
    await getDb().delete(employees).where(eq(employees.companyId, companyId));
    await getDb().delete(leaveTypes).where(eq(leaveTypes.companyId, companyId));
    await removeHrmsTestAccess([companyId, otherCompanyId]);
  });

  it('refuses an unknown or open period and exports correct days once it is locked', async () => {
    expect((await generate(month)).status).toBe(404);
    await request(app).get(`${base}/payroll/periods/${month}/readiness`).set(headers);
    const open = await generate(month);
    expect(open.status).toBe(409);
    expect(open.body.error.code).toBe('PERIOD_NOT_LOCKED');

    const lock = await request(app).post(`${base}/payroll/periods/${month}/lock`).set(headers);
    expect(lock.status).toBe(200);
    const res = await generate(month);
    expect(res.status).toBe(200);
    const rows = JSON.parse(res.body.data.exportData) as Array<{
      employeeId: string;
      payableDays: number;
      absentDays: number;
      attendanceSummary: Record<string, number>;
    }>;
    const row = (key: string) => rows.find((r) => r.employeeId === emp(key))!;

    // Someone who left before the month or joins after it is not in the export.
    expect(rows.map((r) => r.employeeId).sort()).toEqual(
      ['full', 'half', 'joiner', 'leave', 'leaver'].map(emp),
    );
    expect(row('full')).toMatchObject({ payableDays: 31, absentDays: 0 });
    expect(row('leave')).toMatchObject({ payableDays: 29, absentDays: 0 });
    expect(row('leave').attendanceSummary).toMatchObject({ paidLeaveDays: 1, unpaidLeaveDays: 2 });
    expect(row('half')).toMatchObject({ payableDays: 30.5, absentDays: 0.5 });
    expect(row('joiner')).toMatchObject({ payableDays: 16, absentDays: 0 });
    expect(row('leaver')).toMatchObject({ payableDays: 13, absentDays: 0 });
    for (const r of rows) {
      const s = r.attendanceSummary;
      expect(
        s.presentDays! +
          s.absentDays! +
          s.paidLeaveDays! +
          s.unpaidLeaveDays! +
          s.holidayDays! +
          s.weeklyOffDays! +
          s.pendingDays!,
      ).toBe(s.employedDays);
    }
    expect(Number(res.body.data.batch.totalPayableDays)).toBe(119.5);

    const csv = (await generate(month, 'csv')).body.data.exportData as string;
    const [header, ...lines] = csv.split('\n');
    expect(header).toContain('Payable Days');
    for (const line of lines) expect(line.split(',')).toHaveLength(header!.split(',').length);
  });

  it('counts a custom cutoff period across two months', async () => {
    const payroll = (body: object) => request(app).put(`${base}/payroll`).set(headers).send(body);
    await payroll({ cycleType: 'custom_cutoff', cutoffDay: 15 });
    try {
      // 16 March to 15 April 2026; attendance exists for March only.
      expect(
        (await request(app).post(`${base}/payroll/periods/2026-04/lock`).set(headers)).status,
      ).toBe(200);
      const rows = JSON.parse((await generate('2026-04')).body.data.exportData);
      const full = rows.find((r: { employeeId: string }) => r.employeeId === emp('full'));
      expect(full).toMatchObject({ totalDays: 31, presentDays: 12, absentDays: 11 });
    } finally {
      await payroll({ cycleType: 'calendar_month' });
    }
  });

  it('creates every missing period up to the current month, even when loaded twice at once', async () => {
    const load = () => request(app).get(`${base}/payroll/periods`).set(headers);
    const [first, second] = await Promise.all([load(), load()]);
    expect([first.status, second.status]).toEqual([200, 200]);
    const codes = ((await load()).body.data as Array<{ periodCode: string }>).map(
      (p) => p.periodCode,
    );
    const current = new Date().toISOString().slice(0, 7);
    expect(codes).toEqual([...periodCodesUpTo(month, current)].reverse());
  });

  // Order matters: the first shift is the default for employees without one.
  it('keeps the default shifts, in order, when a shift is added, edited or removed, in every company', async () => {
    const defaults = DEFAULT_COMPANY_SHIFTS.map((s) => s.code);
    const added = { name: 'Extra', code: 'EXTRA', startTime: '10:00', endTime: '19:00' };
    for (const as of [headers, otherHeaders]) {
      expect(await shiftCodes(as)).toEqual(defaults);
      const created = await request(app)
        .post(`${base}/shifts`)
        .set(as)
        .send({ ...added, workingDays: ['Monday'] });
      expect(created.status).toBe(201);
      expect(await shiftCodes(as)).toEqual([...defaults, 'EXTRA']);

      const duplicate = await request(app).post(`${base}/shifts`).set(as).send(added);
      expect(duplicate.status).toBe(409);

      await request(app).delete(`${base}/shifts/${created.body.data.id}`).set(as);
      expect(await shiftCodes(as)).toEqual(defaults);
    }
  });

  it('editing a default shift from the Shifts page keeps the others and the edit', async () => {
    // Back to a company that has never saved a shift.
    for (const table of [hrmsShifts, attendanceGeneralSettings]) {
      await getDb().delete(table).where(eq(table.companyId, otherCompanyId));
    }
    const before = await shiftCodes(otherHeaders);
    // The built-in id already belongs to the first company here.
    const edited = await request(app)
      .put(`/api/v1/hrms/shifts/${DEFAULT_COMPANY_SHIFTS[0]!.id}`)
      .set(otherHeaders)
      .send({ graceMinutes: 25 });
    expect(edited.status).toBe(200);
    expect(edited.body.data.graceMinutes).toBe(25);
    expect(await shiftCodes(otherHeaders)).toEqual(before);
  });
});
