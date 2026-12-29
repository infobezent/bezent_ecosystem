import { leaveService, type LeaveService } from '../../leave/service/leave.service.js';
import { EssAttendanceRepository } from '../repository/essAttendance.repository.js';
import { attendanceService } from './attendance.service.js';
import { attendancePolicyService } from './attendancePolicy.service.js';
import { attendanceWorkdayService } from './attendanceWorkday.service.js';
import { attendanceEmployeeViewService } from './attendanceEmployeeView.service.js';
import { defaultShiftScheduleProvider } from './shiftSchedule.provider.js';
import { attendanceRegularizationService } from './attendanceRegularization.service.js';
import { attendanceRegularizationEligibilityService } from './attendanceRegularizationEligibility.service.js';
import { attendanceHolidayService } from './attendanceHoliday.service.js';
import { shiftResolutionService } from '../../shifts/service/shiftResolution.service.js';
import { attendanceSettingsRepository } from '../repository/attendanceSettings.repository.js';
import {
  essNotificationRepository,
  type EssNotificationWriter,
} from '../../ess/shared/essNotification.repository.js';
import type { AttendanceRegularization, EmployeeAttendance } from '../../../../db/schema.js';
import type {
  ClassificationRulesConfig,
  RegularizationRequestType,
} from '../types/attendance.types.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError } from '../../../../app/errors/AppError.js';
import type {
  EssTodayAttendance,
  CheckInInput,
  BreakPunchInput,
  CheckOutInput,
  RegularizeAttendanceInput,
  EssAttendanceRegularizationDto,
  EssAttendanceMonthCalendar,
} from '../types/essAttendance.types.js';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Every date (YYYY-MM-DD) of a YYYY-MM month. */
function datesOfMonth(month: string): string[] {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** A day that has not happened yet can only carry planned time off, never an attendance result. */
function isPastOrPlannedOff(record: EmployeeAttendance, today: string): boolean {
  return record.date <= today || record.status === 'on_leave' || record.status === 'holiday';
}

/**
 * Employee Self-Service for the Attendance module: the signed-in employee's
 * attendance workspace, punches (check-in/out, breaks) and regularizations.
 */
export class EssAttendanceService {
  constructor(
    private readonly repo: EssAttendanceRepository = new EssAttendanceRepository(),
    private readonly leave: Pick<LeaveService, 'getWorkspace'> = leaveService,
    private readonly notifications: EssNotificationWriter = essNotificationRepository,
  ) {}

  async getAttendanceWorkspace(ctx: EmployeeContext, month?: string) {
    if (month !== undefined && !MONTH_PATTERN.test(month)) {
      throw new BadRequestError('month must be in YYYY-MM format.');
    }
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const [todayAtt, history, rawPunches, employeeView, securitySettings] = await Promise.all([
      this.repo.getTodayAttendance(ctx.tenantId, ctx.companyId, ctx.id, today),
      this.repo.getAttendanceHistory(ctx.tenantId, ctx.companyId, ctx.id, 90),
      this.repo.getEmployeeDayPunches(ctx.tenantId, ctx.companyId, ctx.id, today),
      attendanceEmployeeViewService.getView(ctx.tenantId, ctx.companyId, ctx.id, today),
      attendanceSettingsRepository
        .getSecuritySettings(ctx.tenantId, ctx.companyId)
        .catch(() => null),
    ]);

    // Parse punches and break state
    const punches = rawPunches.map((p) => ({
      id: p.id,
      punchType: p.punchType,
      punchTime: p.punchTime.toISOString(),
      source: p.source,
      workLocation: p.workLocation,
      notes: p.notes,
    }));

    let isOnBreak = false;
    let currentBreakType: string | null = null;
    let currentBreakStartTime: string | null = null;
    let totalBreakMinutes = 0;
    let lastBreakOut: Date | null = null;

    for (const p of rawPunches) {
      if (p.punchType === 'break_out') {
        isOnBreak = true;
        currentBreakType = p.notes?.split(':')[0]?.trim() ?? 'Break';
        currentBreakStartTime = p.punchTime.toISOString();
        lastBreakOut = p.punchTime;
      } else if (p.punchType === 'break_in') {
        isOnBreak = false;
        currentBreakType = null;
        currentBreakStartTime = null;
        if (lastBreakOut) {
          const diffMs = p.punchTime.getTime() - lastBreakOut.getTime();
          totalBreakMinutes += Math.max(0, Math.round(diffMs / 60000));
          lastBreakOut = null;
        }
      }
    }

    // Calculate monthly summary counters for target month
    const targetMonthPrefix = month || today.slice(0, 7); // YYYY-MM
    let targetMonthRecords: EmployeeAttendance[] = [];
    if (month) {
      targetMonthRecords = await this.repo.getEmployeeAttendanceForMonth(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        month,
      );
    }

    const calendar = await this.getMonthCalendar(ctx, targetMonthPrefix);

    const recordsMap = new Map<string, EmployeeAttendance>();
    for (const h of history) {
      recordsMap.set(h.date, h);
    }
    for (const h of targetMonthRecords) {
      recordsMap.set(h.date, h);
    }

    // Merge approved leave dates for the target month so both Attendance KPIs and Calendar reflect scheduled leaves
    const leaveWorkspace = await this.leave
      .getWorkspace(ctx.tenantId, ctx.companyId, ctx.id)
      .catch(() => null);
    const syntheticLeaveRecords: EmployeeAttendance[] = [];
    if (leaveWorkspace?.requests?.length) {
      const holidaySet = new Set(calendar.holidays.map((h) => h.date));
      for (const req of leaveWorkspace.requests) {
        if (!['approved', 'cancellation_pending'].includes(req.status?.toLowerCase() ?? ''))
          continue;
        const start = req.startDate;
        const end = req.endDate || req.startDate;
        if (!start) continue;
        // Days the leave did not charge (weekly offs, holidays) are not leave days.
        const snapshot = req.calculationSnapshot as {
          scheduleBreakdown?: Array<{ date: string; chargedDays: number }>;
        } | null;
        const free = new Set(
          (snapshot?.scheduleBreakdown ?? []).filter((d) => d.chargedDays === 0).map((d) => d.date),
        );
        const [sy, sm, sd] = start.split('-').map(Number);
        const [ey, em, ed] = end.split('-').map(Number);
        if (!sy || !sm || !sd || !ey || !em || !ed) continue;
        const cursor = new Date(Date.UTC(sy, sm - 1, sd));
        const endUtc = new Date(Date.UTC(ey, em - 1, ed));
        while (cursor <= endUtc) {
          const dateKey = cursor.toISOString().slice(0, 10);
          if (
            dateKey.startsWith(targetMonthPrefix) &&
            !holidaySet.has(dateKey) &&
            !free.has(dateKey) &&
            !recordsMap.has(dateKey)
          ) {
            const leaveRec: EmployeeAttendance = {
              id: `leave_${req.id}_${dateKey}`,
              tenantId: ctx.tenantId,
              companyId: ctx.companyId,
              employeeId: ctx.id,
              date: dateKey,
              checkInTime: null,
              checkOutTime: null,
              status: 'on_leave',
              processingState: 'finalized',
              workLocation: 'office',
              notes: req.leaveTypeName ?? 'Approved Leave',
              workedMinutes: 0,
              lateMinutes: 0,
              earlyMinutes: 0,
              isLate: false,
              isEarlyExit: false,
              isMissingPunch: false,
              isRegularized: false,
              shiftScheduleRef: null,
              calculationMetadata: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            recordsMap.set(dateKey, leaveRec);
            syntheticLeaveRecords.push(leaveRec);
          }
          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
      }
    }

    const combinedRecords = Array.from(recordsMap.values());
    const currentMonthRecords = combinedRecords.filter(
      (h) => h.date.startsWith(targetMonthPrefix) && isPastOrPlannedOff(h, today),
    );

    const presentDays = currentMonthRecords.filter((r) => r.status === 'present').length;
    const absentDays = currentMonthRecords.filter((r) => r.status === 'absent').length;
    const halfDays = currentMonthRecords.filter((r) => r.status === 'half_day').length;
    const leaveDays = currentMonthRecords.filter((r) => r.status === 'on_leave').length;
    const lateMarksCount = currentMonthRecords.filter((r) => r.isLate).length;
    const regularizationQuotaUsed = currentMonthRecords.filter((r) => r.isRegularized).length;
    const workedMinutes = currentMonthRecords.reduce((acc, r) => acc + (r.workedMinutes || 0), 0);
    const missingPunchesCount = currentMonthRecords.filter((r) => r.isMissingPunch).length;

    const totalWorkingDays = Math.max(0, presentDays + absentDays + halfDays);
    const attendancePercent =
      totalWorkingDays > 0
        ? Math.min(100, Math.round(((presentDays + halfDays * 0.5) / totalWorkingDays) * 100))
        : 0;

    const summary = {
      presentDays,
      absentDays,
      halfDays,
      leaveDays,
      payableDays: presentDays + leaveDays + halfDays * 0.5,
      lateMarksCount,
      regularizationQuotaUsed,
      regularizationQuotaLimit: 3,
      workedMinutes,
      missingPunchesCount,
      attendancePercent,
      totalWorkingDays,
    };

    const effectiveTz = await attendanceWorkdayService.resolveTimezone(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );

    const [shift, effectivePolicy] = await Promise.all([
      defaultShiftScheduleProvider.getAssignedShiftDetails(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        effectiveTz,
      ),
      attendancePolicyService.getEffectivePolicy(
        ctx.tenantId,
        ctx.companyId,
        today,
        ctx.id,
        ctx.departmentId ?? undefined,
      ),
    ]);

    const autoBreakConfig = (
      effectivePolicy.classificationRules as ClassificationRulesConfig | null
    )?.autoBreakConfig;

    // 2. Auto-End Forgotten Break if maxBreakDurationMinutes exceeded
    if (
      isOnBreak &&
      lastBreakOut &&
      autoBreakConfig?.enableAutoEndBreak &&
      (autoBreakConfig.maxBreakDurationMinutes ?? 0) > 0
    ) {
      const elapsedBreakMins = Math.floor((Date.now() - lastBreakOut.getTime()) / 60000);
      if (elapsedBreakMins >= autoBreakConfig.maxBreakDurationMinutes!) {
        try {
          await attendanceService.recordBreakEnd(
            ctx.tenantId,
            ctx.companyId,
            ctx.id,
            today,
            'Auto-ended: max break duration reached',
          );
          isOnBreak = false;
          currentBreakType = null;
          currentBreakStartTime = null;
          totalBreakMinutes += elapsedBreakMins;
        } catch {
          // Ignore if period locked or concurrent break_in already recorded
        }
      }
    }

    // 3. Scheduled Break Windows & Allowance
    let breakAllowanceMinutes: number | undefined;
    let scheduledBreakLabel: string | null = null;
    let nextScheduledBreak: {
      label: string;
      startTime: string;
      durationMinutes: number;
    } | null = null;
    if (autoBreakConfig?.enableScheduledWindows && autoBreakConfig.scheduledWindows?.length) {
      const refDate = isOnBreak && lastBreakOut ? lastBreakOut : new Date();
      const localParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: effectiveTz || 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(refDate);
      const lh = Number(localParts.find((p) => p.type === 'hour')?.value ?? '0');
      const lm = Number(localParts.find((p) => p.type === 'minute')?.value ?? '0');
      const refMins = lh * 60 + lm;

      const parsedWindows = autoBreakConfig.scheduledWindows
        .map((win) => {
          const [sh, sm] = win.startTime.split(':').map(Number);
          const [eh, em] = win.endTime.split(':').map(Number);
          return {
            win,
            sMins: (sh || 0) * 60 + (sm || 0),
            eMins: (eh || 0) * 60 + (em || 0),
          };
        })
        .sort((a, b) => a.sMins - b.sMins);

      const matchedWin = parsedWindows.find(
        (item) => refMins >= item.sMins && refMins <= item.eMins,
      );
      if (matchedWin) {
        scheduledBreakLabel = matchedWin.win.label;
        breakAllowanceMinutes = matchedWin.win.durationMinutes;
      }

      if (!isOnBreak && !todayAtt?.checkOutTime) {
        const upcoming = parsedWindows.find((item) => item.sMins > refMins);
        if (upcoming) {
          nextScheduledBreak = {
            label: upcoming.win.label,
            startTime: upcoming.win.startTime,
            durationMinutes: upcoming.win.durationMinutes,
          };
        }
      }
    }
    if (
      breakAllowanceMinutes === undefined &&
      autoBreakConfig?.enableAutoEndBreak &&
      (autoBreakConfig.maxBreakDurationMinutes ?? 0) > 0
    ) {
      breakAllowanceMinutes = autoBreakConfig.maxBreakDurationMinutes;
    }

    let returnedHistory = employeeView?.history ?? history;
    if ((month && targetMonthRecords.length > 0) || syntheticLeaveRecords.length > 0) {
      const historyMap = new Map<string, EmployeeAttendance>();
      for (const rec of returnedHistory) {
        historyMap.set(rec.date, rec);
      }
      for (const rec of targetMonthRecords) {
        historyMap.set(rec.date, rec);
      }
      for (const rec of syntheticLeaveRecords) {
        if (!historyMap.has(rec.date)) {
          historyMap.set(rec.date, rec);
        }
      }
      returnedHistory = Array.from(historyMap.values()).sort((a, b) =>
        b.date.localeCompare(a.date),
      );
    }

    return {
      today: {
        date: today,
        timezone: effectiveTz,
        checkInTime: todayAtt?.checkInTime ?? null,
        checkOutTime: todayAtt?.checkOutTime ?? null,
        status: (todayAtt ? todayAtt.status : 'not_checked_in') as EssTodayAttendance['status'],
        workLocation: todayAtt?.workLocation ?? 'office',
        notes: todayAtt?.notes ?? null,
        workedMinutes: todayAtt?.workedMinutes ?? 0,
        breakMinutes: totalBreakMinutes,
        isOnBreak,
        currentBreakType,
        currentBreakStartTime,
        breakAllowanceMinutes,
        scheduledBreakLabel,
        nextScheduledBreak,
        shift,
        punches,
        webPunchAllowed: securitySettings?.allowWebPunch !== false,
      },
      summary,
      calendar,
      history: returnedHistory.filter((r) => isPastOrPlannedOff(r, today)),
      monthlySummary: employeeView?.monthlySummary,
      view: employeeView?.view,
    };
  }

  /** Holidays and weekly offs of a month, past or future, for the employee's calendar. */
  private async getMonthCalendar(
    ctx: EmployeeContext,
    month: string,
  ): Promise<EssAttendanceMonthCalendar> {
    const dates = datesOfMonth(month);
    const [holidays, weeklyOffs] = await Promise.all([
      attendanceHolidayService.listHolidaysForEmployee(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        dates[0]!,
        dates[dates.length - 1]!,
      ),
      shiftResolutionService.listWeeklyOffs(ctx.tenantId, ctx.companyId, ctx.id, dates),
    ]);
    return { month, holidays, weeklyOffs };
  }

  async startBreak(ctx: EmployeeContext, input: BreakPunchInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const result = await attendanceService.recordBreakStart(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input.breakType ?? 'tea',
      input.notes,
      {
        source: input.source,
        deviceMetadata: input.deviceMetadata,
        clientIp: input.clientIp,
        deviceToken: input.deviceToken,
        userAgent: input.userAgent,
        onDeviceRegistered: input.onDeviceRegistered,
        verifiedSource: input.verifiedSource,
        strictChannelValidation: input.strictChannelValidation,
      },
    );

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Break Started',
      message: `Break (${input.breakType ?? 'tea'}) started at ${result.startTime}.`,
      type: 'info',
      link: '/ess/attendance',
    });

    return result;
  }

  async endBreak(
    ctx: EmployeeContext,
    input?: {
      notes?: string;
      source?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api';
      deviceMetadata?: Record<string, unknown>;
      clientIp?: string;
      deviceToken?: string;
      userAgent?: string;
      onDeviceRegistered?: (token: string) => void;
      verifiedSource?: 'web' | 'mobile';
      strictChannelValidation?: boolean;
    },
  ) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const result = await attendanceService.recordBreakEnd(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input?.notes,
      {
        source: input?.source,
        deviceMetadata: input?.deviceMetadata,
        clientIp: input?.clientIp,
        deviceToken: input?.deviceToken,
        userAgent: input?.userAgent,
        onDeviceRegistered: input?.onDeviceRegistered,
        verifiedSource: input?.verifiedSource,
        strictChannelValidation: input?.strictChannelValidation,
      },
    );

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Break Ended',
      message: `Break ended at ${result.endTime}. Resumed work.`,
      type: 'success',
      link: '/ess/attendance',
    });

    return result;
  }

  async checkIn(ctx: EmployeeContext, input: CheckInInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const { record, checkInTime } = await attendanceService.recordCheckIn(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input,
    );

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Checked In',
      message: `Successfully checked in today at ${checkInTime}.`,
      type: 'success',
    });

    return record;
  }

  async checkOut(ctx: EmployeeContext, input?: CheckOutInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const { updated, checkOutTime } = await attendanceService.recordCheckOut(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input,
    );

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Checked Out',
      message: `Successfully checked out today at ${checkOutTime}.`,
      type: 'info',
    });

    return updated;
  }

  private mapToRegularizationDto(reg: AttendanceRegularization): EssAttendanceRegularizationDto {
    const formatProposedCorrection = () => {
      if (reg.proposedCheckIn && reg.proposedCheckOut) {
        return `${reg.proposedCheckIn} – ${reg.proposedCheckOut}`;
      }
      if (reg.proposedCheckIn) {
        return `Check-in: ${reg.proposedCheckIn}`;
      }
      if (reg.proposedCheckOut) {
        return `Check-out: ${reg.proposedCheckOut}`;
      }
      if (reg.proposedStatus) {
        return `Status: ${reg.proposedStatus}`;
      }
      if (reg.claimedHours) {
        return `Claimed Hours: ${reg.claimedHours}h`;
      }
      return reg.requestType.replace(/_/g, ' ');
    };

    return {
      id: reg.id,
      requestNumber: reg.requestNumber,
      workday: reg.workday,
      date: reg.workday,
      requestType: reg.requestType,
      category: reg.requestType,
      approvalStatus: reg.approvalStatus,
      status: reg.approvalStatus === 'submitted' ? 'pending' : reg.approvalStatus,
      applicationStatus: reg.applicationStatus,
      proposedCorrection: formatProposedCorrection(),
      proposedCheckIn: reg.proposedCheckIn ?? null,
      proposedCheckOut: reg.proposedCheckOut ?? null,
      proposedStatus: reg.proposedStatus ?? null,
      claimedHours: reg.claimedHours ? Number(reg.claimedHours) : null,
      reason: reg.reason,
      decisionRemarks: reg.decisionReason ?? null,
      decisionReason: reg.decisionReason ?? null,
      decidedAt: reg.decidedAt ? reg.decidedAt.toISOString() : null,
      submittedAt: reg.submittedAt.toISOString(),
      assignedTo: reg.assignedTo ?? null,
      assignedQueue: reg.assignedQueue ?? null,
      createdAt: reg.createdAt.toISOString(),
    };
  }

  async regularizeAttendance(
    ctx: EmployeeContext,
    input: RegularizeAttendanceInput,
    actorUserId?: string,
  ): Promise<EssAttendanceRegularizationDto> {
    const workday = input.workday || input.date;
    if (!workday) {
      throw new BadRequestError('Date is required');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(workday)) {
      throw new BadRequestError('Date must be in YYYY-MM-DD format');
    }

    // Resolve proposed times
    const proposedCheckIn = (input.proposedCheckIn || input.checkInTime || '').trim() || undefined;
    const proposedCheckOut =
      (input.proposedCheckOut || input.checkOutTime || '').trim() || undefined;

    let requestType: RegularizationRequestType = 'incorrect_time';
    if (input.requestType === 'punch_correction') {
      if (proposedCheckIn && !proposedCheckOut) {
        requestType = 'missing_in';
      } else if (!proposedCheckIn && proposedCheckOut) {
        requestType = 'missing_out';
      } else {
        requestType = 'incorrect_time';
      }
    } else if (input.requestType) {
      const validTypes: RegularizationRequestType[] = [
        'missing_in',
        'missing_out',
        'incorrect_time',
        'status_correction',
        'worked_hours',
        'both_missing',
        'wrong_direction',
      ];
      if (!validTypes.includes(input.requestType as RegularizationRequestType)) {
        throw new BadRequestError(`Invalid regularization request type: ${input.requestType}`);
      }
      requestType = input.requestType as RegularizationRequestType;
    } else if (proposedCheckIn && !proposedCheckOut) {
      requestType = 'missing_in';
    } else if (!proposedCheckIn && proposedCheckOut) {
      requestType = 'missing_out';
    } else if (input.proposedStatus) {
      requestType = 'status_correction';
    } else if (input.claimedHours !== undefined && input.claimedHours !== null) {
      requestType = 'worked_hours';
    }

    const workflow = await attendanceRegularizationEligibilityService.getWorkflowSettings(
      ctx.tenantId,
      ctx.companyId,
    );
    const reason = input.reason?.trim();
    if (workflow.requireReason && (!reason || reason.length === 0)) {
      throw new BadRequestError('Reason is required for attendance regularization');
    }

    const record = await attendanceRegularizationService.submitRequest(
      ctx.tenantId,
      ctx.companyId,
      {
        employeeId: ctx.id,
        workday,
        requestType,
        proposedCheckIn,
        proposedCheckOut,
        proposedStatus: input.proposedStatus || undefined,
        claimedHours:
          input.claimedHours !== undefined && input.claimedHours !== null
            ? Number(input.claimedHours)
            : undefined,
        reason: reason || 'No reason provided',
        evidenceAttachments: input.evidenceAttachments,
      },
      actorUserId || ctx.id,
      true, // isSelfService
    );

    return this.mapToRegularizationDto(record);
  }

  async getAttendanceRegularizations(
    ctx: EmployeeContext,
  ): Promise<EssAttendanceRegularizationDto[]> {
    const records = await this.repo.getAttendanceRegularizations(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );
    return records.map((r) => this.mapToRegularizationDto(r));
  }
}
