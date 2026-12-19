import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceOnDutyRequests,
  companies,
  employeeLeaveRequests,
  employeeWorkSchedules,
  employees,
  leaveTypes,
} from '../../../../db/schema.js';
import { AttendanceRepository } from '../repository/attendance.repository.js';
import type { MonthlySummaryEmployeeRow } from '../types/attendance.types.js';

/**
 * Audit ATT-02: the payroll matrix counted every day without an attendance
 * record as absent, with a fixed Saturday-Sunday weekend, so a mid-month
 * joiner showed absences before joining and on days still to come.
 *
 * Uses a company created for this suite. December 2026: the 10th is a
 * Thursday, the 12th and 13th a weekend; "today" is fixed to the 18th.
 */
describe.skipIf(!isDatabaseConfigured)('Payroll period matrix: days without a record', () => {
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_matrix_test';
  const joinerId = 'emp_att_matrix_joiner';
  const sixDayId = 'emp_att_matrix_sixday';
  const noticeId = 'emp_att_matrix_notice';
  const leaverId = 'emp_att_matrix_leaver';
  const leftEarlierId = 'emp_att_matrix_left_earlier';
  const repo = new AttendanceRepository();
  let rows: MonthlySummaryEmployeeRow[];

  const removeCompanyRows = async () => {
    const db = getDb();
    await db
      .delete(attendanceOnDutyRequests)
      .where(eq(attendanceOnDutyRequests.companyId, companyId));
    await db.delete(employeeLeaveRequests).where(eq(employeeLeaveRequests.companyId, companyId));
    await db.delete(employeeWorkSchedules).where(eq(employeeWorkSchedules.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
  };

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Attendance Matrix Test', code: 'AMT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();

    const person = (
      id: string,
      number: string,
      joiningDate: string,
      employmentStatus: 'active' | 'notice' | 'resigned' | 'terminated' = 'active',
      lastWorkingDate: string | null = null,
    ) => ({
      id,
      tenantId,
      companyId,
      employeeNumber: number,
      firstName: 'Matrix',
      lastName: number,
      email: `${id}@example.com`,
      joiningDate,
      lastWorkingDate,
      employmentStatus,
      employmentType: 'full_time' as const,
    });
    await db
      .insert(employees)
      .values([
        person(joinerId, 'AMT-001', '2026-12-10'),
        person(sixDayId, 'AMT-002', '2024-01-01'),
        person(noticeId, 'AMT-003', '2024-01-01', 'notice', '2027-01-15'),
        person(leaverId, 'AMT-004', '2024-01-01', 'resigned', '2026-12-08'),
        person(leftEarlierId, 'AMT-005', '2024-01-01', 'terminated', '2026-11-20'),
      ]);
    await db.insert(employeeWorkSchedules).values({
      tenantId,
      companyId,
      employeeId: sixDayId,
      workingDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
      startTime: '09:00',
      endTime: '18:00',
    });

    const [leaveType] = await db.select({ id: leaveTypes.id }).from(leaveTypes).limit(1);
    await db.insert(employeeLeaveRequests).values({
      id: 'lr_att_matrix_joiner',
      tenantId,
      companyId,
      employeeId: joinerId,
      leaveTypeId: leaveType!.id,
      leaveType: 'casual',
      startDate: '2026-12-14',
      endDate: '2026-12-14',
      totalDays: '1.00',
      calculationSnapshot: {},
      reason: 'Matrix regression test',
      status: 'approved',
    });
    await db.insert(attendanceOnDutyRequests).values({
      id: 'od_att_matrix_joiner',
      requestNumber: 'OD-AMT-0001',
      tenantId,
      companyId,
      employeeId: joinerId,
      odTypeId: 'client_visit',
      odTypeName: 'Client Visit',
      startDate: '2026-12-15',
      endDate: '2026-12-15',
      durationType: 'full_day',
      reason: 'Matrix regression test',
      status: 'approved',
    });

    rows = await repo.getPeriodMatrix(
      tenantId,
      companyId,
      '2026-12-01',
      '2026-12-31',
      undefined,
      undefined,
      { today: '2026-12-18', resolveHolidayDates: async () => new Set(['2026-12-16']) },
    );
  });

  afterAll(async () => {
    await removeCompanyRows();
    await getDb().delete(companies).where(eq(companies.id, companyId));
  });

  it('counts a mid-month joiner only from joining and not on days still to come', () => {
    const joiner = rows.find((r) => r.employeeId === joinerId)!;

    expect(Object.keys(joiner.days).sort()[0]).toBe('2026-12-10');
    expect(joiner.days['2026-12-12']!.status).toBe('off');
    expect(joiner.days['2026-12-14']!.status).toBe('on_leave');
    expect(joiner.days['2026-12-15']!.status).toBe('present');
    expect(joiner.days['2026-12-16']!.status).toBe('holiday');
    expect(joiner.days['2026-12-18']!.status).toBe('pending');
    // Only the 10th, 11th and 17th are working days with nothing to explain them.
    expect(joiner.totals.absent).toBe(3);
    expect(joiner.totals.onDutyDays).toBe(1);
  });

  it("uses the employee's working days instead of a fixed Saturday-Sunday weekend", () => {
    const sixDay = rows.find((r) => r.employeeId === sixDayId)!;

    expect(sixDay.days['2026-12-12']!.status).toBe('absent');
    expect(sixDay.days['2026-12-13']!.status).toBe('off');
  });

  it('includes staff on notice and leavers up to their last working day', () => {
    const ids = rows.map((r) => r.employeeId);
    const leaver = rows.find((r) => r.employeeId === leaverId)!;

    expect(ids).toContain(noticeId);
    expect(ids).not.toContain(leftEarlierId);
    expect(Object.keys(leaver.days).sort().at(-1)).toBe('2026-12-08');
    // 1-4 and 7-8 December are working days with no record; 5-6 are the weekend.
    expect(leaver.totals.absent).toBe(6);
  });
});
