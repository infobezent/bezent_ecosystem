import {
  attendanceMonthlySummaryRepository,
  type AttendanceMonthlySummaryRepository,
} from '../repository/attendanceMonthlySummary.repository.js';
import {
  attendanceMonthlySummaryEngineService,
  type AttendanceMonthlySummaryEngineService,
} from './attendanceMonthlySummaryEngine.service.js';
import {
  attendanceMonthlyReadinessService,
  type AttendanceMonthlyReadinessService,
} from './attendanceMonthlyReadiness.service.js';
import {
  generateMonthlyAuditHistoryPdf,
  generateMonthlySummaryPdf,
} from './monthlySummaryPdfGenerator.js';
import type {
  MonthlySummaryFilter,
  MonthlySummaryRow,
  MonthlySummaryQueryResult,
  MonthlySummaryDailyRecord,
  MonthlySummaryReadinessReport,
  MonthlySummaryReviewHistoryItem,
  MonthlySummaryBulkActionInput,
  MonthlySummaryBulkActionResult,
  MonthlySummaryBulkPreviewResult,
  MonthlySummaryExportInput,
} from '../types/attendanceMonthlySummary.types.js';
import { BadRequestError, NotFoundError } from '../../../../app/errors/AppError.js';
import type { AttendanceMonthlySummary } from '../../../../db/schema.js';
import { attendanceHolidayService } from './attendanceHoliday.service.js';

export class AttendanceMonthlySummaryService {
  constructor(
    private readonly repo: AttendanceMonthlySummaryRepository = attendanceMonthlySummaryRepository,
    private readonly engine: AttendanceMonthlySummaryEngineService = attendanceMonthlySummaryEngineService,
    private readonly readiness: AttendanceMonthlyReadinessService = attendanceMonthlyReadinessService,
  ) {}

  /**
   * Retrieves workspace data including summaries, counters, and pagination
   */
  async getWorkspace(
    tenantId: string,
    companyId: string,
    filter: MonthlySummaryFilter,
  ): Promise<MonthlySummaryQueryResult> {
    const month = filter.month || new Date().toISOString().slice(0, 7);
    const normalizedFilter: MonthlySummaryFilter = {
      ...filter,
      month,
      page: filter.page ?? 1,
      pageSize: filter.pageSize ?? 20,
    };

    // Ensure initial calculation for active employees if no summaries exist yet
    await this.ensureMonthlySummariesCalculated(tenantId, companyId, month);

    const [{ items, totalCount }, counters] = await Promise.all([
      this.repo.listSummaries(tenantId, companyId, normalizedFilter),
      this.repo.getCounters(tenantId, companyId, month),
    ]);

    const pageSize = normalizedFilter.pageSize!;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;

    let daysBySummaryId: Record<string, MonthlySummaryDailyRecord[]> | undefined;
    if (filter.includeDays && items.length > 0) {
      const parts = month.split('-');
      const year = Number.parseInt(parts[0] || '2026', 10);
      const monthNum = Number.parseInt(parts[1] || '1', 10);
      const daysInMonth = new Date(year, monthNum, 0).getDate();
      const startDate = `${month}-01`;
      const endDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;
      const employeeIds = [...new Set(items.map((r) => r.employeeId))];

      const [sourcesByEmp, activeEmployees] = await Promise.all([
        this.repo.getDailySourcesForEmployeesMonth(
          tenantId,
          companyId,
          employeeIds,
          startDate,
          endDate,
        ),
        this.repo.getActiveEmployeesForMonth(tenantId, companyId, month),
      ]);
      const joiningByEmp = new Map(
        activeEmployees.map((e) => [e.id, e.joiningDate ?? '1970-01-01']),
      );
      const resolveHolidayDates = attendanceHolidayService.holidayDatesResolver(
        tenantId,
        companyId,
        startDate,
        endDate,
      );

      const entries = await Promise.all(
        items.map(async (row) => {
          try {
            const calc = await this.engine.calculateEmployeeMonth(
              tenantId,
              companyId,
              row.employeeId,
              month,
              {
                timezone: row.timezone,
                prefetchedSources: sourcesByEmp.get(row.employeeId),
                prefetchedJoiningDate: joiningByEmp.get(row.employeeId) ?? '1970-01-01',
                resolveHolidayDates,
              },
            );
            // Strip null/undefined optional fields to keep grid payload compact
            const compactRecords = calc.dailyRecords.map((rec) => {
              const out: Record<string, unknown> = {
                date: rec.date,
                scheduledMinutes: rec.scheduledMinutes,
                classification: rec.classification,
                actualWorkedMinutes: rec.actualWorkedMinutes,
                policyCreditedMinutes: rec.policyCreditedMinutes,
                onDutyMinutes: rec.onDutyMinutes,
                isLate: rec.isLate,
                lateMinutes: rec.lateMinutes,
                isEarlyExit: rec.isEarlyExit,
                earlyExitMinutes: rec.earlyExitMinutes,
                hasException: rec.hasException,
                hasPendingRegularization: rec.hasPendingRegularization,
                isLocked: rec.isLocked,
                isFuture: rec.isFuture,
              };
              if (rec.isOvertime) out.isOvertime = true;
              if (rec.overtimeMinutes) out.overtimeMinutes = rec.overtimeMinutes;
              if (rec.workLocation) out.workLocation = rec.workLocation;
              if (rec.isWfh) out.isWfh = true;
              if (rec.isMissingPunch) out.isMissingPunch = true;
              if (rec.exceptionTypes && rec.exceptionTypes.length > 0) {
                out.exceptionTypes = rec.exceptionTypes;
              }
              return out as unknown as MonthlySummaryDailyRecord;
            });
            return [row.id, compactRecords] as const;
          } catch {
            return [row.id, [] as MonthlySummaryDailyRecord[]] as const;
          }
        }),
      );
      daysBySummaryId = Object.fromEntries(entries);
    }

    return {
      items,
      counters,
      totalCount,
      page: normalizedFilter.page!,
      pageSize,
      totalPages,
      ...(daysBySummaryId ? { daysBySummaryId } : {}),
    };
  }

  private readonly ensuredMonthCache = new Map<string, number>();

  /**
   * Generates initial monthly summaries for active employees if not already generated
   */
  async ensureMonthlySummariesCalculated(
    tenantId: string,
    companyId: string,
    month: string,
  ): Promise<void> {
    const cacheKey = `${tenantId}:${companyId}:${month}`;
    const lastChecked = this.ensuredMonthCache.get(cacheKey);
    if (lastChecked && Date.now() - lastChecked < 30_000) {
      return;
    }

    try {
      const [activeEmployees, existingStates] = await Promise.all([
        this.repo.getActiveEmployeesForMonth(tenantId, companyId, month),
        this.repo.listSummaryStatesForMonth(tenantId, companyId, month),
      ]);
      const stateByEmp = new Map(existingStates.map((s) => [s.employeeId, s]));

      const staleEmployees = activeEmployees.filter((emp) => {
        const existing = stateByEmp.get(emp.id);
        return (
          !existing ||
          (!existing.isLocked &&
            (existing.calculationState === 'stale' ||
              (existing.scheduledDays === 0 &&
                Number(existing.presentDays) === 0 &&
                existing.weeklyOffDays >= 28)))
        );
      });

      if (staleEmployees.length > 0) {
        const parts = month.split('-');
        const year = Number.parseInt(parts[0] || '2026', 10);
        const monthNum = Number.parseInt(parts[1] || '1', 10);
        const daysInMonth = new Date(year, monthNum, 0).getDate();
        const monthStart = `${month}-01`;
        const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`;
        const sourcesByEmp = await this.repo.getDailySourcesForEmployeesMonth(
          tenantId,
          companyId,
          staleEmployees.map((e) => e.id),
          monthStart,
          monthEnd,
        );
        const resolveHolidayDates = attendanceHolidayService.holidayDatesResolver(
          tenantId,
          companyId,
          monthStart,
          monthEnd,
        );
        for (const emp of staleEmployees) {
          const calcResult = await this.engine.calculateEmployeeMonth(
            tenantId,
            companyId,
            emp.id,
            month,
            {
              prefetchedSources: sourcesByEmp.get(emp.id),
              prefetchedJoiningDate: emp.joiningDate ?? '1970-01-01',
              resolveHolidayDates,
            },
          );
          await this.repo.upsertSummary(calcResult.summaryData);
          await this.readiness.evaluateAndPersist(
            calcResult.summaryData as AttendanceMonthlySummary,
            calcResult.dailyRecords,
          );
        }
      }
      this.ensuredMonthCache.set(cacheKey, Date.now());
    } catch {
      // Non-blocking in case of isolated database failures
    }
  }

  /**
   * Employee Monthly Drilldown Tab 1: Overview
   */
  async getSummaryById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) {
      throw new NotFoundError('Monthly summary not found');
    }
    return summary;
  }

  /**
   * Employee Monthly Drilldown Tab 2: Daily Breakdown
   */
  async getDailyBreakdown(
    tenantId: string,
    companyId: string,
    id: string,
    requestedMonth?: string,
  ): Promise<MonthlySummaryDailyRecord[]> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) {
      throw new NotFoundError('Monthly summary not found');
    }

    const targetMonth =
      requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : summary.month;

    const calcResult = await this.engine.calculateEmployeeMonth(
      tenantId,
      companyId,
      summary.employeeId,
      targetMonth,
      { timezone: summary.timezone },
    );

    return calcResult.dailyRecords;
  }

  /**
   * Batch Daily Breakdown for Monthly Summary Grid View (avoids N+1 browser requests).
   */
  async getDailyBreakdownBatch(
    tenantId: string,
    companyId: string,
    summaryIds: string[],
    requestedMonth?: string,
  ): Promise<Record<string, MonthlySummaryDailyRecord[]>> {
    const uniqueIds = Array.from(new Set(summaryIds.filter(Boolean))).slice(0, 100);
    const entries = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const days = await this.getDailyBreakdown(tenantId, companyId, id, requestedMonth);
          return [id, days] as const;
        } catch {
          return [id, []] as const;
        }
      }),
    );
    return Object.fromEntries(entries);
  }

  /**
   * Employee Monthly Drilldown Tab 3: Issues & Readiness
   */
  async getReadinessReport(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<MonthlySummaryReadinessReport> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) {
      throw new NotFoundError('Monthly summary not found');
    }

    const calcResult = await this.engine.calculateEmployeeMonth(
      tenantId,
      companyId,
      summary.employeeId,
      summary.month,
      { timezone: summary.timezone },
    );

    return this.readiness.evaluateAndPersist(
      calcResult.summaryData as AttendanceMonthlySummary,
      calcResult.dailyRecords,
    );
  }

  /**
   * Employee Monthly Drilldown Tab 3: Unified Read-Only Audit History Timeline
   */
  async getReviewHistory(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<MonthlySummaryReviewHistoryItem[]> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) {
      throw new NotFoundError('Monthly summary not found');
    }

    const tz = summary.timezone || 'UTC';
    const [reviews, audits, dailySources] = await Promise.all([
      this.repo.getReviewHistory(id),
      this.repo.getAuditHistory ? this.repo.getAuditHistory(id) : Promise.resolve([]),
      this.repo.getDailySourcesForEmployeeMonth
        ? this.repo.getDailySourcesForEmployeeMonth(
            tenantId,
            companyId,
            summary.employeeId,
            `${summary.month}-01`,
            `${summary.month}-31`,
          )
        : Promise.resolve(null),
    ]);

    const toIsoUtc = (val?: Date | string | null): string => {
      if (!val) return new Date().toISOString();
      if (val instanceof Date) return val.toISOString();
      const parsed = new Date(val);
      return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
    };

    const events: MonthlySummaryReviewHistoryItem[] = [];
    const seenReviewTimestamps = new Set<string>();

    // 1. Audit entries (reviews, send-backs, recalculations, period lock/unlock, assignments)
    for (const a of audits as Array<(typeof audits)[number] & { actorName?: string }>) {
      const iso = toIsoUtc(a.createdAt);
      const oldState = (a.oldState ?? {}) as Record<string, unknown>;
      const newState = (a.newState ?? {}) as Record<string, unknown>;

      let category: MonthlySummaryReviewHistoryItem['category'] = 'system';
      let eventType = String(a.action);
      let title = `Monthly summary ${a.action.replace(/_/g, ' ')}`;
      let source: MonthlySummaryReviewHistoryItem['source'] = 'Web';
      let beforeValue: string | null = null;
      let afterValue: string | null = null;

      if (a.action === 'reviewed') {
        category = 'review';
        eventType = 'approved';
        title = 'Monthly attendance approved';
        beforeValue = oldState.reviewState
          ? String(oldState.reviewState).replace(/_/g, ' ')
          : 'Pending';
        afterValue = 'Approved';
        seenReviewTimestamps.add(`${a.action}:${iso.slice(0, 16)}`);
      } else if (a.action === 'review_started') {
        category = 'review';
        eventType = 'submitted';
        title = 'Submitted for review';
        beforeValue = oldState.reviewState
          ? String(oldState.reviewState).replace(/_/g, ' ')
          : 'Not reviewed';
        afterValue = 'In review';
        seenReviewTimestamps.add(`in_review:${iso.slice(0, 16)}`);
      } else if (a.action === 'assigned') {
        category = 'review';
        eventType = 'submitted';
        title = 'Reviewer assigned';
      } else if (a.action === 'correction_requested') {
        category = 'back';
        eventType = 'sent_back';
        title = 'Sent back for correction';
        beforeValue = oldState.reviewState
          ? String(oldState.reviewState).replace(/_/g, ' ')
          : 'In review';
        afterValue = 'Needs correction';
        seenReviewTimestamps.add(`needs_correction:${iso.slice(0, 16)}`);
      } else if (a.action === 'reopened') {
        category = 'back';
        eventType = 'sent_back';
        title = 'Review reopened';
        beforeValue = oldState.reviewState
          ? String(oldState.reviewState).replace(/_/g, ' ')
          : 'Reviewed';
        afterValue = 'Reopened';
      } else if (a.action === 'recalculated' || a.action === 'created') {
        category = 'system';
        eventType = 'recalculation';
        title =
          a.action === 'created' ? 'Monthly summary generated' : 'Monthly summary recalculated';
        source = 'System';
        if (oldState.version !== undefined && newState.version !== undefined) {
          beforeValue = `v${String(oldState.version)}`;
          afterValue = `v${String(newState.version)}`;
        }
      } else if (a.action === 'locked' || a.action === 'unlocked') {
        category = 'system';
        eventType = a.action === 'locked' ? 'period_freeze' : 'period_open';
        title = a.action === 'locked' ? 'Payroll period frozen' : 'Payroll period opened';
        source = 'System';
        beforeValue = a.action === 'locked' ? 'Open' : 'Frozen';
        afterValue = a.action === 'locked' ? 'Frozen' : 'Open';
      }

      events.push({
        id: `audit:${a.id}`,
        reviewerUserId: a.actorUserId ?? 'system',
        reviewerName: a.actorName || (a.actorUserId ? a.actorUserId : 'System'),
        actorName: a.actorName || (a.actorUserId ? a.actorUserId : 'System'),
        reviewStatus:
          (newState.reviewState as AttendanceMonthlySummary['reviewState']) || summary.reviewState,
        reviewedSummaryVersion: a.summaryVersion ?? summary.version,
        reviewNotes: a.notes,
        createdAt: iso,
        timezone: tz,
        category,
        eventType,
        title,
        source,
        beforeValue,
        afterValue,
        note: a.notes ?? null,
        readOnly: true,
      });
    }

    // 2. Fallback/Direct review records not already paired with an audit row
    for (const r of reviews) {
      const iso = toIsoUtc(r.createdAt);
      const dedupeKey = `${r.reviewStatus}:${iso.slice(0, 16)}`;
      if (seenReviewTimestamps.has(dedupeKey)) continue;

      const isBack = r.reviewStatus === 'needs_correction' || r.reviewStatus === 'reopened';
      events.push({
        id: `rev:${r.id}`,
        reviewerUserId: r.reviewerUserId,
        reviewerName: r.reviewerName ?? r.reviewerUserId,
        actorName: r.reviewerName ?? r.reviewerUserId,
        reviewStatus: r.reviewStatus,
        reviewedSummaryVersion: r.reviewedSummaryVersion,
        reviewNotes: r.reviewNotes,
        reopenReason: r.reopenReason,
        createdAt: iso,
        timezone: tz,
        category: isBack ? 'back' : 'review',
        eventType: r.reviewStatus === 'reviewed' ? 'approved' : isBack ? 'sent_back' : 'submitted',
        title:
          r.reviewStatus === 'reviewed'
            ? 'Monthly attendance approved'
            : r.reviewStatus === 'needs_correction'
              ? 'Sent back for correction'
              : r.reviewStatus === 'reopened'
                ? 'Review reopened'
                : 'Review initiated',
        source: 'Web',
        afterValue: r.reviewStatus.replace(/_/g, ' '),
        note: r.reviewNotes || r.reopenReason || null,
        readOnly: true,
      });
    }

    // 3. Daily source events (adjustments, regularizations, leaves, punch imports, period events)
    if (dailySources) {
      for (const att of dailySources.dailyRecords) {
        const meta = (att.calculationMetadata ?? {}) as Record<string, unknown>;
        if (att.isRegularized || meta.correctedByUserId) {
          const reason =
            typeof meta.correctionReason === 'string' ? meta.correctionReason : att.notes;
          events.push({
            id: `adj:${att.id}`,
            reviewerUserId:
              typeof meta.correctedByUserId === 'string' ? meta.correctedByUserId : 'admin',
            reviewerName:
              typeof meta.correctedByUserId === 'string' ? meta.correctedByUserId : 'HR Admin',
            actorName: 'HR Admin',
            reviewStatus: summary.reviewState,
            reviewedSummaryVersion: summary.version,
            createdAt: toIsoUtc(att.updatedAt),
            timezone: tz,
            category: 'adjust',
            eventType: 'adjustment',
            title: `Attendance adjusted for ${att.date}`,
            source: 'Manual',
            beforeValue: 'Absent / Unverified',
            afterValue: att.status.replace(/_/g, ' '),
            note: reason ?? null,
            workday: att.date,
            readOnly: true,
          });
        }
      }

      for (const reg of dailySources.regularizations) {
        events.push({
          id: `reg:${reg.id}`,
          reviewerUserId: reg.employeeId,
          reviewerName: summary.employeeName,
          actorName: summary.employeeName,
          reviewStatus: summary.reviewState,
          reviewedSummaryVersion: summary.version,
          createdAt: toIsoUtc(reg.decidedAt ?? reg.appliedAt ?? reg.submittedAt ?? reg.createdAt),
          timezone: tz,
          category: 'adjust',
          eventType: 'regularization',
          title: `Regularization ${reg.approvalStatus} (${reg.workday})`,
          source: 'Web',
          beforeValue: 'Absent / Missed punch',
          afterValue: reg.proposedStatus
            ? reg.proposedStatus.replace(/_/g, ' ')
            : reg.approvalStatus,
          note: reg.reason,
          workday: reg.workday,
          readOnly: true,
        });
      }

      for (const lv of dailySources.leaveRequests) {
        events.push({
          id: `leave:${lv.id}`,
          reviewerUserId: lv.employeeId,
          reviewerName: summary.employeeName,
          actorName: summary.employeeName,
          reviewStatus: summary.reviewState,
          reviewedSummaryVersion: summary.version,
          createdAt: toIsoUtc(lv.createdAt),
          timezone: tz,
          category: 'leave',
          eventType: 'leave',
          title: `Approved leave (${lv.leaveTypeCode}: ${lv.startDate} to ${lv.endDate})`,
          source: 'Web',
          beforeValue: 'Working day',
          afterValue: `${lv.leaveTypeCode} Leave`,
          note: lv.reason ?? null,
          workday: lv.startDate,
          readOnly: true,
        });
      }

      const rawPunches = (
        dailySources as unknown as {
          punches?: Array<{
            id: string;
            source?: string | null;
            punchType?: string | null;
            punchTime?: Date | string | null;
            workday?: string | null;
            notes?: string | null;
          }>;
        }
      ).punches;
      if (Array.isArray(rawPunches)) {
        for (const p of rawPunches) {
          const rawSrc = (p.source ?? 'web').toLowerCase();
          if (rawSrc === 'manual') continue; // manual punches already captured cleanly under adjustment
          const mappedSource: MonthlySummaryReviewHistoryItem['source'] =
            rawSrc === 'biometric' || rawSrc === 'kiosk'
              ? 'Biometric'
              : rawSrc === 'import' || rawSrc === 'api'
                ? 'System'
                : 'Web';
          events.push({
            id: `punch:${p.id}`,
            reviewerUserId: 'system',
            reviewerName: mappedSource === 'System' ? 'Bulk Import' : summary.employeeName,
            actorName: mappedSource === 'System' ? 'Bulk Import' : summary.employeeName,
            reviewStatus: summary.reviewState,
            reviewedSummaryVersion: summary.version,
            createdAt: toIsoUtc(p.punchTime),
            timezone: tz,
            category: 'punch',
            eventType: rawSrc === 'import' ? 'punch_import' : 'punch',
            title:
              rawSrc === 'import'
                ? `Punch imported (${(p.punchType ?? 'in').toUpperCase()})`
                : `Punch ${(p.punchType ?? 'in').toUpperCase()} recorded`,
            source: mappedSource,
            note: p.notes ?? null,
            workday: p.workday ?? null,
            readOnly: true,
          });
        }
      }
    }

    return events.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Export History Audit Trail for a single employee monthly summary (CSV or PDF)
   */
  async exportHistory(
    tenantId: string,
    companyId: string,
    id: string,
    format: 'csv' | 'pdf',
  ): Promise<{ filename: string; mimeType: string; content: string | Buffer }> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) {
      throw new NotFoundError('Monthly summary not found');
    }
    const history = await this.getReviewHistory(tenantId, companyId, id);

    if (format === 'pdf') {
      const pdfBuffer = generateMonthlyAuditHistoryPdf({
        employeeName: summary.employeeName,
        employeeCode: summary.employeeCode,
        month: summary.month,
        entries: history.map((h) => ({
          createdAt: h.createdAt,
          title: h.title ?? `Status: ${h.reviewStatus}`,
          actorName: h.actorName ?? h.reviewerName ?? h.reviewerUserId,
          source: h.source ?? 'Web',
          changeText: h.beforeValue && h.afterValue ? `${h.beforeValue} -> ${h.afterValue}` : null,
          note: h.note ?? h.reviewNotes ?? h.reopenReason ?? null,
        })),
      });
      return {
        filename: `attendance_history_${summary.employeeCode}_${summary.month}.pdf`,
        mimeType: 'application/pdf',
        content: pdfBuffer,
      };
    }

    const escapeCsv = (val: unknown): string => {
      const s = String(val ?? '');
      const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${guarded.replace(/"/g, '""')}"`;
    };

    const headers = [
      'Timestamp (UTC)',
      'Timezone',
      'Type',
      'Title',
      'Actor',
      'Source',
      'Before',
      'After',
      'Note',
    ];
    const rows = history.map((h) =>
      [
        escapeCsv(h.createdAt),
        escapeCsv(h.timezone ?? summary.timezone),
        escapeCsv(h.eventType ?? h.category ?? 'review'),
        escapeCsv(h.title ?? h.reviewStatus),
        escapeCsv(h.actorName ?? h.reviewerName ?? h.reviewerUserId),
        escapeCsv(h.source ?? 'Web'),
        escapeCsv(h.beforeValue ?? ''),
        escapeCsv(h.afterValue ?? ''),
        escapeCsv(h.note ?? h.reviewNotes ?? h.reopenReason ?? ''),
      ].join(','),
    );

    return {
      filename: `attendance_history_${summary.employeeCode}_${summary.month}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      content: [headers.join(','), ...rows].join('\r\n'),
    };
  }

  /**
   * Assign or Reassign Reviewer
   */
  async assignReviewer(
    tenantId: string,
    companyId: string,
    id: string,
    reviewerId: string,
    actorUserId?: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    await this.repo.updateSummary(id, {
      assignedReviewerId: reviewerId,
      assignedAt: new Date(),
    });

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'assigned',
      actorUserId: actorUserId ?? null,
      oldState: { assignedReviewerId: summary.assignedReviewerId },
      newState: { assignedReviewerId: reviewerId },
      notes: `Reviewer assigned to ${reviewerId}`,
      summaryVersion: summary.version,
      createdAt: new Date(),
    });

    await this.repo.sendNotification(
      tenantId,
      companyId,
      summary.employeeId,
      'Reviewer Assigned',
      `Your attendance summary for ${summary.month} has been assigned for review.`,
      'info',
    );

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Start Monthly Review
   */
  async startReview(
    tenantId: string,
    companyId: string,
    id: string,
    actorUserId: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    await this.repo.updateSummary(id, {
      reviewState: 'in_review',
    });

    await this.repo.createReview({
      id: `att_mr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      reviewerUserId: actorUserId,
      reviewStatus: 'in_review',
      reviewedSummaryVersion: summary.version,
      reviewNotes: 'Review initiated',
      createdAt: new Date(),
    });

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'review_started',
      actorUserId,
      oldState: { reviewState: summary.reviewState },
      newState: { reviewState: 'in_review' },
      notes: 'Review initiated',
      summaryVersion: summary.version,
      createdAt: new Date(),
    });

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Request Correction during Review
   */
  async requestCorrection(
    tenantId: string,
    companyId: string,
    id: string,
    notes: string,
    actorUserId: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    if (!notes || notes.trim().length === 0) {
      throw new BadRequestError('Correction notes are mandatory');
    }

    await this.repo.updateSummary(id, {
      reviewState: 'needs_correction',
      correctionRequestNotes: notes,
    });

    await this.repo.createReview({
      id: `att_mr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      reviewerUserId: actorUserId,
      reviewStatus: 'needs_correction',
      reviewedSummaryVersion: summary.version,
      reviewNotes: notes,
      createdAt: new Date(),
    });

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'correction_requested',
      actorUserId,
      oldState: { reviewState: summary.reviewState },
      newState: { reviewState: 'needs_correction', notes },
      notes,
      summaryVersion: summary.version,
      createdAt: new Date(),
    });

    await this.repo.sendNotification(
      tenantId,
      companyId,
      summary.employeeId,
      'Correction Requested',
      `Correction requested for monthly attendance: ${notes}`,
      'action_required',
    );

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Mark Summary as Reviewed (Version-Aware Sign-off)
   */
  async markReviewed(
    tenantId: string,
    companyId: string,
    id: string,
    notes: string | undefined,
    actorUserId: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    // Self-review restriction: prevent employees from signing off their own monthly summary
    if (summary.employeeId === actorUserId) {
      throw new BadRequestError('Self-review is prohibited. A designated reviewer must sign off.');
    }

    // Version-bound sign-off
    const signOffVersion = summary.version;

    await this.repo.updateSummary(id, {
      reviewState: 'reviewed',
      reviewedByUserId: actorUserId,
      reviewedAt: new Date(),
      reviewedVersion: signOffVersion,
      reviewNotes: notes ?? null,
    });

    await this.repo.createReview({
      id: `att_mr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      reviewerUserId: actorUserId,
      reviewStatus: 'reviewed',
      reviewedSummaryVersion: signOffVersion,
      reviewNotes: notes ?? null,
      createdAt: new Date(),
    });

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'reviewed',
      actorUserId,
      oldState: { reviewState: summary.reviewState, version: summary.version },
      newState: { reviewState: 'reviewed', reviewedVersion: signOffVersion },
      notes: notes ?? 'Monthly review signed off',
      summaryVersion: signOffVersion,
      createdAt: new Date(),
    });

    // Re-evaluate readiness
    const dailyRecords = await this.getDailyBreakdown(tenantId, companyId, id);
    const updatedSummary = await this.repo.getSummaryById(tenantId, companyId, id);
    await this.readiness.evaluateAndPersist(
      {
        ...(updatedSummary || summary),
        reviewState: 'reviewed',
        reviewedVersion: signOffVersion,
      } as unknown as AttendanceMonthlySummary,
      dailyRecords,
    );

    await this.repo.sendNotification(
      tenantId,
      companyId,
      summary.employeeId,
      'Monthly Review Complete',
      `Your attendance summary for ${summary.month} has been reviewed and signed off.`,
      'success',
    );

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Reopen Review
   */
  async reopenReview(
    tenantId: string,
    companyId: string,
    id: string,
    reason: string,
    actorUserId: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    if (!reason || reason.trim().length === 0) {
      throw new BadRequestError('Reopen reason is mandatory');
    }

    await this.repo.updateSummary(id, {
      reviewState: 'reopened',
      reopenReason: reason,
    });

    await this.repo.createReview({
      id: `att_mr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      reviewerUserId: actorUserId,
      reviewStatus: 'reopened',
      reviewedSummaryVersion: summary.version,
      reopenReason: reason,
      createdAt: new Date(),
    });

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'reopened',
      actorUserId,
      oldState: { reviewState: summary.reviewState },
      newState: { reviewState: 'reopened', reopenReason: reason },
      notes: reason,
      summaryVersion: summary.version,
      createdAt: new Date(),
    });

    // Re-evaluate readiness
    const dailyRecords = await this.getDailyBreakdown(tenantId, companyId, id);
    await this.readiness.evaluateAndPersist(
      { ...summary, reviewState: 'reopened' } as unknown as AttendanceMonthlySummary,
      dailyRecords,
    );

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Force Recalculate Monthly Summary
   */
  async recalculateSummary(
    tenantId: string,
    companyId: string,
    id: string,
    actorUserId?: string,
  ): Promise<MonthlySummaryRow> {
    const summary = await this.repo.getSummaryById(tenantId, companyId, id);
    if (!summary) throw new NotFoundError('Monthly summary not found');

    const calcResult = await this.engine.calculateEmployeeMonth(
      tenantId,
      companyId,
      summary.employeeId,
      summary.month,
      { timezone: summary.timezone, actorUserId },
    );

    await this.repo.upsertSummary(calcResult.summaryData);

    await this.readiness.evaluateAndPersist(
      calcResult.summaryData as AttendanceMonthlySummary,
      calcResult.dailyRecords,
    );

    await this.repo.createAudit({
      id: `att_ma_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      tenantId,
      companyId,
      monthlySummaryId: id,
      action: 'recalculated',
      actorUserId: actorUserId ?? null,
      oldState: { version: summary.version, fingerprint: summary.sourceFingerprint },
      newState: {
        version: calcResult.summaryData.version,
        fingerprint: calcResult.summaryData.sourceFingerprint,
      },
      notes: calcResult.isStaleReview
        ? 'Recalculation detected source modifications; review marked reopened'
        : 'Monthly summary recalculated',
      summaryVersion: calcResult.summaryData.version ?? 1,
      createdAt: new Date(),
    });

    if (calcResult.isStaleReview) {
      await this.repo.sendNotification(
        tenantId,
        companyId,
        summary.employeeId,
        'Attendance Review Invalidated',
        `Attendance source changes occurred after your review for ${summary.month}. Re-verification required.`,
        'warning',
      );
    }

    return this.getSummaryById(tenantId, companyId, id);
  }

  /**
   * Preview bulk action eligibility
   */
  async bulkPreview(
    tenantId: string,
    companyId: string,
    action: string,
    summaryIds: string[],
  ): Promise<MonthlySummaryBulkPreviewResult> {
    let eligibleCount = 0;
    let notEligibleCount = 0;
    const items: MonthlySummaryBulkPreviewResult['items'] = [];

    for (const id of summaryIds) {
      const summary = await this.repo.getSummaryById(tenantId, companyId, id);
      if (!summary) continue;

      let isEligible = true;
      let reason: string | undefined;

      switch (action) {
        case 'mark_reviewed':
          if (summary.reviewState === 'reviewed' && summary.reviewedVersion === summary.version) {
            isEligible = false;
            reason = 'Already signed off for current version';
          }
          break;
        case 'start_review':
          if (summary.reviewState === 'in_review' || summary.reviewState === 'reviewed') {
            isEligible = false;
            reason = `Summary is already ${summary.reviewState.replace('_', ' ')}`;
          }
          break;
        case 'recalculate':
          isEligible = true;
          break;
        case 'assign':
          isEligible = true;
          break;
      }

      if (isEligible) {
        eligibleCount++;
      } else {
        notEligibleCount++;
      }

      items.push({
        id: summary.id,
        employeeName: summary.employeeName,
        employeeCode: summary.employeeCode,
        currentStatus: summary.reviewState,
        isEligible,
        reason,
      });
    }

    return {
      totalSelected: summaryIds.length,
      eligibleCount,
      notEligibleCount,
      items,
    };
  }

  /**
   * Execute controlled bulk operations
   */
  async bulkExecute(
    tenantId: string,
    companyId: string,
    input: MonthlySummaryBulkActionInput,
    actorUserId: string,
  ): Promise<MonthlySummaryBulkActionResult> {
    const succeeded: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    const failed: Array<{ id: string; error: string }> = [];

    for (const id of input.summaryIds) {
      try {
        const summary = await this.repo.getSummaryById(tenantId, companyId, id);
        if (!summary) {
          skipped.push({ id, reason: 'Record not found' });
          continue;
        }

        switch (input.action) {
          case 'mark_reviewed':
            if (summary.employeeId === actorUserId) {
              skipped.push({ id, reason: 'Self-review is prohibited' });
              continue;
            }
            if (summary.reviewState === 'reviewed' && summary.reviewedVersion === summary.version) {
              skipped.push({ id, reason: 'Already reviewed' });
              continue;
            }
            await this.markReviewed(tenantId, companyId, id, input.reviewNotes, actorUserId);
            succeeded.push(id);
            break;

          case 'start_review':
            if (summary.reviewState === 'in_review') {
              skipped.push({ id, reason: 'Already in review' });
              continue;
            }
            await this.startReview(tenantId, companyId, id, actorUserId);
            succeeded.push(id);
            break;

          case 'request_correction':
            await this.requestCorrection(
              tenantId,
              companyId,
              id,
              input.correctionNotes || 'Bulk correction request',
              actorUserId,
            );
            succeeded.push(id);
            break;

          case 'recalculate':
            await this.recalculateSummary(tenantId, companyId, id, actorUserId);
            succeeded.push(id);
            break;

          case 'assign':
            if (!input.reviewerId) {
              failed.push({ id, error: 'Reviewer ID required' });
              continue;
            }
            await this.assignReviewer(tenantId, companyId, id, input.reviewerId, actorUserId);
            succeeded.push(id);
            break;

          default:
            skipped.push({ id, reason: `Unsupported bulk action: ${input.action}` });
        }
      } catch (err: unknown) {
        failed.push({
          id,
          error: err instanceof Error ? err.message : 'Execution error',
        });
      }
    }

    return {
      action: input.action,
      totalRequested: input.summaryIds.length,
      succeeded,
      skipped,
      failed,
    };
  }

  /**
   * Export Monthly Summary Data (CSV, Excel, PDF)
   */
  async exportSummaries(
    tenantId: string,
    companyId: string,
    input: MonthlySummaryExportInput,
    _actorUserId: string,
  ): Promise<{ filename: string; mimeType: string; content: string | Buffer }> {
    const listResult = await this.repo.listSummaries(tenantId, companyId, {
      month: input.month,
      departmentId: input.departmentId,
      payrollReadiness: input.payrollReadiness,
      reviewState: input.reviewState,
      locationId: input.locationId,
      shiftId: input.shiftId,
      employmentType: input.employmentType,
      minAbsentDays: input.minAbsentDays,
      minPendingDays: input.minPendingDays,
      minLateDays: input.minLateDays,
      maxAttendancePct: input.maxAttendancePct,
      hasMissedPunch: input.hasMissedPunch,
      search: input.search,
      page: 1,
      pageSize: 5000,
    });

    let records = listResult.items;
    if (input.selectedIds && input.selectedIds.length > 0) {
      records = records.filter((r) => input.selectedIds!.includes(r.id));
    }

    if (input.format === 'pdf') {
      const pdfBuffer = generateMonthlySummaryPdf({
        companyName: companyId,
        month: input.month,
        records,
      });

      const filename = `attendance_monthly_summary_${input.month}_${Date.now()}.pdf`;
      return {
        filename,
        mimeType: 'application/pdf',
        content: pdfBuffer,
      };
    }

    // Formula injection protection helper
    const sanitize = (val: unknown): string => {
      const str = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(str)) {
        return `'${str}`;
      }
      return str.replace(/"/g, '""');
    };

    const headers = [
      'Employee Code',
      'Employee Name',
      'Department',
      'Month',
      'Scheduled Days',
      'Present Days',
      'Absent Days',
      'Leave Days',
      'On-Duty Days',
      'Weekly Off Days',
      'Holiday Days',
      'Worked Hours',
      'Credited Hours',
      'Late Occurrences',
      'Early Exits',
      'Exceptions',
      'Review Status',
      'Payroll Readiness',
      'Locked',
      'Version',
    ];

    const rows = records.map((r) => [
      sanitize(r.employeeCode),
      sanitize(r.employeeName),
      sanitize(r.departmentName),
      sanitize(r.month),
      r.scheduledDays,
      r.presentDays,
      r.absentDays,
      r.leaveDays,
      r.onDutyDays,
      r.weeklyOffDays,
      r.holidayDays,
      r.actualWorkedHours,
      r.policyCreditedHours,
      r.lateOccurrences,
      r.earlyExitOccurrences,
      r.unresolvedExceptions,
      sanitize(r.reviewState),
      sanitize(r.payrollReadiness),
      r.isLocked ? 'Yes' : 'No',
      r.version,
    ]);

    const csvContent = [
      headers.map((h) => `"${h}"`).join(','),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\r\n');

    const ext = input.format === 'excel' ? 'csv' : 'csv';
    const filename = `attendance_monthly_summary_${input.month}_${Date.now()}.${ext}`;

    return {
      filename,
      mimeType: 'text/csv; charset=utf-8',
      content: csvContent,
    };
  }
}

export const attendanceMonthlySummaryService = new AttendanceMonthlySummaryService();
