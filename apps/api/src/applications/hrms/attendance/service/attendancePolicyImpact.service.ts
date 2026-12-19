import { and, asc, eq, gte, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  attendanceMonthlySummaries,
  employeeAttendance,
  employees,
} from '../../../../db/schema.js';
import { BadRequestError } from '../../../../app/errors/AppError.js';
import {
  attendanceRepository,
  type AttendanceRepository,
} from '../repository/attendance.repository.js';
import { listLockedPeriodsFrom } from '../repository/attendanceLockedPeriods.repository.js';
import {
  attendanceCalculationService,
  type AttendanceCalculationService,
} from './attendanceCalculation.service.js';
import {
  attendanceHolidayService,
  type AttendanceHolidayService,
} from './attendanceHoliday.service.js';
import {
  attendancePolicyService,
  type AttendancePolicyService,
} from './attendancePolicy.service.js';
import { attendanceWorkdayService, formatDateInTimezone } from './attendanceWorkday.service.js';
import {
  defaultShiftScheduleProvider,
  type DefaultShiftScheduleProvider,
} from './shiftSchedule.provider.js';

/**
 * What publishing a policy version changes, and re-classifying the days it
 * covers (audit ATT-11 and ATT-21). A published version applies only to days
 * calculated afterwards, so days already recorded keep the old result until
 * they are re-classified here. Re-classification keeps each day's recorded
 * times and applies the effective policy; it never touches days in a locked or
 * finalized payroll period, nor days a person corrected (regularized).
 */

export type PolicyScope = 'company' | 'department' | 'employee';

export interface PolicyImpactQuery {
  scope: PolicyScope;
  scopeId?: string | null;
  effectiveFrom: string;
}

export interface PolicyImpact {
  scope: PolicyScope;
  scopeId: string | null;
  effectiveFrom: string;
  /** Company-local today; days from this date on are calculated when punched. */
  today: string;
  isBackDated: boolean;
  /** Employees the scope covers (a narrower override can still apply to some). */
  employeeCount: number;
  /** Recorded days from the effective date up to yesterday. */
  recordedDays: number;
  lockedDays: number;
  correctedDays: number;
  /** Recorded days that "Recalculate from date" would re-classify. */
  recalculableDays: number;
  /** First locked or finalized payroll period the effective date falls into or before. */
  lockedPeriod: { startDate: string; endDate: string } | null;
}

export interface RecalculateFromDateInput extends PolicyImpactQuery {
  /** Resume after this day (from the previous batch). */
  after?: { date: string; employeeId: string } | null;
}

export interface RecalculateFromDateResult {
  recalculated: number;
  skippedLocked: number;
  skippedCorrected: number;
  failed: Array<{ employeeId: string; date: string; error: string }>;
  remaining: number;
  next: { date: string; employeeId: string } | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BATCH_SIZE = 200;

function assertQuery(query: PolicyImpactQuery): void {
  if (!['company', 'department', 'employee'].includes(query.scope)) {
    throw new BadRequestError('scope must be company, department or employee');
  }
  if (query.scope !== 'company' && !query.scopeId) {
    throw new BadRequestError('scopeId is required for a department or employee policy');
  }
  if (!DATE_RE.test(query.effectiveFrom ?? '')) {
    throw new BadRequestError('effectiveFrom must be a date (YYYY-MM-DD)');
  }
}

export class AttendancePolicyImpactService {
  constructor(
    private readonly repo: AttendanceRepository = attendanceRepository,
    private readonly policyService: AttendancePolicyService = attendancePolicyService,
    private readonly calculator: AttendanceCalculationService = attendanceCalculationService,
    private readonly scheduleProvider: DefaultShiftScheduleProvider = defaultShiftScheduleProvider,
    private readonly holidayService: AttendanceHolidayService = attendanceHolidayService,
    private readonly todayFor: (tenantId: string, companyId: string) => Promise<string> = async (
      tenantId,
      companyId,
    ) =>
      formatDateInTimezone(
        new Date(),
        await attendanceWorkdayService.resolveTimezone(tenantId, companyId),
      ),
  ) {}

  async getImpact(
    tenantId: string,
    companyId: string,
    query: PolicyImpactQuery,
  ): Promise<PolicyImpact> {
    assertQuery(query);
    const today = await this.todayFor(tenantId, companyId);
    const db = getDb();
    const scopeFilter = this.employeeScope(query);

    const [employeeCountRow] = await db
      .select({ n: sql<number>`count(*)` })
      .from(employees)
      .where(
        and(eq(employees.tenantId, tenantId), eq(employees.companyId, companyId), scopeFilter),
      );

    const lockedPeriods = await listLockedPeriodsFrom(tenantId, companyId, query.effectiveFrom);
    const inLockedPeriod = (date: string) =>
      lockedPeriods.some((p) => p.startDate <= date && p.endDate >= date);

    const rows =
      query.effectiveFrom < today
        ? await db
            .select({
              date: employeeAttendance.date,
              isRegularized: employeeAttendance.isRegularized,
            })
            .from(employeeAttendance)
            .innerJoin(employees, eq(employees.id, employeeAttendance.employeeId))
            .where(
              and(
                eq(employeeAttendance.tenantId, tenantId),
                eq(employeeAttendance.companyId, companyId),
                gte(employeeAttendance.date, query.effectiveFrom),
                lt(employeeAttendance.date, today),
                scopeFilter,
              ),
            )
        : [];

    let lockedDays = 0;
    let correctedDays = 0;
    for (const row of rows) {
      if (inLockedPeriod(row.date)) lockedDays++;
      else if (row.isRegularized) correctedDays++;
    }

    return {
      scope: query.scope,
      scopeId: query.scopeId ?? null,
      effectiveFrom: query.effectiveFrom,
      today,
      isBackDated: query.effectiveFrom < today,
      employeeCount: Number(employeeCountRow?.n ?? 0),
      recordedDays: rows.length,
      lockedDays,
      correctedDays,
      recalculableDays: rows.length - lockedDays - correctedDays,
      lockedPeriod: lockedPeriods[0] ?? null,
    };
  }

  /**
   * Re-classifies up to one batch of recorded days in the scope, from
   * `effectiveFrom` up to yesterday, with the policy in effect on each day.
   * Call again with `next` until `remaining` is 0. Affected monthly summaries
   * that are not locked are marked stale, so they are rebuilt on next view.
   */
  async recalculateFromDate(
    tenantId: string,
    companyId: string,
    input: RecalculateFromDateInput,
    actorUserId?: string,
  ): Promise<RecalculateFromDateResult> {
    assertQuery(input);
    const today = await this.todayFor(tenantId, companyId);
    const db = getDb();
    const scopeFilter = this.employeeScope(input);
    const lockedPeriods = await listLockedPeriodsFrom(tenantId, companyId, input.effectiveFrom);
    const inLockedPeriod = (date: string) =>
      lockedPeriods.some((p) => p.startDate <= date && p.endDate >= date);

    const rangeAndScope = and(
      eq(employeeAttendance.tenantId, tenantId),
      eq(employeeAttendance.companyId, companyId),
      gte(employeeAttendance.date, input.effectiveFrom),
      lt(employeeAttendance.date, today),
      scopeFilter,
      input.after ? this.afterCursor(input.after) : undefined,
    );

    const rows = await db
      .select({
        id: employeeAttendance.id,
        employeeId: employeeAttendance.employeeId,
        date: employeeAttendance.date,
        checkInTime: employeeAttendance.checkInTime,
        checkOutTime: employeeAttendance.checkOutTime,
        isRegularized: employeeAttendance.isRegularized,
        calculationMetadata: employeeAttendance.calculationMetadata,
      })
      .from(employeeAttendance)
      .innerJoin(employees, eq(employees.id, employeeAttendance.employeeId))
      .where(rangeAndScope)
      .orderBy(asc(employeeAttendance.date), asc(employeeAttendance.employeeId))
      .limit(BATCH_SIZE);

    const result: RecalculateFromDateResult = {
      recalculated: 0,
      skippedLocked: 0,
      skippedCorrected: 0,
      failed: [],
      remaining: 0,
      next: null,
    };
    const touched = new Map<string, Set<string>>(); // employeeId -> months

    for (const row of rows) {
      if (inLockedPeriod(row.date)) {
        result.skippedLocked++;
        continue;
      }
      if (row.isRegularized) {
        result.skippedCorrected++;
        continue;
      }
      try {
        await this.reclassify(tenantId, companyId, row, actorUserId);
        result.recalculated++;
        const months = touched.get(row.employeeId) ?? new Set<string>();
        months.add(row.date.slice(0, 7));
        touched.set(row.employeeId, months);
      } catch (err) {
        result.failed.push({
          employeeId: row.employeeId,
          date: row.date,
          error: err instanceof Error ? err.message : 'Calculation error',
        });
      }
    }

    for (const [employeeId, months] of touched) {
      await db
        .update(attendanceMonthlySummaries)
        .set({ calculationState: 'stale', updatedAt: new Date() })
        .where(
          and(
            eq(attendanceMonthlySummaries.tenantId, tenantId),
            eq(attendanceMonthlySummaries.companyId, companyId),
            eq(attendanceMonthlySummaries.employeeId, employeeId),
            inArray(attendanceMonthlySummaries.month, [...months]),
            eq(attendanceMonthlySummaries.isLocked, false),
          ),
        );
    }

    const last = rows[rows.length - 1];
    if (last && rows.length === BATCH_SIZE) {
      const cursor = { date: last.date, employeeId: last.employeeId };
      const [remainingRow] = await db
        .select({ n: sql<number>`count(*)` })
        .from(employeeAttendance)
        .innerJoin(employees, eq(employees.id, employeeAttendance.employeeId))
        .where(
          and(
            eq(employeeAttendance.tenantId, tenantId),
            eq(employeeAttendance.companyId, companyId),
            gte(employeeAttendance.date, input.effectiveFrom),
            lt(employeeAttendance.date, today),
            scopeFilter,
            this.afterCursor(cursor),
          ),
        );
      result.remaining = Number(remainingRow?.n ?? 0);
      result.next = result.remaining > 0 ? cursor : null;
    }
    return result;
  }

  /** Applies the effective policy to one recorded day, keeping its times. */
  private async reclassify(
    tenantId: string,
    companyId: string,
    row: {
      id: string;
      employeeId: string;
      date: string;
      checkInTime: string | null;
      checkOutTime: string | null;
      calculationMetadata: unknown;
    },
    actorUserId?: string,
  ): Promise<void> {
    const { employeeId, date } = row;
    const [schedule, policy, onLeave, holiday, punchLog] = await Promise.all([
      this.scheduleProvider.getEmployeeSchedule(tenantId, companyId, employeeId, date),
      this.policyService.getEffectivePolicy(tenantId, companyId, date, employeeId),
      this.scheduleProvider.isEmployeeOnApprovedLeave(tenantId, companyId, employeeId, date),
      this.holidayService.resolveHolidayForEmployee(tenantId, companyId, employeeId, date),
      this.repo.getPunches(tenantId, companyId, { employeeId, date, limit: 50 }),
    ]);

    // Break time from break-out/break-in pairs; differences need no time zone.
    const toMs = (t: string | Date) => (t instanceof Date ? t.getTime() : new Date(t).getTime());
    let openBreak: number | null = null;
    let actualBreakMinutes = 0;
    for (const p of [...punchLog.punches].sort((a, b) => toMs(a.punchTime) - toMs(b.punchTime))) {
      if (p.punchType === 'break_out') openBreak = toMs(p.punchTime);
      else if (p.punchType === 'break_in' && openBreak !== null) {
        actualBreakMinutes += Math.max(0, Math.round((toMs(p.punchTime) - openBreak) / 60000));
        openBreak = null;
      }
    }

    const calc = this.calculator.calculate({
      date,
      checkInTime: row.checkInTime,
      checkOutTime: row.checkOutTime,
      schedule,
      policy,
      actualBreakMinutes,
      isOnApprovedLeave: onLeave,
      isHoliday: holiday.isHoliday,
      holidayLookupFailed: holiday.lookupFailed,
      holidayName: holiday.holidayName,
      isToday: false,
    });

    const previous =
      row.calculationMetadata && typeof row.calculationMetadata === 'object'
        ? (row.calculationMetadata as Record<string, unknown>)
        : {};
    await this.repo.updateDailyAttendance(row.id, {
      status: calc.status,
      processingState: calc.processingState,
      workedMinutes: calc.workedMinutes,
      lateMinutes: calc.lateMinutes,
      earlyMinutes: calc.earlyMinutes,
      isLate: calc.isLate,
      isEarlyExit: calc.isEarlyExit,
      isMissingPunch: calc.isMissingPunch,
      shiftScheduleRef: calc.shiftScheduleRef,
      calculationMetadata: {
        ...previous,
        ...calc.calculationMetadata,
        policyId: policy.id,
        recalculatedByUserId: actorUserId,
        recalculatedAt: new Date().toISOString(),
        recalculatedReason: 'policy_recalculate_from_date',
      },
    });
  }

  private employeeScope(query: PolicyImpactQuery): SQL | undefined {
    if (query.scope === 'department') return eq(employees.departmentId, query.scopeId!);
    if (query.scope === 'employee') return eq(employees.id, query.scopeId!);
    return undefined;
  }

  private afterCursor(after: { date: string; employeeId: string }): SQL | undefined {
    return or(
      sql`${employeeAttendance.date} > ${after.date}`,
      and(
        eq(employeeAttendance.date, after.date),
        sql`${employeeAttendance.employeeId} > ${after.employeeId}`,
      ),
    );
  }
}

export const attendancePolicyImpactService = new AttendancePolicyImpactService();
