import {
  attendanceMonthlySummaryRepository,
  type AttendanceMonthlySummaryRepository,
} from '../repository/attendanceMonthlySummary.repository.js';
import type { MonthlySummaryDailyRecord } from '../types/attendanceMonthlySummary.types.js';
import {
  AttendanceMonthlySummaryEngineService,
  leaveDaysOnDate,
  type LeaveOnDate,
} from './attendanceMonthlySummaryEngine.service.js';

/** One employee's day counts for a payroll period. Every employed day lands in exactly one bucket. */
export interface PayrollDayCounts {
  /** Days in the period on which the person was employed. */
  employedDays: number;
  scheduledDays: number;
  /** Worked days, on-duty days included. */
  presentDays: number;
  /** Part of presentDays credited through approved on-duty. */
  onDutyDays: number;
  halfDays: number;
  absentDays: number;
  /** Paid and partly paid leave. */
  paidLeaveDays: number;
  /** Loss of pay. */
  unpaidLeaveDays: number;
  holidayDays: number;
  weeklyOffDays: number;
  /** Scheduled days that have not happened yet. */
  pendingDays: number;
  /** presentDays + paidLeaveDays + holidayDays + weeklyOffDays */
  payableDays: number;
  workedMinutes: number;
  lateMinutes: number;
  lateMarks: number;
  /** Days HR should look at before paying. */
  unresolvedDays: number;
}

export interface EmployeePayrollDays extends PayrollDayCounts {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string | null;
  departmentName: string | null;
  employmentStatus: string;
}

export interface PayrollLeave extends LeaveOnDate {
  payrollImpact?: 'paid' | 'unpaid' | 'partly_paid' | null;
}

const EMPLOYEE_BATCH = 200;
const round = (n: number): number => Math.round(n * 100) / 100;

function monthsInRange(startDate: string, endDate: string): string[] {
  const months: string[] = [];
  let year = Number(startDate.slice(0, 4));
  let month = Number(startDate.slice(5, 7));
  for (;;) {
    const code = `${year}-${String(month).padStart(2, '0')}`;
    if (code > endDate.slice(0, 7)) return months;
    months.push(code);
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }
}

/**
 * Turns the monthly summary's daily records into payroll day counts, so the payroll
 * export and the Monthly Summary screen always classify a day the same way.
 */
export function summarizePayrollDays(
  records: MonthlySummaryDailyRecord[],
  leaves: PayrollLeave[],
  unsettledDates: ReadonlySet<string> = new Set(),
): PayrollDayCounts {
  const t = {
    scheduled: 0,
    present: 0,
    onDuty: 0,
    half: 0,
    absent: 0,
    paid: 0,
    unpaid: 0,
    holiday: 0,
    weeklyOff: 0,
    pending: 0,
    worked: 0,
    late: 0,
    lateMarks: 0,
    unresolved: 0,
  };

  for (const day of records) {
    const dayLeaves = leaves.filter((l) => l.startDate <= day.date && l.endDate >= day.date);
    const unpaidLeaves = dayLeaves.filter((l) => l.payrollImpact === 'unpaid');
    t.worked += day.actualWorkedMinutes;
    t.late += day.lateMinutes;
    if (day.isLate) t.lateMarks++;

    let needsReview =
      Boolean(day.isMissingPunch) ||
      day.hasException ||
      day.hasPendingRegularization ||
      unsettledDates.has(day.date);

    if (day.classification === 'weekly_off' || day.classification === 'holiday') {
      // Policies can charge unpaid leave for off days inside the leave (calendar days, sandwich rule).
      const lop = Math.min(
        1,
        unpaidLeaves.reduce((sum, l) => sum + (chargedOn(l, day.date) ?? 0), 0),
      );
      t.unpaid += lop;
      if (day.classification === 'holiday') t.holiday += 1 - lop;
      else t.weeklyOff += 1 - lop;
    } else {
      t.scheduled++;
      const portions = day.portions;
      if (!portions) {
        t.pending++;
        needsReview = true;
      } else {
        const claimed = dayLeaves.reduce((sum, l) => sum + leaveDaysOnDate(l, day.date), 0);
        const claimedPaid =
          claimed - unpaidLeaves.reduce((s, l) => s + leaveDaysOnDate(l, day.date), 0);
        const paid = Math.min(portions.leave, claimedPaid);
        t.present += portions.present;
        t.onDuty += portions.onDuty;
        t.absent += portions.absent;
        t.paid += paid;
        t.unpaid += portions.leave - paid;
        if (day.classification === 'half_day') t.half++;
        // Approved leave on a day that was also worked: HR must cancel one of them.
        if (portions.present + claimed > 1) needsReview = true;
        // Marked on leave with no request on file: paid or unpaid is unknown, so it is not paid.
        if (portions.leave > 0 && dayLeaves.length === 0) needsReview = true;
      }
    }
    if (needsReview) t.unresolved++;
  }

  return {
    employedDays: records.length,
    scheduledDays: t.scheduled,
    presentDays: round(t.present),
    onDutyDays: round(t.onDuty),
    halfDays: t.half,
    absentDays: round(t.absent),
    paidLeaveDays: round(t.paid),
    unpaidLeaveDays: round(t.unpaid),
    holidayDays: round(t.holiday),
    weeklyOffDays: round(t.weeklyOff),
    pendingDays: t.pending,
    payableDays: round(t.present + t.paid + t.holiday + t.weeklyOff),
    workedMinutes: t.worked,
    lateMinutes: t.late,
    lateMarks: t.lateMarks,
    unresolvedDays: t.unresolved,
  };
}

function chargedOn(leave: PayrollLeave, date: string): number | undefined {
  return leave.calculationSnapshot?.scheduleBreakdown?.find((d) => d.date === date)?.chargedDays;
}

export class AttendancePayrollDaysService {
  constructor(
    private readonly repo: AttendanceMonthlySummaryRepository = attendanceMonthlySummaryRepository,
    private readonly engine = new AttendanceMonthlySummaryEngineService(repo),
  ) {}

  /** Day counts for everyone employed at any time in the (inclusive) period. */
  async calculatePeriod(
    tenantId: string,
    companyId: string,
    startDate: string,
    endDate: string,
  ): Promise<EmployeePayrollDays[]> {
    const people = await this.repo.getEmployeesForPayrollPeriod(
      tenantId,
      companyId,
      startDate,
      endDate,
    );
    const months = monthsInRange(startDate, endDate);
    const result: EmployeePayrollDays[] = [];

    for (let i = 0; i < people.length; i += EMPLOYEE_BATCH) {
      const batch = people.slice(i, i + EMPLOYEE_BATCH);
      const sourcesByMonth = await Promise.all(
        months.map((month) => {
          const [year, monthNum] = month.split('-').map(Number) as [number, number];
          const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
          return this.repo.getDailySourcesForEmployeesMonth(
            tenantId,
            companyId,
            batch.map((e) => e.id),
            `${month}-01`,
            `${month}-${lastDay}`,
          );
        }),
      );

      const rows = await Promise.all(
        batch.map(async (person): Promise<EmployeePayrollDays> => {
          const records: MonthlySummaryDailyRecord[] = [];
          const leaves = new Map<string, PayrollLeave>();
          const unsettled = new Set<string>();

          for (const [index, month] of months.entries()) {
            const sources = sourcesByMonth[index]!.get(person.id);
            const { dailyRecords } = await this.engine.calculateEmployeeMonth(
              tenantId,
              companyId,
              person.id,
              month,
              { prefetchedSources: sources, prefetchedJoiningDate: person.joiningDate },
            );
            records.push(...dailyRecords);
            for (const leave of sources?.leaveRequests ?? []) leaves.set(leave.id, leave);
            for (const row of sources?.dailyRecords ?? []) {
              if (row.status === 'incomplete' || row.processingState === 'pending_review') {
                unsettled.add(row.date);
              }
            }
          }

          const lastDate =
            person.lastWorkingDate && person.lastWorkingDate < endDate
              ? person.lastWorkingDate
              : endDate;
          return {
            employeeId: person.id,
            employeeCode: person.employeeNumber,
            employeeName: [person.firstName, person.lastName].filter(Boolean).join(' '),
            departmentId: person.departmentId,
            departmentName: person.departmentName,
            employmentStatus: person.employmentStatus,
            ...summarizePayrollDays(
              records.filter((r) => r.date >= startDate && r.date <= lastDate),
              [...leaves.values()],
              unsettled,
            ),
          };
        }),
      );
      result.push(...rows);
    }
    return result;
  }
}

export const attendancePayrollDaysService = new AttendancePayrollDaysService();
