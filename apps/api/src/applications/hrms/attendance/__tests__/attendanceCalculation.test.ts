import { describe, it, expect } from 'vitest';
import {
  AttendanceCalculationService,
  timeToMinutes,
  minutesToTime,
  getDayOfWeekName,
  isScheduledWorkingDay,
  normalizeInsufficientHoursAction,
  DEFAULT_WORK_SCHEDULE,
} from '../service/attendanceCalculation.service.js';
import { FALLBACK_ATTENDANCE_POLICY } from '../service/attendancePolicy.service.js';

describe('AttendanceCalculationService', () => {
  const service = new AttendanceCalculationService();

  describe('Utility time functions', () => {
    it('converts HH:mm to minutes and back', () => {
      expect(timeToMinutes('09:00')).toBe(540);
      expect(timeToMinutes('09:15')).toBe(555);
      expect(timeToMinutes('18:00')).toBe(1080);
      expect(minutesToTime(540)).toBe('09:00');
      expect(minutesToTime(555)).toBe('09:15');
      expect(minutesToTime(1080)).toBe('18:00');
    });

    it('correctly resolves day of week', () => {
      // 2026-10-09 is a Friday
      expect(getDayOfWeekName('2026-10-09')).toBe('Friday');
      // 2026-10-10 is a Saturday
      expect(getDayOfWeekName('2026-10-10')).toBe('Saturday');
      // 2026-10-11 is a Sunday
      expect(getDayOfWeekName('2026-10-11')).toBe('Sunday');
    });
  });

  describe('Standard Day Calculations', () => {
    it('marks full-day present on standard on-time day', () => {
      const result = service.calculate({
        date: '2026-10-09', // Friday
        checkInTime: '09:00',
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('present');
      expect(result.isLate).toBe(false);
      expect(result.lateMinutes).toBe(0);
      expect(result.isEarlyExit).toBe(false);
      expect(result.earlyMinutes).toBe(0);
      expect(result.isMissingPunch).toBe(false);
      // 9 hours minus 1 hour break = 8 hours (480 mins)
      expect(result.workedMinutes).toBe(480);
    });

    it('allows arrival within grace period without marking late', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:14', // Within 15 min grace period
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('present');
      expect(result.isLate).toBe(false);
      expect(result.lateMinutes).toBe(0);
    });

    it('flags late arrival when exceeding grace period', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:35', // 35 mins after 9:00
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.isLate).toBe(true);
      expect(result.lateMinutes).toBe(35);
    });

    it('flags early exit when departing before scheduled end time', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '17:15', // Scheduled end is 18:00 (45 mins early)
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.isEarlyExit).toBe(true);
      expect(result.earlyMinutes).toBe(45);
    });

    it('determines half-day status when worked hours are between half-day and full-day thresholds', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '14:30', // 5.5 hours - 1 hour break = 4.5 hours worked (>= 4.0h, < 8.0h)
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('half_day');
    });

    it('marks absent if worked hours are below half-day threshold', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '09:45', // 45 minutes worked (< 1 hour)
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('absent');
    });
  });

  describe('Full-day hours (audit ATT-03/04; replaces the C1 rule)', () => {
    // Shift 09:00-18:00, 60-min break, 15-min late grace, 8h full-day
    // threshold, no early-exit grace. A day that clears the half-day floor
    // but not the full-day hours is a half day, whatever made it short.
    it('09:15-18:00 (within grace): present, late 0', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:15',
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('present');
      expect(result.isLate).toBe(false);
      expect(result.lateMinutes).toBe(0);
    });

    it('09:16-18:00 (1 min past grace): half_day, late 16', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:16',
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      // 18:00 - 09:16 = 524 min gross, minus 60 min break = 464 min worked;
      // with the 15 grace minutes that is 479, one short of 480.
      expect(result.workedMinutes).toBe(464);
      expect(result.status).toBe('half_day');
      expect(result.isLate).toBe(true);
      expect(result.lateMinutes).toBe(16);
    });

    it('13:00-18:00 (audit example, late arrival): half_day', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '13:00',
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('half_day');
    });

    it('09:00-16:00 (6 of 8 hours): half_day', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '16:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.workedMinutes).toBe(360);
      expect(result.status).toBe('half_day');
    });

    it('09:00-13:00 (on time, short day): half_day, independent of lateness', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '13:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('half_day');
      expect(result.isLate).toBe(false);
    });

    it('09:00-14:00 (on time, early exit): half_day', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '14:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('half_day');
      expect(result.isEarlyExit).toBe(true);
    });

    it('09:00-23:59 (on time, overtime): present', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '23:59',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('present');
      expect(result.isEarlyExit).toBe(false);
    });

    it('minutes inside the late and early-exit grace periods count toward the full day', () => {
      const policy = {
        ...FALLBACK_ATTENDANCE_POLICY,
        classificationRules: { earlyExitConfig: { graceMinutes: 10 } },
      };
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:10', // within the 15-min late grace
        checkOutTime: '17:55', // within the 10-min early-exit grace
        schedule: DEFAULT_WORK_SCHEDULE,
        policy,
      });

      // 465 min worked + 10 + 5 grace minutes = 480.
      expect(result.workedMinutes).toBe(465);
      expect(result.status).toBe('present');
      expect(result.isLate).toBe(false);
      expect(result.isEarlyExit).toBe(false);
    });

    it('an early exit with the full-day hours worked is flagged but stays present (ATT-04)', () => {
      const policy = { ...FALLBACK_ATTENDANCE_POLICY, fullDayThresholdHours: '7.50' };
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '17:55',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy,
      });

      expect(result.status).toBe('present');
      expect(result.isEarlyExit).toBe(true);
      expect(result.earlyMinutes).toBe(5);
    });

    it('the extended early-exit action still changes the status', () => {
      const policy = {
        ...FALLBACK_ATTENDANCE_POLICY,
        fullDayThresholdHours: '6.00',
        classificationRules: {
          earlyExitConfig: {
            extendedEarlyExitThresholdMinutes: 60,
            extendedEarlyExitAction: 'mark_absent',
          },
        },
      };
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '16:00', // 6 h worked, 120 min early
        schedule: DEFAULT_WORK_SCHEDULE,
        policy,
      });

      expect(result.isEarlyExit).toBe(true);
      expect(result.status).toBe('absent');
    });

    it('a late arrival past the extended-late-action threshold can still be demoted by explicit policy opt-in', () => {
      const policy = {
        ...FALLBACK_ATTENDANCE_POLICY,
        classificationRules: {
          lateArrivalConfig: {
            extendedLateThresholdMinutes: 30,
            extendedLateAction: 'mark_absent',
          },
        },
      };
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:46', // 46 min late, past the 30-min extended threshold
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy,
      });

      expect(result.isLate).toBe(true);
      expect(result.lateMinutes).toBe(46);
      expect(result.status).toBe('absent');
    });

    it('percentage-of-shift thresholds work for an overnight shift', () => {
      const policy = {
        ...FALLBACK_ATTENDANCE_POLICY,
        classificationRules: {
          thresholdMode: 'percentage_of_shift',
          fullDayPercentage: 100,
          halfDayPercentage: 50,
        },
      };
      const nightShift = {
        ...DEFAULT_WORK_SCHEDULE,
        startTime: '22:00',
        endTime: '06:00',
        scheduleRef: 'night_22_to_6',
      };
      const fullNight = service.calculate({
        date: '2026-10-09',
        checkInTime: '22:00',
        checkOutTime: '06:00',
        schedule: nightShift,
        policy,
      });
      const shortNight = service.calculate({
        date: '2026-10-09',
        checkInTime: '01:00', // 3 h late, then to the end of the shift
        checkOutTime: '06:00', // 4 h worked of the 7 h net shift
        schedule: nightShift,
        policy,
      });

      expect(fullNight.status).toBe('present');
      expect(shortNight.status).toBe('half_day');
    });
  });

  describe('Shift grace (audit ATT-08)', () => {
    it('a shift grace of 30 min overrides the 15-min policy grace', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:20',
        checkOutTime: '18:00',
        schedule: { ...DEFAULT_WORK_SCHEDULE, graceMinutes: 30 },
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.isLate).toBe(false);
      expect(result.lateMinutes).toBe(0);
      expect(result.status).toBe('present');
      expect(result.calculationMetadata.gracePeriodApplied).toBe(30);
      expect(result.calculationMetadata.graceSource).toBe('shift');
    });

    it('a shift grace of 0 is applied, not replaced by the policy grace', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:05',
        checkOutTime: '18:00',
        schedule: { ...DEFAULT_WORK_SCHEDULE, graceMinutes: 0 },
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.isLate).toBe(true);
      expect(result.lateMinutes).toBe(5);
    });

    it('without a shift grace, the policy grace applies', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: '09:20',
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.isLate).toBe(true);
      expect(result.lateMinutes).toBe(20);
      expect(result.calculationMetadata.graceSource).toBe('policy');
    });
  });

  describe('Missing Punches & Weekend Rules', () => {
    it('detects missing checkout for a past date', () => {
      const result = service.calculate({
        date: '2026-10-05', // Past date
        checkInTime: '09:00',
        checkOutTime: null,
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
        isToday: false,
      });

      expect(result.isMissingPunch).toBe(true);
    });

    it('marks weekly_off on non-working day without punches', () => {
      const result = service.calculate({
        date: '2026-10-10', // Saturday
        checkInTime: null,
        checkOutTime: null,
        schedule: DEFAULT_WORK_SCHEDULE, // Mon-Fri
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('weekly_off');
      expect(result.isLate).toBe(false);
      expect(result.workedMinutes).toBe(0);
    });

    it('marks holiday on public holiday even on scheduled working day', () => {
      const result = service.calculate({
        date: '2026-10-02', // Gandhi Jayanti (Friday - normal working day)
        checkInTime: null,
        checkOutTime: null,
        schedule: DEFAULT_WORK_SCHEDULE, // Mon-Fri
        policy: FALLBACK_ATTENDANCE_POLICY,
        isHoliday: true,
        holidayName: 'Gandhi Jayanti',
      });

      expect(result.status).toBe('holiday');
      expect(result.isLate).toBe(false);
      expect(result.workedMinutes).toBe(0);
      expect(result.calculationMetadata?.holidayName).toBe('Gandhi Jayanti');
    });

    it('marks absent on working day with zero punches', () => {
      const result = service.calculate({
        date: '2026-10-09', // Friday
        checkInTime: null,
        checkOutTime: null,
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
      });

      expect(result.status).toBe('absent');
    });

    it('respects approved leave override regardless of punches', () => {
      const result = service.calculate({
        date: '2026-10-09',
        checkInTime: null,
        checkOutTime: null,
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: FALLBACK_ATTENDANCE_POLICY,
        isOnApprovedLeave: true,
      });

      expect(result.status).toBe('on_leave');
      expect(result.workedMinutes).toBe(0);
      expect(result.isLate).toBe(false);
    });

    it('supports Alternate Saturday rules (2nd & 4th Saturday Off / 1st & 3rd Saturday Off)', () => {
      const sat24Off = [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday:2nd_4th_off',
      ];
      // Dec 2026 Saturdays: 05 (1st), 12 (2nd), 19 (3rd), 26 (4th)
      expect(isScheduledWorkingDay(sat24Off, '2026-12-05')).toBe(true);
      expect(isScheduledWorkingDay(sat24Off, '2026-12-12')).toBe(false);
      expect(isScheduledWorkingDay(sat24Off, '2026-12-19')).toBe(true);
      expect(isScheduledWorkingDay(sat24Off, '2026-12-26')).toBe(false);
      expect(isScheduledWorkingDay(sat24Off, '2026-12-06')).toBe(false); // Sunday off

      const sat13Off = [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday:1st_3rd_off',
      ];
      expect(isScheduledWorkingDay(sat13Off, '2026-12-05')).toBe(false);
      expect(isScheduledWorkingDay(sat13Off, '2026-12-12')).toBe(true);
      expect(isScheduledWorkingDay(sat13Off, '2026-12-19')).toBe(false);
      expect(isScheduledWorkingDay(sat13Off, '2026-12-26')).toBe(true);

      const calc2ndSat = service.calculate({
        date: '2026-12-12',
        checkInTime: null,
        checkOutTime: null,
        schedule: { ...DEFAULT_WORK_SCHEDULE, workingDays: sat24Off },
        policy: FALLBACK_ATTENDANCE_POLICY,
      });
      expect(calc2ndSat.status).toBe('weekly_off');

      const calc1stSat = service.calculate({
        date: '2026-12-05',
        checkInTime: null,
        checkOutTime: null,
        schedule: { ...DEFAULT_WORK_SCHEDULE, workingDays: sat24Off },
        policy: FALLBACK_ATTENDANCE_POLICY,
      });
      expect(calc1stSat.status).toBe('absent');
    });
  });

  describe('Below-minimum hours action (audit ATT-01)', () => {
    // 09:00–11:00 = 2 h worked, below the 4 h half-day floor.
    const shortDay = (insufficientHoursAction: unknown) =>
      service.calculate({
        date: '2026-10-09',
        checkInTime: '09:00',
        checkOutTime: '11:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy: {
          ...FALLBACK_ATTENDANCE_POLICY,
          enableEarlyExitTracking: false,
          classificationRules: { insufficientHoursAction } as never,
        },
      });

    it('normalises the legacy and canonical values', () => {
      expect(normalizeInsufficientHoursAction('mark_absent')).toBe('absent');
      expect(normalizeInsufficientHoursAction('absent')).toBe('absent');
      expect(normalizeInsufficientHoursAction('half_day')).toBe('half_day');
      expect(normalizeInsufficientHoursAction('flag_exception')).toBe('flag_exception');
      expect(normalizeInsufficientHoursAction('mark_present')).toBeUndefined();
      expect(normalizeInsufficientHoursAction(undefined)).toBeUndefined();
    });

    it('marks the day absent for the settings UI value "mark_absent"', () => {
      const result = shortDay('mark_absent');
      expect(result.status).toBe('absent');
      expect(result.isPayrollReady).toBe(true);
    });

    it('marks the day absent for the API value "absent"', () => {
      expect(shortDay('absent').status).toBe('absent');
    });

    it('credits a half day for "half_day"', () => {
      expect(shortDay('half_day').status).toBe('half_day');
    });

    it('holds the day for HR review for "flag_exception"', () => {
      const result = shortDay('flag_exception');
      expect(result.status).toBe('half_day');
      expect(result.processingState).toBe('pending_review');
      expect(result.isPayrollReady).toBe(false);
    });

    it('keeps the built-in fallback when no action is configured', () => {
      const result = shortDay(undefined);
      expect(result.status).toBe('half_day');
      expect(result.processingState).toBe('finalized');
      expect(result.isPayrollReady).toBe(true);
    });
  });

  describe('Monthly Late & Early Policy Deductions', () => {
    it('enforces monthly grace cap (2x <=30m), hourly slabs (30-60m=1h, +30m=+1h), >4 lates half-day, and 1x 60m early permission', () => {
      const policy = {
        ...FALLBACK_ATTENDANCE_POLICY,
        gracePeriodMinutes: 30,
        penaltyRules: {
          enabled: true,
          lateMarksThreshold: 5, // > 4 times in a month
          penaltyUnit: 'half_day',
          monthlyGraceAllowanceCount: 2,
          hourlySlabDeduction: {
            enabled: true,
            thresholdMinutes: 30,
            firstSlabMinutes: 60,
            firstSlabPenaltyHours: 1,
            stepMinutes: 30,
            stepPenaltyHours: 1,
            standardDayHours: 8,
          },
          earlyDepartureAllowance: {
            enabled: true,
            maxOccurrencesPerMonth: 1,
            maxMinutesPerOccurrence: 60,
          },
        },
      };

      // Daily calculation preserves raw lateMinutes for 1..30m when monthlyGraceAllowanceCount > 0
      const withinGraceDay = service.calculate({
        date: '2026-12-01',
        checkInTime: '09:20', // 20 min late (within 30m grace)
        checkOutTime: '18:00',
        schedule: DEFAULT_WORK_SCHEDULE,
        policy,
      });
      expect(withinGraceDay.isLate).toBe(false);
      expect(withinGraceDay.lateMinutes).toBe(20);

      // Monthly evaluation:
      // - 2 grace days (15m, 25m) -> free
      // - 3rd 20m arrival -> exceeds 2x grace -> counts as effective late #1 (0h slab)
      // - 45m late -> effective late #2 + 1h slab (30-60m)
      // - 75m late -> effective late #3 + 2h slab (60m + 1x30m)
      // - 95m late -> effective late #4 + 3h slab (60m + 2x30m)
      // - 40m late -> effective late #5 (>4 lates -> 0.5 day) + 1h slab
      // - Early exits: 45m (covered by 1/month), 50m (unexcused #1)
      const monthly = service.calculateMonthlyPolicyPenalties(
        [
          { lateMinutes: 15, earlyMinutes: 0 },
          { lateMinutes: 25, earlyMinutes: 0 },
          { lateMinutes: 20, earlyMinutes: 0 },
          { lateMinutes: 45, earlyMinutes: 45 },
          { lateMinutes: 75, earlyMinutes: 50 },
          { lateMinutes: 95, earlyMinutes: 0 },
          { lateMinutes: 40, earlyMinutes: 0 },
        ],
        {
          gracePeriodMinutes: policy.gracePeriodMinutes,
          penaltyRules: policy.penaltyRules,
        },
      );

      expect(monthly.graceUsedCount).toBe(2);
      expect(monthly.effectiveLateMarksCount).toBe(5);
      expect(monthly.lateMarkPenaltyUnits).toBe(0.5);
      expect(monthly.hourlySlabPenaltyHours).toBe(7); // 1 + 2 + 3 + 1
      expect(monthly.hourlySlabPenaltyUnits).toBe(0.875); // 7 / 8
      expect(monthly.totalPenaltyUnits).toBe(1.375); // 0.5 + 0.875
      expect(monthly.earlyAllowanceUsedCount).toBe(1);
      expect(monthly.unexcusedEarlyExits).toBe(1);
    });
  });
});
