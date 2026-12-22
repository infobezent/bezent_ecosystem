import type {
  CalculationInput,
  CalculationResult,
  ClassificationRulesConfig,
  ShiftSchedule,
  OnDutyRulesConfig,
  AttendanceStatus,
  AttendanceProcessingState,
} from '../types/attendance.types.js';

export function timeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const parts = timeStr.trim().split(':');
  const hours = parseInt(parts[0] ?? '0', 10);
  const minutes = parseInt(parts[1] ?? '0', 10);
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes: number): string {
  const normalized = Math.max(0, totalMinutes);
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export type InsufficientHoursAction = NonNullable<
  ClassificationRulesConfig['insufficientHoursAction']
>;

/**
 * Canonical Below-Minimum Hours action. The settings UI used to save
 * 'mark_absent' for "Mark Absent", which the engine never recognised, so a
 * short day silently became a half day (audit ATT-01). 'mark_absent' means
 * 'absent'; any other unknown value returns undefined so callers can reject it.
 */
export function normalizeInsufficientHoursAction(
  value: unknown,
): InsufficientHoursAction | undefined {
  if (value === 'absent' || value === 'mark_absent') return 'absent';
  if (value === 'half_day' || value === 'flag_exception') return value;
  return undefined;
}

export function getDayOfWeekName(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year!, month! - 1, day!));
  return d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

export const DEFAULT_WORK_SCHEDULE: ShiftSchedule = {
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: 60,
  lunchMinutes: 0,
  timeZone: 'UTC',
  scheduleRef: 'default_9_to_6',
};

/**
 * Evaluates whether `dateStr` (YYYY-MM-DD) is a scheduled working day for the given `workingDays`
 * configuration, supporting both weekday names and alternate-Saturday rules
 * (`Saturday:2nd_4th_off` and `Saturday:1st_3rd_off`).
 */
export function isScheduledWorkingDay(
  workingDays: Array<string | number>,
  dateStr: string,
): boolean {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const dayIndex = dt.getUTCDay(); // 0 = Sun .. 6 = Sat
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayName = dayNames[dayIndex]!;
  const nthOccurrence = Math.ceil(dt.getUTCDate() / 7);
  const daysInMonth = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  const isLastOccurrence = dt.getUTCDate() + 7 > daysInMonth;

  return workingDays.some((d) => {
    if (typeof d === 'number') {
      return d === dayIndex || (d === 7 && dayIndex === 0);
    }
    const token = String(d).trim().toLowerCase();
    if (token === dayName) return true;
    if (dayName === 'saturday') {
      if (token === 'saturday:2nd_4th_off') return nthOccurrence !== 2 && nthOccurrence !== 4;
      if (token === 'saturday:1st_3rd_off') return nthOccurrence !== 1 && nthOccurrence !== 3;
      if (token === 'saturday:1st_last_off') return nthOccurrence !== 1 && !isLastOccurrence;
      if (token === 'saturday:2nd_last_off') return nthOccurrence !== 2 && !isLastOccurrence;
      if (token === 'saturday:last_off') return !isLastOccurrence;
      if (token.startsWith('saturday:custom_off_')) {
        const offWeeks = token
          .slice('saturday:custom_off_'.length)
          .split('_')
          .map(Number)
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
        return !offWeeks.includes(nthOccurrence);
      }
    }
    const offPrefix = `${dayName}:off:`;
    if (token.startsWith(offPrefix)) {
      const offRules = token
        .slice(offPrefix.length)
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (offRules.includes('last') && isLastOccurrence) return false;
      if (offRules.includes(String(nthOccurrence))) return false;
      return true;
    }
    return false;
  });
}

export interface ShiftTemplateMatchCandidate {
  id: string;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  workingDays: string[];
  isActive?: boolean;
}

export function matchShiftTemplateForSchedule<T extends ShiftTemplateMatchCandidate>(
  shifts: T[],
  workSchedule?: string | null,
): T | undefined {
  if (shifts.length === 0) return undefined;
  const activeShifts = shifts.filter((s) => s.isActive !== false);
  const pool = activeShifts.length > 0 ? activeShifts : shifts;
  const ref = (workSchedule ?? '').trim().toLowerCase();

  if (!ref || ref === 'general' || ref === 'work_schedule') {
    return (
      pool.find((s) => s.name.toLowerCase() === 'general shift') ??
      pool.find((s) => s.name.toLowerCase().startsWith('general')) ??
      pool.find((s) => s.code.toLowerCase().startsWith('gen'))
    );
  }

  return (
    pool.find(
      (s) =>
        s.id.toLowerCase() === ref || s.code.toLowerCase() === ref || s.name.toLowerCase() === ref,
    ) ??
    pool.find((s) => ref.includes(s.code.toLowerCase()) || ref.startsWith(s.name.toLowerCase()))
  );
}

/**
 * The id of the built-in default policy used when the effective policy could
 * not be resolved (an error, not a company without a policy). Days calculated
 * with it are held for review (audit ATT-32).
 */
export const UNRESOLVED_ATTENDANCE_POLICY_ID = 'att_pol_unresolved';

export class AttendanceCalculationService {
  /**
   * Deterministically calculates daily worked duration, late/early flags,
   * missing punches, and attendance status based on schedule and policy.
   * A day calculated on a guess (the policy or the holiday calendar could not
   * be read) is held for review instead of being finalized (audit ATT-32).
   */
  calculate(input: CalculationInput): CalculationResult {
    const result = this.calculateDay(input);
    const problems: string[] = [];
    if (input.policy.id === UNRESOLVED_ATTENDANCE_POLICY_ID) {
      problems.push('Attendance policy could not be loaded; calculated with built-in defaults');
    }
    if (
      input.holidayLookupFailed &&
      result.status !== 'on_leave' &&
      result.status !== 'weekly_off'
    ) {
      problems.push('Holiday calendar could not be read; treated as a working day');
    }
    if (problems.length === 0) return result;

    const earlier = result.calculationMetadata.reviewReason;
    const reviewReason = [...(typeof earlier === 'string' ? [earlier] : []), ...problems].join(
      '; ',
    );
    return {
      ...result,
      // An open day today stays provisional; it is recalculated at check-out.
      processingState: result.processingState === 'provisional' ? 'provisional' : 'pending_review',
      isPayrollReady: false,
      calculationMetadata: { ...result.calculationMetadata, reviewReason },
    };
  }

  private calculateDay(input: CalculationInput): CalculationResult {
    const { date, checkInTime, checkOutTime, schedule, policy, isOnApprovedLeave } = input;
    const isToday = Boolean(input.isToday);

    // 1. Leave override
    if (isOnApprovedLeave) {
      return {
        status: 'on_leave',
        processingState: 'finalized',
        workedMinutes: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        isLate: false,
        isEarlyExit: false,
        isMissingPunch: false,
        isPayrollReady: true,
        shiftScheduleRef: schedule.scheduleRef,
        calculationMetadata: { reason: 'Approved Leave' },
      };
    }

    const dayName = getDayOfWeekName(date);
    const isWorkingDay = isScheduledWorkingDay(
      schedule.workingDays as Array<string | number>,
      date,
    );

    // 2. Off-day / Public Holiday handling (Priority 2 & 3 when no punches present)
    if (!checkInTime && !checkOutTime) {
      // 2a. Public Holiday (Priority 2)
      if (input.isHoliday) {
        return {
          status: 'holiday',
          processingState: 'finalized',
          workedMinutes: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          isLate: false,
          isEarlyExit: false,
          isMissingPunch: false,
          isPayrollReady: true,
          shiftScheduleRef: schedule.scheduleRef,
          calculationMetadata: {
            dayName,
            isHoliday: true,
            holidayName: input.holidayName ?? 'Public Holiday',
          },
        };
      }

      // 2b. Weekly Off / Non-working day (Priority 3)
      if (!isWorkingDay) {
        return {
          status: 'weekly_off',
          processingState: 'finalized',
          workedMinutes: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          isLate: false,
          isEarlyExit: false,
          isMissingPunch: false,
          isPayrollReady: true,
          shiftScheduleRef: schedule.scheduleRef,
          calculationMetadata: { dayName, isWorkingDay: false, isWeeklyOff: true },
        };
      }

      // 3. No punches recorded on working day (Priority 4)
      return {
        status: 'absent',
        processingState: 'finalized',
        workedMinutes: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        isLate: false,
        isEarlyExit: false,
        isMissingPunch: false,
        isPayrollReady: true,
        shiftScheduleRef: schedule.scheduleRef,
        calculationMetadata: { dayName, isWorkingDay: true, punchesPresent: false },
      };
    }

    let isLate = false;
    let lateMinutes = 0;
    let isEarlyExit = false;
    let earlyMinutes = 0;
    let isMissingPunch = false;
    let workedMinutes = 0;
    // Lateness and early exit inside their grace periods: counted as worked
    // when checking the full-day hours.
    let graceCoveredMinutes = 0;

    const startMinutes = timeToMinutes(schedule.startTime);
    const endMinutes = timeToMinutes(schedule.endTime);
    // A shift that sets its own grace overrides the policy grace (audit ATT-08).
    const graceSource = typeof schedule.graceMinutes === 'number' ? 'shift' : 'policy';
    const gracePeriod =
      typeof schedule.graceMinutes === 'number'
        ? schedule.graceMinutes
        : (policy.gracePeriodMinutes ?? 15);

    const isOvernightShift = endMinutes < startMinutes;

    // 4. Check-in analysis
    const lateConfig = (policy.classificationRules as Record<string, unknown> | null)
      ?.lateArrivalConfig as
      | {
          countingMode?: 'after_grace' | 'from_start';
          extendedLateThresholdMinutes?: number;
          extendedLateAction?: string;
        }
      | undefined;
    const earlyConfig = (policy.classificationRules as Record<string, unknown> | null)
      ?.earlyExitConfig as
      | {
          graceMinutes?: number;
          extendedEarlyExitThresholdMinutes?: number;
          extendedEarlyExitAction?: string;
        }
      | undefined;
    const workingConfig = (policy.classificationRules as Record<string, unknown> | null)
      ?.workingHoursConfig as
      { netOrGross?: 'net' | 'gross'; workingHoursMode?: string } | undefined;

    if (checkInTime) {
      const checkInMinutes = timeToMinutes(checkInTime);
      let arrivalMinutes = checkInMinutes;
      // Overnight shift normalization: arrival after midnight on overnight shift
      if (isOvernightShift && checkInMinutes < startMinutes && checkInMinutes <= endMinutes) {
        arrivalMinutes = checkInMinutes + 1440;
      }
      graceCoveredMinutes += Math.min(Math.max(0, arrivalMinutes - startMinutes), gracePeriod);

      if (policy.enableLateTracking !== false) {
        const rawLateMinutes = Math.max(0, arrivalMinutes - startMinutes);
        const hasMonthlyGraceCap =
          typeof (policy.penaltyRules as { monthlyGraceAllowanceCount?: number | null } | null)
            ?.monthlyGraceAllowanceCount === 'number' &&
          ((policy.penaltyRules as { monthlyGraceAllowanceCount?: number | null })
            .monthlyGraceAllowanceCount ?? 0) > 0;

        if (arrivalMinutes > startMinutes + gracePeriod) {
          isLate = true;
          // Count late minutes either from start or only excess after grace
          if (lateConfig?.countingMode === 'after_grace') {
            lateMinutes = arrivalMinutes - (startMinutes + gracePeriod);
          } else {
            lateMinutes = rawLateMinutes;
          }
        } else if (hasMonthlyGraceCap && rawLateMinutes > 0) {
          // Preserve raw late minutes within grace window so monthly allowance cap can track 1..gracePeriod arrivals
          lateMinutes = rawLateMinutes;
        }
      }
    } else {
      // Punched out without punching in
      isMissingPunch = true;
    }

    // 5. Check-out analysis & worked hours
    const earlyExitGrace = earlyConfig?.graceMinutes ?? 0;
    if (checkOutTime) {
      const checkOutMinutes = timeToMinutes(checkOutTime);
      const scheduledEndMinutes = isOvernightShift ? endMinutes + 1440 : endMinutes;
      const departureMinutes =
        isOvernightShift && checkOutMinutes < startMinutes
          ? checkOutMinutes + 1440
          : checkOutMinutes;
      const leftEarlyBy = Math.max(0, scheduledEndMinutes - departureMinutes);
      graceCoveredMinutes += Math.min(leftEarlyBy, earlyExitGrace);

      if (policy.enableEarlyExitTracking !== false && leftEarlyBy > earlyExitGrace) {
        isEarlyExit = true;
        earlyMinutes = leftEarlyBy;
      }

      if (checkInTime) {
        const checkInMinutes = timeToMinutes(checkInTime);
        const grossMinutes =
          checkOutMinutes >= checkInMinutes
            ? checkOutMinutes - checkInMinutes
            : 1440 - checkInMinutes + checkOutMinutes;

        // Break deduction based on breakDeductionMethod & autoBreakConfig
        const autoBreak = (policy.classificationRules as ClassificationRulesConfig | null)
          ?.autoBreakConfig;
        let breakDeduction = 0;
        if (policy.breakDeductionMethod === 'none' && !autoBreak?.enableAutoDeduction) {
          breakDeduction = 0;
        } else if (policy.breakDeductionMethod === 'actual') {
          if ((input.actualBreakMinutes ?? 0) > 0) {
            breakDeduction = Math.min(grossMinutes, input.actualBreakMinutes!);
          } else if (autoBreak?.enableAutoDeduction) {
            const minMins = Math.round((autoBreak.minWorkHoursForAutoDeduction ?? 5) * 60);
            const deductMins =
              autoBreak.autoDeductionMinutes && autoBreak.autoDeductionMinutes > 0
                ? autoBreak.autoDeductionMinutes
                : (schedule.breakMinutes ?? 0);
            breakDeduction = grossMinutes >= minMins ? Math.min(grossMinutes, deductMins) : 0;
          } else {
            breakDeduction =
              schedule.lunchMinutes ||
              (grossMinutes >= 240 ? Math.min(grossMinutes, schedule.breakMinutes ?? 0) : 0);
          }
        } else if (autoBreak?.enableScheduledWindows && autoBreak.scheduledWindows?.length) {
          const windowSum = autoBreak.scheduledWindows.reduce((sum, win) => {
            const wStart = timeToMinutes(win.startTime);
            const wEnd = timeToMinutes(win.endTime);
            const overlaps =
              checkOutMinutes >= checkInMinutes
                ? checkInMinutes <= wStart && checkOutMinutes >= wEnd
                : grossMinutes >= 240;
            return overlaps ? sum + Math.max(0, Number(win.durationMinutes) || 0) : sum;
          }, 0);
          breakDeduction = Math.min(grossMinutes, windowSum);
        } else if (autoBreak?.enableAutoDeduction) {
          const minMins = Math.round((autoBreak.minWorkHoursForAutoDeduction ?? 4) * 60);
          const deductMins =
            autoBreak.autoDeductionMinutes && autoBreak.autoDeductionMinutes > 0
              ? autoBreak.autoDeductionMinutes
              : (schedule.breakMinutes ?? 0);
          breakDeduction = grossMinutes >= minMins ? Math.min(grossMinutes, deductMins) : 0;
        } else {
          // 'scheduled': the shift's whole configured break, on days of 4 hours
          // or more (it was capped at 60 minutes; audit ATT-29).
          breakDeduction =
            grossMinutes >= 240 ? Math.min(grossMinutes, schedule.breakMinutes ?? 0) : 0;
        }

        if (workingConfig?.netOrGross === 'gross') {
          workedMinutes = grossMinutes;
        } else {
          workedMinutes = Math.max(0, grossMinutes - breakDeduction);
        }
      }
    } else {
      // Check-in present, but no check-out
      if (!isToday) {
        isMissingPunch = true;
      }
    }

    // 6. Status determination based on thresholds
    let halfDayThresholdHours = Number(policy.halfDayThresholdHours ?? 4.0);
    let fullDayThresholdHours = Number(policy.fullDayThresholdHours ?? 8.0);

    // Safeguard: Clamp thresholds so full-day requirement never exceeds scheduled shift net hours.
    // E.g., if a 9:00-18:00 shift has 1h lunch (8.0h net work), requiring 8.5h for full-day is physically impossible.
    const shiftGrossMinutes = isOvernightShift
      ? endMinutes + 1440 - startMinutes
      : endMinutes - startMinutes;
    const scheduledNetMinutes = Math.max(0, shiftGrossMinutes - (schedule.breakMinutes ?? 0));
    const scheduledNetHours = scheduledNetMinutes / 60;
    if (scheduledNetHours > 0) {
      if (fullDayThresholdHours > scheduledNetHours) {
        fullDayThresholdHours = scheduledNetHours;
      }
      if (halfDayThresholdHours > fullDayThresholdHours) {
        halfDayThresholdHours = Math.max(1.0, fullDayThresholdHours / 2);
      }
    }

    const classificationRules = policy.classificationRules as Record<string, unknown> | null;
    if (classificationRules?.thresholdMode === 'percentage_of_shift') {
      // Scheduled net hours, so an overnight shift is not read as negative.
      const shiftNetHours = Math.max(1, scheduledNetHours);
      const fullPct = Number(classificationRules.fullDayPercentage ?? 100);
      const halfPct = Number(classificationRules.halfDayPercentage ?? 50);
      fullDayThresholdHours = (fullPct / 100) * shiftNetHours;
      halfDayThresholdHours = (halfPct / 100) * shiftNetHours;
    }

    const workedHours = workedMinutes / 60;
    const fullDayThresholdMinutes = Math.round(fullDayThresholdHours * 60);

    let status: AttendanceStatus = 'present';
    let processingState: AttendanceProcessingState = 'finalized';
    let isPayrollReady = true;
    let reviewReason: string | undefined;
    // "Flag for review" keeps the status but holds the day for HR (audit ATT-30).
    const flagForReview = (reason: string) => {
      processingState = 'pending_review';
      isPayrollReady = false;
      reviewReason = reviewReason ? `${reviewReason}; ${reason}` : reason;
    };
    const isReviewAction = (action: string | undefined) =>
      action === 'flag_review' || action === 'flag_exception';

    if (isMissingPunch) {
      if (policy.missingPunchPolicy === 'mark_absent') {
        status = 'absent';
        processingState = 'finalized';
        isPayrollReady = true;
      } else if (policy.missingPunchPolicy === 'half_day') {
        status = 'half_day';
        processingState = 'finalized';
        isPayrollReady = true;
      } else {
        // Policy is 'flag_exception' (or unresolved)
        // Must NOT finalize as present, half_day, or absent solely because a punch is missing!
        // Unresolved missing punches are held in 'incomplete' status and 'pending_review' processing state.
        status = 'incomplete';
        processingState = 'pending_review';
        isPayrollReady = false;
        workedMinutes = 0; // Unverified duration is not invented
      }
    } else if (checkInTime && checkOutTime) {
      processingState = 'finalized';
      isPayrollReady = true;
      if (workedHours < halfDayThresholdHours) {
        const belowMinimumAction = normalizeInsufficientHoursAction(
          classificationRules?.insufficientHoursAction,
        );
        if (belowMinimumAction === 'absent') {
          status = 'absent';
        } else if (belowMinimumAction === 'half_day') {
          status = 'half_day';
        } else {
          status = workedHours >= 1.0 ? 'half_day' : 'absent';
          if (belowMinimumAction === 'flag_exception') {
            // HR chose to review short days instead of deciding automatically:
            // keep the provisional status but hold the day out of payroll.
            processingState = 'pending_review';
            isPayrollReady = false;
          }
        }
      } else if (workedMinutes + graceCoveredMinutes < fullDayThresholdMinutes) {
        // Cleared the half-day floor but not the full-day hours (audit
        // ATT-03), whatever the reason: late arrival, early exit or a long
        // break. Arriving or leaving within grace never costs the full day.
        status = 'half_day';
      } else {
        // An early exit on its own only flags the day (isEarlyExit); the
        // status changes through the hours above or the extended early-exit
        // action below (audit ATT-04).
        status = 'present';
      }

      // Check extended late action override
      if (
        isLate &&
        lateConfig?.extendedLateThresholdMinutes &&
        lateMinutes >= lateConfig.extendedLateThresholdMinutes
      ) {
        if (lateConfig.extendedLateAction === 'half_day') {
          status = 'half_day';
        } else if (lateConfig.extendedLateAction === 'mark_absent') {
          status = 'absent';
        } else if (isReviewAction(lateConfig.extendedLateAction)) {
          flagForReview(
            `Late by ${lateMinutes} min (review threshold ${lateConfig.extendedLateThresholdMinutes} min)`,
          );
        }
      }

      // Check extended early exit action override
      if (
        isEarlyExit &&
        earlyConfig?.extendedEarlyExitThresholdMinutes &&
        earlyMinutes >= earlyConfig.extendedEarlyExitThresholdMinutes
      ) {
        if (earlyConfig.extendedEarlyExitAction === 'half_day') {
          status = 'half_day';
        } else if (earlyConfig.extendedEarlyExitAction === 'mark_absent') {
          status = 'absent';
        } else if (isReviewAction(earlyConfig.extendedEarlyExitAction)) {
          flagForReview(
            `Left ${earlyMinutes} min early (review threshold ${earlyConfig.extendedEarlyExitThresholdMinutes} min)`,
          );
        }
      }
    } else if (checkInTime && !checkOutTime) {
      // Currently clocked in today
      status = 'present';
      processingState = isToday ? 'provisional' : 'pending_review';
      isPayrollReady = false;
    }

    return {
      status,
      processingState,
      workedMinutes,
      lateMinutes,
      earlyMinutes,
      isLate,
      isEarlyExit,
      isMissingPunch,
      isPayrollReady,
      shiftScheduleRef: schedule.scheduleRef,
      calculationMetadata: {
        scheduledStart: schedule.startTime,
        scheduledEnd: schedule.endTime,
        gracePeriodApplied: gracePeriod,
        graceSource,
        workedHours: Math.round(workedHours * 100) / 100,
        halfDayThresholdHours,
        fullDayThresholdHours,
        graceCoveredMinutes,
        dayName,
        ...(reviewReason ? { reviewReason } : {}),
      },
    };
  }

  /**
   * Deterministically calculates late penalty units for Payroll Readiness.
   * Payroll owns monetary calculation; Attendance provides validated penalty units.
   */
  calculatePenaltyUnits(
    lateMarksCount: number,
    penaltyRules?: {
      enabled: boolean;
      lateMarksThreshold: number;
      penaltyUnit: string;
      isRepeating?: boolean;
      maxPenaltyUnits?: number | null;
      warningOnly?: boolean;
    } | null,
  ): {
    penaltyUnits: number;
    triggers: number;
    isCapped: boolean;
    isWarningOnly: boolean;
    unitType: string;
    explanation: string;
  } {
    if (
      !penaltyRules ||
      !penaltyRules.enabled ||
      lateMarksCount < penaltyRules.lateMarksThreshold
    ) {
      return {
        penaltyUnits: 0,
        triggers: 0,
        isCapped: false,
        isWarningOnly: false,
        unitType: penaltyRules?.penaltyUnit || 'none',
        explanation: 'Below threshold or penalties disabled',
      };
    }

    if (penaltyRules.warningOnly || penaltyRules.penaltyUnit === 'warning_only') {
      return {
        penaltyUnits: 0,
        triggers: 1,
        isCapped: false,
        isWarningOnly: true,
        unitType: 'warning_only',
        explanation: `Warning-only consequence issued for ${lateMarksCount} late marks`,
      };
    }

    // Map penalty unit to day-equivalent units
    let unitValue = 0.5; // default half_day
    if (penaltyRules.penaltyUnit === 'quarter_day') unitValue = 0.25;
    else if (
      penaltyRules.penaltyUnit === 'half_day' ||
      penaltyRules.penaltyUnit === 'half_day_deduction'
    )
      unitValue = 0.5;
    else if (
      penaltyRules.penaltyUnit === 'full_day' ||
      penaltyRules.penaltyUnit === 'full_day_deduction' ||
      penaltyRules.penaltyUnit === 'loss_of_pay'
    )
      unitValue = 1.0;

    let triggers = 1;
    if (penaltyRules.isRepeating) {
      triggers = Math.floor(lateMarksCount / penaltyRules.lateMarksThreshold);
    }

    let penaltyUnits = triggers * unitValue;
    let isCapped = false;
    let explanation = `Applied ${triggers} trigger(s) of ${unitValue} day deduction unit(s)`;

    if (penaltyRules.maxPenaltyUnits != null && penaltyRules.maxPenaltyUnits > 0) {
      if (penaltyUnits > penaltyRules.maxPenaltyUnits) {
        penaltyUnits = penaltyRules.maxPenaltyUnits;
        isCapped = true;
        explanation = `Calculated ${triggers * unitValue} penalty units, capped at maximum ${penaltyRules.maxPenaltyUnits}`;
      }
    }

    return {
      penaltyUnits,
      triggers,
      isCapped,
      isWarningOnly: false,
      unitType: penaltyRules.penaltyUnit,
      explanation,
    };
  }

  /**
   * Evaluates full monthly late/early policy deductions:
   * 1. Monthly grace allowance cap (e.g. max 2 arrivals/month within gracePeriodMinutes)
   * 2. Hourly late deduction slabs (e.g. 30-60m = 1 hr, each further 30m = +1 hr)
   * 3. Monthly late-count threshold penalty (e.g. >4 lates = half day)
   * 4. Monthly early departure permission allowance (e.g. 1 hr once/month)
   */
  calculateMonthlyPolicyPenalties(
    days: Array<{ lateMinutes: number; earlyMinutes: number }>,
    options: {
      gracePeriodMinutes?: number | null;
      penaltyRules?: {
        enabled: boolean;
        lateMarksThreshold: number;
        penaltyUnit: string;
        isRepeating?: boolean;
        maxPenaltyUnits?: number | null;
        warningOnly?: boolean;
        monthlyGraceAllowanceCount?: number | null;
        hourlySlabDeduction?: {
          enabled: boolean;
          thresholdMinutes: number;
          firstSlabMinutes: number;
          firstSlabPenaltyHours: number;
          stepMinutes: number;
          stepPenaltyHours: number;
          standardDayHours?: number;
        } | null;
        earlyDepartureAllowance?: {
          enabled: boolean;
          maxMinutesPerOccurrence: number;
          maxOccurrencesPerMonth: number;
        } | null;
      } | null;
    },
  ): {
    effectiveLateMarksCount: number;
    graceUsedCount: number;
    lateMarkPenaltyUnits: number;
    hourlySlabPenaltyHours: number;
    hourlySlabPenaltyUnits: number;
    totalPenaltyUnits: number;
    earlyAllowanceUsedCount: number;
    unexcusedEarlyExits: number;
    explanation: string;
  } {
    const rules = options.penaltyRules;
    const graceMins = options.gracePeriodMinutes ?? 15;
    const monthlyGraceCap =
      rules?.monthlyGraceAllowanceCount != null && rules.monthlyGraceAllowanceCount >= 0
        ? rules.monthlyGraceAllowanceCount
        : null;

    let graceUsedCount = 0;
    let effectiveLateMarksCount = 0;
    let hourlySlabPenaltyHours = 0;

    const slab = rules?.hourlySlabDeduction;
    const slabEnabled = Boolean(rules?.enabled && slab?.enabled);

    for (const day of days) {
      const late = Math.max(0, day.lateMinutes || 0);
      if (late > 0) {
        if (late <= graceMins) {
          if (monthlyGraceCap !== null) {
            if (graceUsedCount < monthlyGraceCap) {
              graceUsedCount++;
            } else {
              effectiveLateMarksCount++;
            }
          }
        } else {
          effectiveLateMarksCount++;
        }

        if (slabEnabled && slab && late > slab.thresholdMinutes) {
          if (late <= slab.firstSlabMinutes) {
            hourlySlabPenaltyHours += slab.firstSlabPenaltyHours;
          } else {
            const excess = late - slab.firstSlabMinutes;
            const extraSteps = Math.ceil(excess / Math.max(1, slab.stepMinutes));
            hourlySlabPenaltyHours +=
              slab.firstSlabPenaltyHours + extraSteps * slab.stepPenaltyHours;
          }
        }
      }
    }

    const lateMarkResult = this.calculatePenaltyUnits(effectiveLateMarksCount, rules);
    const standardDayHours =
      slab?.standardDayHours && slab.standardDayHours > 0 ? slab.standardDayHours : 8;
    const hourlySlabPenaltyUnits = Number((hourlySlabPenaltyHours / standardDayHours).toFixed(4));
    const totalPenaltyUnits = Number(
      (lateMarkResult.penaltyUnits + hourlySlabPenaltyUnits).toFixed(4),
    );

    const earlyRule = rules?.earlyDepartureAllowance;
    let earlyAllowanceUsedCount = 0;
    let unexcusedEarlyExits = 0;
    for (const day of days) {
      const early = Math.max(0, day.earlyMinutes || 0);
      if (early <= 0) continue;
      if (
        earlyRule?.enabled &&
        early <= earlyRule.maxMinutesPerOccurrence &&
        earlyAllowanceUsedCount < earlyRule.maxOccurrencesPerMonth
      ) {
        earlyAllowanceUsedCount++;
      } else {
        unexcusedEarlyExits++;
      }
    }

    const parts: string[] = [];
    if (monthlyGraceCap !== null) {
      parts.push(`Grace used ${graceUsedCount}/${monthlyGraceCap}`);
    }
    parts.push(`Effective lates: ${effectiveLateMarksCount}`);
    if (lateMarkResult.penaltyUnits > 0) {
      parts.push(`Count penalty: ${lateMarkResult.penaltyUnits}d`);
    }
    if (hourlySlabPenaltyHours > 0) {
      parts.push(`Hourly slab deduction: ${hourlySlabPenaltyHours}h (${hourlySlabPenaltyUnits}d)`);
    }
    if (earlyRule?.enabled) {
      parts.push(
        `Early permission used ${earlyAllowanceUsedCount}/${earlyRule.maxOccurrencesPerMonth}`,
      );
    }

    return {
      effectiveLateMarksCount,
      graceUsedCount,
      lateMarkPenaltyUnits: lateMarkResult.penaltyUnits,
      hourlySlabPenaltyHours,
      hourlySlabPenaltyUnits,
      totalPenaltyUnits,
      earlyAllowanceUsedCount,
      unexcusedEarlyExits,
      explanation: parts.join(' | ') || 'No penalties applied',
    };
  }

  /**
   * Evaluates approved On-Duty (OD) record for attendance classification.
   * Prevents fabricating false biometric punches while honoring authorized credit.
   */
  evaluateOnDutyAttendance(
    od: {
      id?: string;
      odType?: string;
      type?: string;
      durationType?: 'full_day' | 'half_day' | 'hourly';
      duration?: 'full_day' | 'half_day' | 'hourly';
      status?: string;
      hours?: number;
    },
    policyOrRules?: {
      odRules?: OnDutyRulesConfig | null;
      enabled?: boolean;
      odTypes?: string[];
      creditTreatment?: 'count_as_present' | 'verified_hours';
      punchRule?: 'exempt' | 'required_at_location';
    } | null,
  ): CalculationResult & {
    creditedStatus: 'present' | 'half_day' | null;
    isPunchExempt: boolean;
    creditedWorkedMinutes: number;
  } {
    const rules =
      policyOrRules?.odRules ||
      (policyOrRules?.enabled !== undefined ? (policyOrRules as OnDutyRulesConfig) : null);
    const duration = od.durationType || od.duration || 'full_day';
    const isApproved = !od.status || od.status === 'approved';

    if (!isApproved) {
      return {
        status: 'absent',
        processingState: 'finalized',
        workedMinutes: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        isLate: false,
        isEarlyExit: false,
        isMissingPunch: false,
        isPayrollReady: false,
        shiftScheduleRef: 'on_duty_pending_or_rejected',
        calculationMetadata: {
          reason: 'Non-approved On-Duty (OD)',
          odType: od.odType || od.type || 'OD',
          status: od.status,
          isOdCredit: false,
        },
        creditedStatus: null,
        isPunchExempt: false,
        creditedWorkedMinutes: 0,
      };
    }

    const isPresent = rules?.creditTreatment !== 'verified_hours' || duration === 'full_day';
    const creditedStatus: 'present' | 'half_day' =
      isPresent && duration !== 'half_day' ? 'present' : 'half_day';
    const creditedWorkedMinutes =
      duration === 'full_day'
        ? 480
        : duration === 'half_day'
          ? 240
          : Math.round((od.hours ?? 4) * 60);
    const isPunchExempt = rules?.punchRule !== 'required_at_location';

    return {
      status: creditedStatus,
      processingState: 'finalized',
      workedMinutes: creditedWorkedMinutes,
      lateMinutes: 0,
      earlyMinutes: 0,
      isLate: false,
      isEarlyExit: false,
      isMissingPunch: false,
      isPayrollReady: true,
      shiftScheduleRef: 'on_duty_authorized',
      calculationMetadata: {
        reason: 'Approved On-Duty (OD)',
        odType: od.odType || od.type || 'OD',
        durationType: duration,
        isOdCredit: true,
        isPunchExempt,
      },
      creditedStatus,
      isPunchExempt,
      creditedWorkedMinutes,
    };
  }
}

export const attendanceCalculationService = new AttendanceCalculationService();
