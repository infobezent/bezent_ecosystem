import {
  eq,
  ne,
  and,
  asc,
  desc,
  sql,
  gte,
  lte,
  or,
  like,
  inArray,
  notInArray,
  isNull,
} from 'drizzle-orm';
import { matchShiftTemplateForSchedule } from '../service/attendanceCalculation.service.js';
import { getDb } from '../../../../db/connection.js';
import {
  attendanceMonthlySummaries,
  attendanceMonthlyReviews,
  attendanceMonthlyReadinessEvaluations,
  attendanceMonthlyAudits,
  employees,
  departments,
  locations,
  users,
  employeeAttendance,
  attendancePunches,
  attendanceOnDutyWorkdays,
  employeeLeaveRequests,
  leaveTypes,
  attendanceRegularizations,
  attendanceExceptions,
  employeeWorkSchedules,
  attendancePeriods,
  attendanceGeneralSettings,
  employeeNotifications,
  hrmsShifts,
  hrmsShiftAssignments,
  attendanceOvertimePolicies,
  attendanceOvertimeRequests,
  type AttendanceMonthlySummary,
  type NewAttendanceMonthlySummary,
  type AttendanceMonthlyReview,
  type NewAttendanceMonthlyReview,
  type AttendanceMonthlyReadinessEvaluation,
  type NewAttendanceMonthlyReadinessEvaluation,
  type AttendanceMonthlyAudit,
  type NewAttendanceMonthlyAudit,
  type EmployeeWorkSchedule,
} from '../../../../db/schema.js';
import type {
  MonthlySummaryFilter,
  MonthlySummaryRow,
  MonthlySummaryCounters,
} from '../types/attendanceMonthlySummary.types.js';
import { leaveHolidaysService } from '../../leave/service/leaveHolidays.service.js';

type ShiftScheduleOverlayCandidate = {
  id: string;
  name: string;
  code: string;
  workingDays: string[];
  startTime: string;
  endTime: string;
  breakMinutes: number;
  lunchMinutes: number;
  isActive: boolean;
};

export class AttendanceMonthlySummaryRepository {
  async getSummaryById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<MonthlySummaryRow | null> {
    const db = getDb();
    const rows = await db
      .select({
        summary: attendanceMonthlySummaries,
        employee: employees,
        department: departments,
        location: locations,
        schedule: employeeWorkSchedules,
        assignedUser: users,
      })
      .from(attendanceMonthlySummaries)
      .innerJoin(employees, eq(attendanceMonthlySummaries.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(locations, eq(employees.locationId, locations.id))
      .leftJoin(employeeWorkSchedules, eq(employees.id, employeeWorkSchedules.employeeId))
      .leftJoin(users, eq(attendanceMonthlySummaries.assignedReviewerId, users.id))
      .where(
        and(
          eq(attendanceMonthlySummaries.id, id),
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
        ),
      )
      .limit(1);

    if (!rows || rows.length === 0 || !rows[0]) return null;
    const r = rows[0];
    const enrichment = await this.loadMonthEnrichmentMaps(tenantId, companyId, r.summary.month);
    return this.mapToRow(
      r.summary,
      r.employee,
      r.department,
      r.assignedUser,
      r.location,
      r.schedule,
      enrichment,
    );
  }

  async getSummaryByEmployeeMonth(
    tenantId: string,
    companyId: string,
    employeeId: string,
    month: string,
  ): Promise<AttendanceMonthlySummary | null> {
    const db = getDb();
    const rows = await db
      .select()
      .from(attendanceMonthlySummaries)
      .where(
        and(
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
          eq(attendanceMonthlySummaries.employeeId, employeeId),
          eq(attendanceMonthlySummaries.month, month),
        ),
      )
      .limit(1);

    return rows[0] ?? null;
  }

  async listSummaryStatesForMonth(
    tenantId: string,
    companyId: string,
    month: string,
  ): Promise<
    Array<{
      employeeId: string;
      isLocked: boolean;
      calculationState: string;
      scheduledDays: number;
      presentDays: string | number;
      weeklyOffDays: number;
    }>
  > {
    const db = getDb();
    return db
      .select({
        employeeId: attendanceMonthlySummaries.employeeId,
        isLocked: attendanceMonthlySummaries.isLocked,
        calculationState: attendanceMonthlySummaries.calculationState,
        scheduledDays: attendanceMonthlySummaries.scheduledDays,
        presentDays: attendanceMonthlySummaries.presentDays,
        weeklyOffDays: attendanceMonthlySummaries.weeklyOffDays,
      })
      .from(attendanceMonthlySummaries)
      .where(
        and(
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
          eq(attendanceMonthlySummaries.month, month),
        ),
      );
  }

  async listSummaries(
    tenantId: string,
    companyId: string,
    filter: MonthlySummaryFilter,
  ): Promise<{ items: MonthlySummaryRow[]; totalCount: number }> {
    const db = getDb();
    const conditions = [
      eq(attendanceMonthlySummaries.tenantId, tenantId),
      eq(attendanceMonthlySummaries.companyId, companyId),
      eq(attendanceMonthlySummaries.month, filter.month),
    ];

    if (filter.search) {
      const term = `%${filter.search}%`;
      conditions.push(
        or(
          like(employees.firstName, term),
          like(employees.lastName, term),
          like(employees.employeeNumber, term),
          like(employees.email, term),
        )!,
      );
    }

    const splitCsv = (raw?: string): string[] =>
      raw
        ? raw
            .split(',')
            .map((v) => v.trim())
            .filter((v) => v.length > 0 && v.toLowerCase() !== 'all')
        : [];

    const departmentIds = splitCsv(filter.departmentId);
    if (departmentIds.length === 1) {
      conditions.push(eq(employees.departmentId, departmentIds[0]!));
    } else if (departmentIds.length > 1) {
      conditions.push(inArray(employees.departmentId, departmentIds));
    }

    const locationIds = splitCsv(filter.locationId);
    if (locationIds.length === 1) {
      conditions.push(eq(employees.locationId, locationIds[0]!));
    } else if (locationIds.length > 1) {
      conditions.push(inArray(employees.locationId, locationIds));
    }

    const empTypeAliases: Record<string, 'full_time' | 'part_time' | 'contract' | 'intern'> = {
      full_time: 'full_time',
      ft: 'full_time',
      part_time: 'part_time',
      pt: 'part_time',
      contract: 'contract',
      cnt: 'contract',
      contractor: 'contract',
      intern: 'intern',
      int: 'intern',
      internship: 'intern',
    };
    const requestedEmpTypes = splitCsv(filter.employmentType)
      .map((t) => empTypeAliases[t.toLowerCase()])
      .filter((t): t is 'full_time' | 'part_time' | 'contract' | 'intern' => Boolean(t));
    if (requestedEmpTypes.length === 1) {
      conditions.push(eq(employees.employmentType, requestedEmpTypes[0]!));
    } else if (requestedEmpTypes.length > 1) {
      conditions.push(inArray(employees.employmentType, requestedEmpTypes));
    }

    if (filter.payrollReadiness) {
      conditions.push(eq(attendanceMonthlySummaries.payrollReadiness, filter.payrollReadiness));
    }

    const reviewTokens = splitCsv(filter.reviewState);
    if (reviewTokens.length > 0) {
      const mappedStates = new Set<
        'not_reviewed' | 'in_review' | 'needs_correction' | 'reviewed' | 'reopened'
      >();
      let includeFrozen = false;
      for (const token of reviewTokens) {
        const norm = token.toLowerCase();
        if (norm === 'frozen' || norm === 'locked') {
          includeFrozen = true;
        } else if (norm === 'pending' || norm === 'not_reviewed') {
          mappedStates.add('not_reviewed');
        } else if (norm === 'in_review') {
          mappedStates.add('in_review');
        } else if (norm === 'approved' || norm === 'reviewed') {
          mappedStates.add('reviewed');
        } else if (norm === 'needs_correction') {
          mappedStates.add('needs_correction');
        } else if (norm === 'reopened') {
          mappedStates.add('reopened');
        } else if (norm === 'needs_review') {
          mappedStates.add('not_reviewed');
          mappedStates.add('in_review');
          mappedStates.add('needs_correction');
          mappedStates.add('reopened');
        }
      }
      const statesArr = Array.from(mappedStates);
      if (statesArr.length > 0 && includeFrozen) {
        conditions.push(
          or(
            statesArr.length === 1
              ? eq(attendanceMonthlySummaries.reviewState, statesArr[0]!)
              : inArray(attendanceMonthlySummaries.reviewState, statesArr),
            eq(attendanceMonthlySummaries.isLocked, true),
          )!,
        );
      } else if (statesArr.length === 1) {
        conditions.push(eq(attendanceMonthlySummaries.reviewState, statesArr[0]!));
      } else if (statesArr.length > 1) {
        conditions.push(inArray(attendanceMonthlySummaries.reviewState, statesArr));
      } else if (includeFrozen) {
        conditions.push(eq(attendanceMonthlySummaries.isLocked, true));
      }
    }

    if (filter.isLocked !== undefined) {
      conditions.push(eq(attendanceMonthlySummaries.isLocked, filter.isLocked));
    }

    if (filter.hasExceptions) {
      conditions.push(sql`${attendanceMonthlySummaries.unresolvedExceptions} > 0`);
    }

    if (filter.hasPendingCorrections) {
      conditions.push(sql`${attendanceMonthlySummaries.pendingCorrections} > 0`);
    }

    if (filter.hasProcessingIssues) {
      conditions.push(sql`${attendanceMonthlySummaries.processingIssues} > 0`);
    }

    // Counter quick-filters
    if (filter.counterFilter) {
      switch (filter.counterFilter) {
        case 'ready':
          conditions.push(eq(attendanceMonthlySummaries.payrollReadiness, 'ready'));
          break;
        case 'needs_review':
          conditions.push(
            or(
              eq(attendanceMonthlySummaries.reviewState, 'not_reviewed'),
              eq(attendanceMonthlySummaries.reviewState, 'in_review'),
              eq(attendanceMonthlySummaries.reviewState, 'needs_correction'),
              eq(attendanceMonthlySummaries.reviewState, 'reopened'),
              eq(attendanceMonthlySummaries.payrollReadiness, 'needs_review'),
            )!,
          );
          break;
        case 'issues':
          conditions.push(sql`${attendanceMonthlySummaries.processingIssues} > 0`);
          break;
        case 'locked':
          conditions.push(eq(attendanceMonthlySummaries.isLocked, true));
          break;
        case 'corrections':
          conditions.push(sql`${attendanceMonthlySummaries.pendingCorrections} > 0`);
          break;
      }
    }

    const whereClause = and(...conditions);
    const shiftFilters = splitCsv(filter.shiftId).map((s) => s.toLowerCase());
    const hasPostSqlFilters =
      shiftFilters.length > 0 ||
      filter.minAbsentDays !== undefined ||
      filter.minPendingDays !== undefined ||
      filter.minLateDays !== undefined ||
      filter.maxAttendancePct !== undefined ||
      Boolean(filter.hasMissedPunch);

    const page = Math.max(1, filter.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));
    const offset = (page - 1) * pageSize;

    const enrichment = await this.loadMonthEnrichmentMaps(tenantId, companyId, filter.month);

    if (hasPostSqlFilters) {
      const allRows = await db
        .select({
          summary: attendanceMonthlySummaries,
          employee: employees,
          department: departments,
          location: locations,
          schedule: employeeWorkSchedules,
          assignedUser: users,
        })
        .from(attendanceMonthlySummaries)
        .innerJoin(employees, eq(attendanceMonthlySummaries.employeeId, employees.id))
        .leftJoin(departments, eq(employees.departmentId, departments.id))
        .leftJoin(locations, eq(employees.locationId, locations.id))
        .leftJoin(employeeWorkSchedules, eq(employees.id, employeeWorkSchedules.employeeId))
        .leftJoin(users, eq(attendanceMonthlySummaries.assignedReviewerId, users.id))
        .where(whereClause)
        .orderBy(desc(attendanceMonthlySummaries.updatedAt));

      const filteredItems = allRows
        .map((r) =>
          this.mapToRow(
            r.summary,
            r.employee,
            r.department,
            r.assignedUser,
            r.location,
            r.schedule,
            enrichment,
          ),
        )
        .filter((row) => {
          if (shiftFilters.length > 0) {
            const rowShiftId = (row.shiftId ?? '').toLowerCase();
            const rowShiftName = (row.shiftName ?? '').toLowerCase();
            const rowShiftRef = (row.shiftScheduleRef ?? '').toLowerCase();
            const matchedShift = shiftFilters.some(
              (sf) =>
                (rowShiftId && rowShiftId === sf) ||
                (rowShiftName && (rowShiftName === sf || rowShiftName.includes(sf))) ||
                (rowShiftRef && rowShiftRef.includes(sf)),
            );
            if (!matchedShift) return false;
          }
          if (filter.minAbsentDays !== undefined && row.absentDays < filter.minAbsentDays) {
            return false;
          }
          if (
            filter.minPendingDays !== undefined &&
            (row.pendingDays ?? 0) < filter.minPendingDays
          ) {
            return false;
          }
          if (filter.minLateDays !== undefined && row.lateOccurrences < filter.minLateDays) {
            return false;
          }
          if (
            filter.maxAttendancePct !== undefined &&
            filter.maxAttendancePct < 100 &&
            (row.attendancePercentage ?? 100) >= filter.maxAttendancePct
          ) {
            return false;
          }
          if (filter.hasMissedPunch && !row.hasMissedPunch) {
            return false;
          }
          return true;
        });

      return {
        items: filteredItems.slice(offset, offset + pageSize),
        totalCount: filteredItems.length,
      };
    }

    // Count
    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(attendanceMonthlySummaries)
      .innerJoin(employees, eq(attendanceMonthlySummaries.employeeId, employees.id))
      .where(whereClause);
    const totalCount = Number(countResult[0]?.count ?? 0);

    const rows = await db
      .select({
        summary: attendanceMonthlySummaries,
        employee: employees,
        department: departments,
        location: locations,
        schedule: employeeWorkSchedules,
        assignedUser: users,
      })
      .from(attendanceMonthlySummaries)
      .innerJoin(employees, eq(attendanceMonthlySummaries.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(locations, eq(employees.locationId, locations.id))
      .leftJoin(employeeWorkSchedules, eq(employees.id, employeeWorkSchedules.employeeId))
      .leftJoin(users, eq(attendanceMonthlySummaries.assignedReviewerId, users.id))
      .where(whereClause)
      .orderBy(desc(attendanceMonthlySummaries.updatedAt))
      .limit(pageSize)
      .offset(offset);

    const items = rows.map((r) =>
      this.mapToRow(
        r.summary,
        r.employee,
        r.department,
        r.assignedUser,
        r.location,
        r.schedule,
        enrichment,
      ),
    );

    return { items, totalCount };
  }

  async getCounters(
    tenantId: string,
    companyId: string,
    month: string,
  ): Promise<MonthlySummaryCounters> {
    const db = getDb();
    const rows = await db
      .select({
        totalEmployees: sql<number>`count(distinct ${attendanceMonthlySummaries.employeeId})`,
        readyForPayroll: sql<number>`count(case when ${attendanceMonthlySummaries.payrollReadiness} = 'ready' then 1 end)`,
        needsReview: sql<number>`count(case when ${attendanceMonthlySummaries.reviewState} in ('not_reviewed', 'in_review', 'needs_correction', 'reopened') or ${attendanceMonthlySummaries.payrollReadiness} = 'needs_review' then 1 end)`,
        processingIssues: sql<number>`count(case when ${attendanceMonthlySummaries.processingIssues} > 0 then 1 end)`,
        locked: sql<number>`count(case when ${attendanceMonthlySummaries.isLocked} = true then 1 end)`,
        pendingCorrections: sql<number>`count(case when ${attendanceMonthlySummaries.pendingCorrections} > 0 then 1 end)`,
        pending: sql<number>`count(case when (${attendanceMonthlySummaries.isLocked} = false or ${attendanceMonthlySummaries.isLocked} is null) and (${attendanceMonthlySummaries.reviewState} in ('not_reviewed', 'in_review', 'needs_correction', 'reopened') or ${attendanceMonthlySummaries.reviewState} is null) then 1 end)`,
        approved: sql<number>`count(case when (${attendanceMonthlySummaries.isLocked} = false or ${attendanceMonthlySummaries.isLocked} is null) and ${attendanceMonthlySummaries.reviewState} = 'reviewed' then 1 end)`,
        frozen: sql<number>`count(case when ${attendanceMonthlySummaries.isLocked} = true then 1 end)`,
        lossOfPayDays: sql<number>`coalesce(sum(${attendanceMonthlySummaries.absentDays}), 0)`,
        overtimeMinutes: sql<number>`coalesce(sum(case when ${attendanceMonthlySummaries.actualWorkedMinutes} > ${attendanceMonthlySummaries.scheduledMinutes} then (${attendanceMonthlySummaries.actualWorkedMinutes} - ${attendanceMonthlySummaries.scheduledMinutes}) else 0 end), 0)`,
      })
      .from(attendanceMonthlySummaries)
      .where(
        and(
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
          eq(attendanceMonthlySummaries.month, month),
        ),
      );

    const c = rows[0];
    const totalEmployees = Number(c?.totalEmployees ?? 0);
    const locked = Number(c?.locked ?? 0);
    const frozen = Number(c?.frozen ?? locked);
    const approved = Number(c?.approved ?? c?.readyForPayroll ?? 0);
    const pending = Number(
      c?.pending ?? c?.needsReview ?? Math.max(0, totalEmployees - approved - frozen),
    );
    const lossOfPayDays = Number(Number(c?.lossOfPayDays ?? 0).toFixed(2));
    const overtimeHours = Number((Number(c?.overtimeMinutes ?? 0) / 60).toFixed(1));

    return {
      totalEmployees,
      readyForPayroll: Number(c?.readyForPayroll ?? 0),
      needsReview: Number(c?.needsReview ?? 0),
      processingIssues: Number(c?.processingIssues ?? 0),
      locked,
      pendingCorrections: Number(c?.pendingCorrections ?? 0),
      pending,
      approved,
      frozen,
      lossOfPayDays,
      overtimeHours,
    };
  }

  async upsertSummary(data: NewAttendanceMonthlySummary): Promise<void> {
    const db = getDb();
    await db
      .insert(attendanceMonthlySummaries)
      .values(data)
      .onDuplicateKeyUpdate({
        set: {
          timezone: data.timezone,
          scheduledDays: data.scheduledDays,
          scheduledMinutes: data.scheduledMinutes,
          presentDays: data.presentDays,
          absentDays: data.absentDays,
          leaveDays: data.leaveDays,
          onDutyDays: data.onDutyDays,
          weeklyOffDays: data.weeklyOffDays,
          holidayDays: data.holidayDays,
          actualWorkedMinutes: data.actualWorkedMinutes,
          policyCreditedMinutes: data.policyCreditedMinutes,
          lateOccurrences: data.lateOccurrences,
          lateMinutes: data.lateMinutes,
          earlyExitOccurrences: data.earlyExitOccurrences,
          earlyExitMinutes: data.earlyExitMinutes,
          unresolvedExceptions: data.unresolvedExceptions,
          pendingCorrections: data.pendingCorrections,
          processingIssues: data.processingIssues,
          calculationState: data.calculationState,
          reviewState: data.reviewState,
          payrollReadiness: data.payrollReadiness,
          isLocked: data.isLocked,
          periodLockId: data.periodLockId,
          version: data.version,
          sourceFingerprint: data.sourceFingerprint,
          lastCalculatedAt: new Date(),
          updatedAt: new Date(),
        },
      });
  }

  async updateSummary(id: string, updates: Partial<NewAttendanceMonthlySummary>): Promise<void> {
    const db = getDb();
    await db
      .update(attendanceMonthlySummaries)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(attendanceMonthlySummaries.id, id));
  }

  async createReview(data: NewAttendanceMonthlyReview): Promise<void> {
    const db = getDb();
    await db.insert(attendanceMonthlyReviews).values(data);
  }

  async getReviewHistory(
    monthlySummaryId: string,
  ): Promise<Array<AttendanceMonthlyReview & { reviewerName?: string }>> {
    const db = getDb();
    const rows = await db
      .select({
        review: attendanceMonthlyReviews,
        user: users,
      })
      .from(attendanceMonthlyReviews)
      .leftJoin(users, eq(attendanceMonthlyReviews.reviewerUserId, users.id))
      .where(eq(attendanceMonthlyReviews.monthlySummaryId, monthlySummaryId))
      .orderBy(desc(attendanceMonthlyReviews.createdAt));

    return rows.map((r) => ({
      ...r.review,
      reviewerName: r.user ? `${r.user.firstName} ${r.user.lastName ?? ''}`.trim() : undefined,
    }));
  }

  async createReadinessEvaluation(data: NewAttendanceMonthlyReadinessEvaluation): Promise<void> {
    const db = getDb();
    await db.insert(attendanceMonthlyReadinessEvaluations).values(data);
  }

  async getLatestReadinessEvaluation(
    monthlySummaryId: string,
  ): Promise<AttendanceMonthlyReadinessEvaluation | null> {
    const db = getDb();
    const rows = await db
      .select()
      .from(attendanceMonthlyReadinessEvaluations)
      .where(eq(attendanceMonthlyReadinessEvaluations.monthlySummaryId, monthlySummaryId))
      .orderBy(desc(attendanceMonthlyReadinessEvaluations.evaluatedAt))
      .limit(1);

    return rows[0] ?? null;
  }

  async createAudit(data: NewAttendanceMonthlyAudit): Promise<void> {
    const db = getDb();
    await db.insert(attendanceMonthlyAudits).values(data);
  }

  async getAuditHistory(
    monthlySummaryId: string,
  ): Promise<Array<AttendanceMonthlyAudit & { actorName?: string }>> {
    const db = getDb();
    const rows = await db
      .select({
        audit: attendanceMonthlyAudits,
        user: users,
      })
      .from(attendanceMonthlyAudits)
      .leftJoin(users, eq(attendanceMonthlyAudits.actorUserId, users.id))
      .where(eq(attendanceMonthlyAudits.monthlySummaryId, monthlySummaryId))
      .orderBy(desc(attendanceMonthlyAudits.createdAt));

    return rows.map((r) => ({
      ...r.audit,
      actorName: r.user ? `${r.user.firstName} ${r.user.lastName ?? ''}`.trim() : undefined,
    }));
  }

  async getActiveEmployeesForMonth(
    tenantId: string,
    companyId: string,
    month: string,
  ): Promise<
    Array<{
      id: string;
      employeeNumber: string;
      firstName: string;
      lastName: string | null;
      joiningDate: string;
      employmentStatus: string;
      departmentId: string | null;
    }>
  > {
    const db = getDb();
    const monthEnd = `${month}-31`;

    return db
      .select({
        id: employees.id,
        employeeNumber: employees.employeeNumber,
        firstName: employees.firstName,
        lastName: employees.lastName,
        joiningDate: employees.joiningDate,
        employmentStatus: employees.employmentStatus,
        departmentId: employees.departmentId,
      })
      .from(employees)
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          lte(employees.joiningDate, monthEnd),
        ),
      );
  }

  /** Everyone employed at any time in the inclusive period, whatever their status is today. */
  async getEmployeesForPayrollPeriod(
    tenantId: string,
    companyId: string,
    startDate: string,
    endDate: string,
  ) {
    return getDb()
      .select({
        id: employees.id,
        employeeNumber: employees.employeeNumber,
        firstName: employees.firstName,
        lastName: employees.lastName,
        joiningDate: employees.joiningDate,
        lastWorkingDate: employees.lastWorkingDate,
        employmentStatus: employees.employmentStatus,
        departmentId: employees.departmentId,
        departmentName: departments.name,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          ne(employees.employmentStatus, 'pending_activation'),
          lte(employees.joiningDate, endDate),
          or(
            gte(employees.lastWorkingDate, startDate),
            and(
              isNull(employees.lastWorkingDate),
              notInArray(employees.employmentStatus, ['terminated', 'resigned']),
            ),
          ),
        ),
      )
      .orderBy(asc(employees.employeeNumber));
  }

  async getDailySourcesForEmployeeMonth(
    tenantId: string,
    companyId: string,
    employeeId: string,
    startDate: string,
    endDate: string,
  ) {
    const db = getDb();

    const [
      dailyRecords,
      odWorkdays,
      leaveRequests,
      regularizations,
      exceptions,
      schedules,
      periods,
      punches,
      overtimeRequests,
      overtimePolicies,
      shiftTemplates,
      generalSettingsRows,
      empLocationRows,
    ] = await Promise.all([
      db
        .select()
        .from(employeeAttendance)
        .where(
          and(
            eq(employeeAttendance.tenantId, tenantId),
            eq(employeeAttendance.companyId, companyId),
            eq(employeeAttendance.employeeId, employeeId),
            gte(employeeAttendance.date, startDate),
            lte(employeeAttendance.date, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceOnDutyWorkdays)
        .where(
          and(
            eq(attendanceOnDutyWorkdays.tenantId, tenantId),
            eq(attendanceOnDutyWorkdays.companyId, companyId),
            eq(attendanceOnDutyWorkdays.employeeId, employeeId),
            gte(attendanceOnDutyWorkdays.workday, startDate),
            lte(attendanceOnDutyWorkdays.workday, endDate),
          ),
        ),
      db
        .select({
          request: employeeLeaveRequests,
          leaveTypeCode: leaveTypes.code,
          payrollImpact: leaveTypes.payrollImpact,
        })
        .from(employeeLeaveRequests)
        .innerJoin(leaveTypes, eq(leaveTypes.id, employeeLeaveRequests.leaveTypeId))
        .where(
          and(
            eq(employeeLeaveRequests.tenantId, tenantId),
            eq(employeeLeaveRequests.companyId, companyId),
            eq(employeeLeaveRequests.employeeId, employeeId),
            inArray(employeeLeaveRequests.status, ['approved', 'cancellation_pending']),
            lte(employeeLeaveRequests.startDate, endDate),
            gte(employeeLeaveRequests.endDate, startDate),
          ),
        )
        .then((rows) =>
          rows.map((r) => ({
            ...r.request,
            leaveTypeCode: r.leaveTypeCode,
            payrollImpact: r.payrollImpact,
          })),
        ),
      db
        .select()
        .from(attendanceRegularizations)
        .where(
          and(
            eq(attendanceRegularizations.tenantId, tenantId),
            eq(attendanceRegularizations.companyId, companyId),
            eq(attendanceRegularizations.employeeId, employeeId),
            gte(attendanceRegularizations.workday, startDate),
            lte(attendanceRegularizations.workday, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceExceptions)
        .where(
          and(
            eq(attendanceExceptions.tenantId, tenantId),
            eq(attendanceExceptions.companyId, companyId),
            eq(attendanceExceptions.employeeId, employeeId),
            gte(attendanceExceptions.workday, startDate),
            lte(attendanceExceptions.workday, endDate),
          ),
        ),
      db
        .select()
        .from(employeeWorkSchedules)
        .where(eq(employeeWorkSchedules.employeeId, employeeId))
        .limit(1),
      db
        .select()
        .from(attendancePeriods)
        .where(
          and(
            eq(attendancePeriods.tenantId, tenantId),
            eq(attendancePeriods.companyId, companyId),
            lte(attendancePeriods.startDate, endDate),
            gte(attendancePeriods.endDate, startDate),
          ),
        ),
      db
        .select()
        .from(attendancePunches)
        .where(
          and(
            eq(attendancePunches.tenantId, tenantId),
            eq(attendancePunches.companyId, companyId),
            eq(attendancePunches.employeeId, employeeId),
            or(
              and(
                gte(attendancePunches.workday, startDate),
                lte(attendancePunches.workday, endDate),
              ),
              and(
                sql`${attendancePunches.workday} IS NULL`,
                gte(attendancePunches.punchTime, new Date(`${startDate}T00:00:00.000Z`)),
                lte(attendancePunches.punchTime, new Date(`${endDate}T23:59:59.999Z`)),
              ),
            )!,
          ),
        ),
      db
        .select()
        .from(attendanceOvertimeRequests)
        .where(
          and(
            eq(attendanceOvertimeRequests.tenantId, tenantId),
            eq(attendanceOvertimeRequests.companyId, companyId),
            eq(attendanceOvertimeRequests.employeeId, employeeId),
            eq(attendanceOvertimeRequests.status, 'approved'),
            gte(attendanceOvertimeRequests.workDate, startDate),
            lte(attendanceOvertimeRequests.workDate, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceOvertimePolicies)
        .where(
          and(
            eq(attendanceOvertimePolicies.tenantId, tenantId),
            eq(attendanceOvertimePolicies.companyId, companyId),
            eq(attendanceOvertimePolicies.status, 'published'),
            eq(attendanceOvertimePolicies.isEnabled, true),
          ),
        )
        .orderBy(
          desc(attendanceOvertimePolicies.overridesPriority),
          desc(attendanceOvertimePolicies.version),
        ),
      db
        .select()
        .from(hrmsShifts)
        .where(and(eq(hrmsShifts.tenantId, tenantId), eq(hrmsShifts.companyId, companyId)))
        .orderBy(asc(hrmsShifts.createdAt), asc(hrmsShifts.id)),
      db
        .select({ alertPreferences: attendanceGeneralSettings.alertPreferences })
        .from(attendanceGeneralSettings)
        .where(
          and(
            eq(attendanceGeneralSettings.tenantId, tenantId),
            eq(attendanceGeneralSettings.companyId, companyId),
          ),
        )
        .limit(1),
      db
        .select({ locationId: employees.locationId })
        .from(employees)
        .where(
          and(
            eq(employees.tenantId, tenantId),
            eq(employees.companyId, companyId),
            eq(employees.id, employeeId),
          ),
        )
        .limit(1),
    ]);

    const resolvedShiftTemplates = this.resolveShiftTemplates(
      shiftTemplates,
      generalSettingsRows[0]?.alertPreferences,
    );
    const resolvedSchedule = this.overlayMatchedShiftSchedule(
      tenantId,
      companyId,
      employeeId,
      schedules[0] ?? null,
      resolvedShiftTemplates,
    );
    const locationId = empLocationRows[0]?.locationId ?? null;
    const resolvedCalendar = await leaveHolidaysService
      .resolveForEmployee(tenantId, companyId, locationId, startDate)
      .catch(() => null);

    return {
      dailyRecords,
      odWorkdays,
      leaveRequests,
      regularizations,
      exceptions,
      schedule: resolvedSchedule,
      periods,
      punches,
      overtimeRequests,
      overtimePolicies,
      holidays: resolvedCalendar?.holidays ?? [],
    };
  }

  async getDailySourcesForEmployeesMonth(
    tenantId: string,
    companyId: string,
    employeeIds: string[],
    startDate: string,
    endDate: string,
  ) {
    const result = new Map<
      string,
      Awaited<ReturnType<AttendanceMonthlySummaryRepository['getDailySourcesForEmployeeMonth']>>
    >();
    if (employeeIds.length === 0) return result;

    const db = getDb();
    const [
      dailyRecords,
      odWorkdays,
      leaveRequests,
      regularizations,
      exceptions,
      schedules,
      periods,
      punches,
      overtimeRequests,
      overtimePolicies,
      shiftTemplates,
      generalSettingsRows,
      empLocationRows,
    ] = await Promise.all([
      db
        .select()
        .from(employeeAttendance)
        .where(
          and(
            eq(employeeAttendance.tenantId, tenantId),
            eq(employeeAttendance.companyId, companyId),
            inArray(employeeAttendance.employeeId, employeeIds),
            gte(employeeAttendance.date, startDate),
            lte(employeeAttendance.date, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceOnDutyWorkdays)
        .where(
          and(
            eq(attendanceOnDutyWorkdays.tenantId, tenantId),
            eq(attendanceOnDutyWorkdays.companyId, companyId),
            inArray(attendanceOnDutyWorkdays.employeeId, employeeIds),
            gte(attendanceOnDutyWorkdays.workday, startDate),
            lte(attendanceOnDutyWorkdays.workday, endDate),
          ),
        ),
      db
        .select({
          request: employeeLeaveRequests,
          leaveTypeCode: leaveTypes.code,
          payrollImpact: leaveTypes.payrollImpact,
        })
        .from(employeeLeaveRequests)
        .innerJoin(leaveTypes, eq(leaveTypes.id, employeeLeaveRequests.leaveTypeId))
        .where(
          and(
            eq(employeeLeaveRequests.tenantId, tenantId),
            eq(employeeLeaveRequests.companyId, companyId),
            inArray(employeeLeaveRequests.employeeId, employeeIds),
            inArray(employeeLeaveRequests.status, ['approved', 'cancellation_pending']),
            lte(employeeLeaveRequests.startDate, endDate),
            gte(employeeLeaveRequests.endDate, startDate),
          ),
        )
        .then((rows) =>
          rows.map((r) => ({
            ...r.request,
            leaveTypeCode: r.leaveTypeCode,
            payrollImpact: r.payrollImpact,
          })),
        ),
      db
        .select()
        .from(attendanceRegularizations)
        .where(
          and(
            eq(attendanceRegularizations.tenantId, tenantId),
            eq(attendanceRegularizations.companyId, companyId),
            inArray(attendanceRegularizations.employeeId, employeeIds),
            gte(attendanceRegularizations.workday, startDate),
            lte(attendanceRegularizations.workday, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceExceptions)
        .where(
          and(
            eq(attendanceExceptions.tenantId, tenantId),
            eq(attendanceExceptions.companyId, companyId),
            inArray(attendanceExceptions.employeeId, employeeIds),
            gte(attendanceExceptions.workday, startDate),
            lte(attendanceExceptions.workday, endDate),
          ),
        ),
      db
        .select()
        .from(employeeWorkSchedules)
        .where(inArray(employeeWorkSchedules.employeeId, employeeIds)),
      db
        .select()
        .from(attendancePeriods)
        .where(
          and(
            eq(attendancePeriods.tenantId, tenantId),
            eq(attendancePeriods.companyId, companyId),
            lte(attendancePeriods.startDate, endDate),
            gte(attendancePeriods.endDate, startDate),
          ),
        ),
      db
        .select()
        .from(attendancePunches)
        .where(
          and(
            eq(attendancePunches.tenantId, tenantId),
            eq(attendancePunches.companyId, companyId),
            inArray(attendancePunches.employeeId, employeeIds),
            or(
              and(
                gte(attendancePunches.workday, startDate),
                lte(attendancePunches.workday, endDate),
              ),
              and(
                sql`${attendancePunches.workday} IS NULL`,
                gte(attendancePunches.punchTime, new Date(`${startDate}T00:00:00.000Z`)),
                lte(attendancePunches.punchTime, new Date(`${endDate}T23:59:59.999Z`)),
              ),
            )!,
          ),
        ),
      db
        .select()
        .from(attendanceOvertimeRequests)
        .where(
          and(
            eq(attendanceOvertimeRequests.tenantId, tenantId),
            eq(attendanceOvertimeRequests.companyId, companyId),
            inArray(attendanceOvertimeRequests.employeeId, employeeIds),
            eq(attendanceOvertimeRequests.status, 'approved'),
            gte(attendanceOvertimeRequests.workDate, startDate),
            lte(attendanceOvertimeRequests.workDate, endDate),
          ),
        ),
      db
        .select()
        .from(attendanceOvertimePolicies)
        .where(
          and(
            eq(attendanceOvertimePolicies.tenantId, tenantId),
            eq(attendanceOvertimePolicies.companyId, companyId),
            eq(attendanceOvertimePolicies.status, 'published'),
            eq(attendanceOvertimePolicies.isEnabled, true),
          ),
        )
        .orderBy(
          desc(attendanceOvertimePolicies.overridesPriority),
          desc(attendanceOvertimePolicies.version),
        ),
      db
        .select()
        .from(hrmsShifts)
        .where(and(eq(hrmsShifts.tenantId, tenantId), eq(hrmsShifts.companyId, companyId)))
        .orderBy(asc(hrmsShifts.createdAt), asc(hrmsShifts.id)),
      db
        .select({ alertPreferences: attendanceGeneralSettings.alertPreferences })
        .from(attendanceGeneralSettings)
        .where(
          and(
            eq(attendanceGeneralSettings.tenantId, tenantId),
            eq(attendanceGeneralSettings.companyId, companyId),
          ),
        )
        .limit(1),
      db
        .select({ id: employees.id, locationId: employees.locationId })
        .from(employees)
        .where(
          and(
            eq(employees.tenantId, tenantId),
            eq(employees.companyId, companyId),
            inArray(employees.id, employeeIds),
          ),
        ),
    ]);

    const resolvedShiftTemplates = this.resolveShiftTemplates(
      shiftTemplates,
      generalSettingsRows[0]?.alertPreferences,
    );
    const locByEmp = new Map(empLocationRows.map((e) => [e.id, e.locationId ?? null]));
    const uniqueLocations = Array.from(new Set<string | null>([null, ...locByEmp.values()]));
    const holidaysByLocation = new Map<
      string | null,
      Awaited<ReturnType<typeof leaveHolidaysService.resolveForEmployee>> extends infer R
        ? R extends { holidays: infer H }
          ? H
          : never
        : never
    >();
    await Promise.all(
      uniqueLocations.map(async (locId) => {
        const resolved = await leaveHolidaysService
          .resolveForEmployee(tenantId, companyId, locId, startDate)
          .catch(() => null);
        holidaysByLocation.set(locId, resolved?.holidays ?? []);
      }),
    );

    const groupByEmployee = <T extends { employeeId: string | null }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const r of rows) {
        if (!r.employeeId) continue;
        const arr = map.get(r.employeeId);
        if (arr) arr.push(r);
        else map.set(r.employeeId, [r]);
      }
      return map;
    };

    const dailyByEmp = groupByEmployee(dailyRecords);
    const odByEmp = groupByEmployee(odWorkdays);
    const leaveByEmp = groupByEmployee(leaveRequests);
    const regByEmp = groupByEmployee(regularizations);
    const excByEmp = groupByEmployee(exceptions);
    const punchByEmp = groupByEmployee(punches);
    const otByEmp = groupByEmployee(overtimeRequests);
    const scheduleByEmp = new Map<string, (typeof schedules)[number]>();
    for (const s of schedules) {
      if (!scheduleByEmp.has(s.employeeId)) scheduleByEmp.set(s.employeeId, s);
    }

    for (const empId of employeeIds) {
      result.set(empId, {
        dailyRecords: dailyByEmp.get(empId) ?? [],
        odWorkdays: odByEmp.get(empId) ?? [],
        leaveRequests: leaveByEmp.get(empId) ?? [],
        regularizations: regByEmp.get(empId) ?? [],
        exceptions: excByEmp.get(empId) ?? [],
        schedule: this.overlayMatchedShiftSchedule(
          tenantId,
          companyId,
          empId,
          scheduleByEmp.get(empId) ?? null,
          resolvedShiftTemplates,
        ),
        periods,
        punches: punchByEmp.get(empId) ?? [],
        overtimeRequests: otByEmp.get(empId) ?? [],
        overtimePolicies,
        holidays: holidaysByLocation.get(locByEmp.get(empId) ?? null) ?? [],
      });
    }
    return result;
  }

  private resolveShiftTemplates(
    dbShifts: Array<typeof hrmsShifts.$inferSelect>,
    alertPreferences: unknown,
  ): ShiftScheduleOverlayCandidate[] {
    if (dbShifts.length > 0) {
      return dbShifts;
    }
    const prefs = (alertPreferences ?? {}) as Record<string, unknown>;
    const rawRoster = prefs.shiftRosterConfig as
      { shifts?: Array<Partial<ShiftScheduleOverlayCandidate>> } | undefined;
    const configShifts = Array.isArray(rawRoster?.shifts) ? rawRoster.shifts : [];
    return configShifts
      .filter(
        (s): s is Partial<ShiftScheduleOverlayCandidate> & { workingDays: string[] } =>
          Array.isArray(s.workingDays) && s.workingDays.length > 0,
      )
      .map((s, idx) => ({
        id: s.id ?? `shift-${idx}`,
        name: s.name ?? 'General Shift',
        code: s.code ?? 'GEN',
        workingDays: s.workingDays,
        startTime: s.startTime ?? '09:00',
        endTime: s.endTime ?? '18:00',
        breakMinutes: s.breakMinutes ?? 60,
        lunchMinutes: s.lunchMinutes ?? 30,
        isActive: s.isActive ?? true,
      }));
  }

  private overlayMatchedShiftSchedule(
    tenantId: string,
    companyId: string,
    employeeId: string,
    rawSchedule: typeof employeeWorkSchedules.$inferSelect | null,
    shiftTemplates: ShiftScheduleOverlayCandidate[],
  ): typeof employeeWorkSchedules.$inferSelect | null {
    const activeShifts = shiftTemplates.filter((s) => s.isActive !== false);
    const matchedShift =
      matchShiftTemplateForSchedule(shiftTemplates, rawSchedule?.workSchedule) ??
      (!rawSchedule ? (activeShifts[0] ?? shiftTemplates[0]) : undefined);
    if (!matchedShift) return rawSchedule;
    if (rawSchedule) {
      return {
        ...rawSchedule,
        workingDays: matchedShift.workingDays,
        startTime: matchedShift.startTime,
        endTime: matchedShift.endTime,
        breakMinutes: matchedShift.breakMinutes,
      };
    }
    return {
      tenantId,
      companyId,
      employeeId,
      workingCalendar: matchedShift.name,
      workSchedule: matchedShift.name,
      shiftId: matchedShift.id,
      workingDays: matchedShift.workingDays,
      startTime: matchedShift.startTime,
      endTime: matchedShift.endTime,
      breakMinutes: matchedShift.breakMinutes,
      lunchMinutes: matchedShift.lunchMinutes,
      timeZone: null,
      updatedAt: new Date(),
    };
  }

  async markNonLockedSummariesStale(tenantId: string, companyId: string): Promise<void> {
    const db = getDb();
    await db
      .update(attendanceMonthlySummaries)
      .set({ calculationState: 'stale', updatedAt: new Date() })
      .where(
        and(
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
          eq(attendanceMonthlySummaries.isLocked, false),
        ),
      );
  }

  async sendNotification(
    tenantId: string,
    companyId: string,
    employeeId: string,
    title: string,
    message: string,
    type: 'info' | 'success' | 'warning' | 'action_required',
  ): Promise<void> {
    const db = getDb();
    try {
      await db.insert(employeeNotifications).values({
        id: `notif_ms_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        tenantId,
        companyId,
        employeeId,
        title,
        message,
        type,
        isRead: false,
        createdAt: new Date(),
      });
    } catch {
      // Non-blocking notification delivery
    }
  }

  private async loadMonthEnrichmentMaps(
    tenantId: string,
    companyId: string,
    month: string,
  ): Promise<{
    shiftsById: Map<string, { id: string; name: string }>;
    shiftByName: Map<string, { id: string; name: string }>;
    empShiftMap: Map<string, string>;
    deptShiftMap: Map<string, string>;
    locShiftMap: Map<string, string>;
    missedPunchCountByEmployee: Map<string, number>;
    reviewerNamesById: Map<string, string>;
  }> {
    const db = getDb();
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-31`;
    const monthPrefix = `${month}-%`;

    const [shiftRows, assignmentRows, missedAttRows, missedExcRows, reviewerRows] =
      await Promise.all([
        db
          .select({ id: hrmsShifts.id, name: hrmsShifts.name })
          .from(hrmsShifts)
          .where(and(eq(hrmsShifts.tenantId, tenantId), eq(hrmsShifts.companyId, companyId)))
          .orderBy(asc(hrmsShifts.createdAt), asc(hrmsShifts.id)),
        db
          .select({
            shiftId: hrmsShiftAssignments.shiftId,
            scope: hrmsShiftAssignments.assignmentScope,
            employeeId: hrmsShiftAssignments.employeeId,
            departmentId: hrmsShiftAssignments.departmentId,
            locationId: hrmsShiftAssignments.locationId,
          })
          .from(hrmsShiftAssignments)
          .where(
            and(
              eq(hrmsShiftAssignments.tenantId, tenantId),
              eq(hrmsShiftAssignments.companyId, companyId),
              eq(hrmsShiftAssignments.isActive, true),
              lte(hrmsShiftAssignments.effectiveStartDate, monthEnd),
              or(
                sql`${hrmsShiftAssignments.effectiveEndDate} IS NULL`,
                gte(hrmsShiftAssignments.effectiveEndDate, monthStart),
              )!,
            ),
          ),
        db
          .select({
            employeeId: employeeAttendance.employeeId,
            date: employeeAttendance.date,
          })
          .from(employeeAttendance)
          .where(
            and(
              eq(employeeAttendance.tenantId, tenantId),
              eq(employeeAttendance.companyId, companyId),
              like(employeeAttendance.date, monthPrefix),
              eq(employeeAttendance.isMissingPunch, true),
            ),
          ),
        db
          .select({
            employeeId: attendanceExceptions.employeeId,
            workday: attendanceExceptions.workday,
          })
          .from(attendanceExceptions)
          .where(
            and(
              eq(attendanceExceptions.tenantId, tenantId),
              eq(attendanceExceptions.companyId, companyId),
              like(attendanceExceptions.workday, monthPrefix),
              eq(attendanceExceptions.status, 'open'),
              inArray(attendanceExceptions.exceptionType, ['missing_in', 'missing_out']),
            ),
          ),
        db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
          })
          .from(users)
          .innerJoin(
            attendanceMonthlySummaries,
            eq(attendanceMonthlySummaries.reviewedByUserId, users.id),
          )
          .where(
            and(
              eq(attendanceMonthlySummaries.tenantId, tenantId),
              eq(attendanceMonthlySummaries.companyId, companyId),
              eq(attendanceMonthlySummaries.month, month),
            ),
          ),
      ]);

    const shiftsById = new Map<string, { id: string; name: string }>();
    const shiftByName = new Map<string, { id: string; name: string }>();
    for (const s of shiftRows) {
      shiftsById.set(s.id, s);
      shiftByName.set(s.name.toLowerCase(), s);
    }

    const empShiftMap = new Map<string, string>();
    const deptShiftMap = new Map<string, string>();
    const locShiftMap = new Map<string, string>();
    for (const a of assignmentRows) {
      if (a.scope === 'employee' && a.employeeId && !empShiftMap.has(a.employeeId)) {
        empShiftMap.set(a.employeeId, a.shiftId);
      } else if (a.scope === 'department' && a.departmentId && !deptShiftMap.has(a.departmentId)) {
        deptShiftMap.set(a.departmentId, a.shiftId);
      } else if (a.scope === 'location' && a.locationId && !locShiftMap.has(a.locationId)) {
        locShiftMap.set(a.locationId, a.shiftId);
      }
    }

    const missedDatesByEmp = new Map<string, Set<string>>();
    for (const r of missedAttRows) {
      const set = missedDatesByEmp.get(r.employeeId) ?? new Set<string>();
      set.add(r.date);
      missedDatesByEmp.set(r.employeeId, set);
    }
    for (const e of missedExcRows) {
      if (!e.employeeId) continue;
      const set = missedDatesByEmp.get(e.employeeId) ?? new Set<string>();
      if (e.workday) set.add(e.workday);
      missedDatesByEmp.set(e.employeeId, set);
    }

    const missedPunchCountByEmployee = new Map<string, number>();
    for (const [empId, dates] of missedDatesByEmp.entries()) {
      missedPunchCountByEmployee.set(empId, dates.size);
    }

    const reviewerNamesById = new Map<string, string>();
    for (const u of reviewerRows) {
      const fullName = `${u.firstName} ${u.lastName ?? ''}`.trim();
      if (fullName) reviewerNamesById.set(u.id, fullName);
    }

    return {
      shiftsById,
      shiftByName,
      empShiftMap,
      deptShiftMap,
      locShiftMap,
      missedPunchCountByEmployee,
      reviewerNamesById,
    };
  }

  private mapToRow(
    summary: AttendanceMonthlySummary,
    employee: typeof employees.$inferSelect,
    department: typeof departments.$inferSelect | null,
    assignedUser: typeof users.$inferSelect | null,
    location?: typeof locations.$inferSelect | null,
    schedule?: EmployeeWorkSchedule | null,
    enrichment?: Awaited<ReturnType<AttendanceMonthlySummaryRepository['loadMonthEnrichmentMaps']>>,
  ): MonthlySummaryRow {
    const presentDays = Number(summary.presentDays);
    const absentDays = Number(summary.absentDays);
    const leaveDays = Number(summary.leaveDays);
    const scheduledDays = Number(summary.scheduledDays);
    const resolvedDays = presentDays + absentDays + leaveDays;
    const pendingDays = Math.max(0, Math.round((scheduledDays - resolvedDays) * 10) / 10);
    const attendancePercentage =
      resolvedDays > 0 ? Math.min(100, Math.round((presentDays / resolvedDays) * 100)) : 100;

    const resolvedShiftId =
      enrichment?.empShiftMap.get(employee.id) ??
      (employee.departmentId ? enrichment?.deptShiftMap.get(employee.departmentId) : undefined) ??
      (employee.locationId ? enrichment?.locShiftMap.get(employee.locationId) : undefined) ??
      null;
    const assignedShift = resolvedShiftId ? enrichment?.shiftsById.get(resolvedShiftId) : undefined;
    const legacyScheduleRef = schedule?.workSchedule ?? null;
    const cleanedScheduleName = legacyScheduleRef
      ? legacyScheduleRef
          .replace(/\s*\(\s*\d{1,2}:\d{2}.*?\)/g, '')
          .replace(/\s+\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}.*$/g, '')
          .trim()
      : null;
    const matchedByName =
      !assignedShift && cleanedScheduleName
        ? enrichment?.shiftByName.get(cleanedScheduleName.toLowerCase())
        : undefined;

    const shiftId = assignedShift?.id ?? matchedByName?.id ?? null;
    const shiftName =
      assignedShift?.name ?? matchedByName?.name ?? cleanedScheduleName ?? 'General';
    const missedPunchCount = enrichment?.missedPunchCountByEmployee.get(employee.id) ?? 0;

    return {
      id: summary.id,
      tenantId: summary.tenantId,
      companyId: summary.companyId,
      employeeId: summary.employeeId,
      employeeName: `${employee.firstName} ${employee.lastName ?? ''}`.trim(),
      employeeCode: employee.employeeNumber,
      departmentName: department?.name ?? 'Unassigned',
      departmentId: employee.departmentId ?? undefined,
      locationId: employee.locationId ?? null,
      locationName: location?.name ?? null,
      shiftId,
      shiftName,
      shiftScheduleRef: legacyScheduleRef,
      employmentType: employee.employmentType ?? 'full_time',
      pendingDays,
      attendancePercentage,
      missedPunchCount,
      hasMissedPunch: missedPunchCount > 0,
      month: summary.month,
      timezone: summary.timezone,
      scheduledDays: summary.scheduledDays,
      scheduledMinutes: summary.scheduledMinutes,
      presentDays,
      absentDays,
      leaveDays,
      onDutyDays: Number(summary.onDutyDays),
      weeklyOffDays: summary.weeklyOffDays,
      holidayDays: summary.holidayDays,
      actualWorkedMinutes: summary.actualWorkedMinutes,
      policyCreditedMinutes: summary.policyCreditedMinutes,
      actualWorkedHours: Math.round((summary.actualWorkedMinutes / 60) * 10) / 10,
      policyCreditedHours: Math.round((summary.policyCreditedMinutes / 60) * 10) / 10,
      lateOccurrences: summary.lateOccurrences,
      lateMinutes: summary.lateMinutes,
      earlyExitOccurrences: summary.earlyExitOccurrences,
      earlyExitMinutes: summary.earlyExitMinutes,
      unresolvedExceptions: summary.unresolvedExceptions,
      pendingCorrections: summary.pendingCorrections,
      processingIssues: summary.processingIssues,
      calculationState: summary.calculationState,
      reviewState: summary.reviewState,
      payrollReadiness: summary.payrollReadiness,
      isLocked: summary.isLocked,
      periodLockId: summary.periodLockId,
      version: summary.version,
      sourceFingerprint: summary.sourceFingerprint,
      assignedReviewerId: summary.assignedReviewerId,
      assignedReviewerName: assignedUser
        ? `${assignedUser.firstName} ${assignedUser.lastName ?? ''}`.trim()
        : null,
      assignedAt: summary.assignedAt ? summary.assignedAt.toISOString() : null,
      reviewedByUserId: summary.reviewedByUserId,
      reviewedByUserName: summary.reviewedByUserId
        ? (enrichment?.reviewerNamesById.get(summary.reviewedByUserId) ?? summary.reviewedByUserId)
        : null,
      reviewedAt: summary.reviewedAt ? summary.reviewedAt.toISOString() : null,
      reviewedVersion: summary.reviewedVersion,
      reviewNotes: summary.reviewNotes,
      correctionRequestNotes: summary.correctionRequestNotes,
      reopenReason: summary.reopenReason,
      lastCalculatedAt: summary.lastCalculatedAt.toISOString(),
      createdAt: summary.createdAt.toISOString(),
      updatedAt: summary.updatedAt.toISOString(),
    };
  }
}

export const attendanceMonthlySummaryRepository = new AttendanceMonthlySummaryRepository();
