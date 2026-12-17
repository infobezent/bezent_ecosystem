import { describe, it, expect } from 'vitest';
import {
  normalizeWorkingDaysWithWeeklyOff,
  parseWeeklyOffConfigFromWorkingDays,
} from '../utils/weeklyOff.js';
import { validateCreateShift, validateUpdateShift } from '../validation/shift.schema.js';
import {
  isScheduledWorkingDay,
  AttendanceCalculationService,
} from '../../attendance/service/attendanceCalculation.service.js';
import { FALLBACK_ATTENDANCE_POLICY } from '../../attendance/service/attendancePolicy.service.js';
import { validateEmployeeRecordSection } from '../../employees/validation/employeeProfile.schema.js';

describe('Shift Weekly Off Configuration & Attendance Integration', () => {
  it('normalizes Working Days + 2nd & 4th Saturdays Off + Every Sunday Off', () => {
    const result = normalizeWorkingDaysWithWeeklyOff(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      { saturdayRule: '2nd_4th_off', sundayRule: 'every_off' },
    );
    expect(result.error).toBeUndefined();
    expect(result.workingDays).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:2nd_4th_off',
    ]);
    expect(result.weeklyOffConfig).toEqual({
      saturdayRule: '2nd_4th_off',
      sundayRule: 'every_off',
    });
  });

  it('prevents contradictory configuration when Saturday is excluded from Working Days', () => {
    const result = normalizeWorkingDaysWithWeeklyOff(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      { saturdayRule: '2nd_4th_off', sundayRule: 'every_off' },
    );
    expect(result.error).toContain('Saturday is excluded');
  });

  it('prevents contradictory configuration when Sunday is excluded from Working Days', () => {
    const result = normalizeWorkingDaysWithWeeklyOff(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      { saturdayRule: 'all_off', sundayRule: 'every_working' },
    );
    expect(result.error).toContain('Sunday is excluded');
  });

  it('validates custom Saturday off weeks in validateCreateShift and validateUpdateShift', () => {
    const created = validateCreateShift({
      name: 'Operations Shift',
      code: 'OPS-01',
      startTime: '09:00',
      endTime: '18:00',
      workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      weeklyOffConfig: {
        saturdayRule: 'custom',
        customSaturdayOffWeeks: [1, 5],
        sundayRule: 'every_off',
      },
    });
    expect(created.workingDays).toContain('Saturday:custom_off_1_5');
    expect(created.weeklyOffConfig).toEqual({
      saturdayRule: 'custom',
      customSaturdayOffWeeks: [1, 5],
      sundayRule: 'every_off',
    });

    const updated = validateUpdateShift({
      workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      weeklyOffConfig: {
        saturdayRule: '1st_3rd_off',
        sundayRule: 'every_working',
      },
    });
    expect(updated.workingDays).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:1st_3rd_off',
      'Sunday',
    ]);
  });

  it('parses WeeklyOffConfig back from workingDays tokens', () => {
    expect(
      parseWeeklyOffConfigFromWorkingDays([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday:custom_off_2_4',
      ]),
    ).toEqual({
      saturdayRule: 'custom',
      customSaturdayOffWeeks: [2, 4],
      sundayRule: 'every_off',
    });
  });

  it('dynamically computes 1st through 5th Saturday occurrences across a 5-Saturday month (May 2026)', () => {
    // May 2026 Saturdays: 2026-05-02 (1st), 09 (2nd), 16 (3rd), 23 (4th), 30 (5th)
    // May 2026 Sundays: 2026-05-03, 10, 17, 24, 31
    const sat24Off = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:2nd_4th_off',
    ];
    expect(isScheduledWorkingDay(sat24Off, '2026-05-02')).toBe(true); // 1st Sat
    expect(isScheduledWorkingDay(sat24Off, '2026-05-09')).toBe(false); // 2nd Sat
    expect(isScheduledWorkingDay(sat24Off, '2026-05-16')).toBe(true); // 3rd Sat
    expect(isScheduledWorkingDay(sat24Off, '2026-05-23')).toBe(false); // 4th Sat
    expect(isScheduledWorkingDay(sat24Off, '2026-05-30')).toBe(true); // 5th Sat
    expect(isScheduledWorkingDay(sat24Off, '2026-05-03')).toBe(false); // Sun Off

    const satCustomOff = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:custom_off_1_5',
      'Sunday',
    ];
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-02')).toBe(false); // 1st Sat Off
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-09')).toBe(true); // 2nd Sat Working
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-16')).toBe(true); // 3rd Sat Working
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-23')).toBe(true); // 4th Sat Working
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-30')).toBe(false); // 5th Sat Off
    expect(isScheduledWorkingDay(satCustomOff, '2026-05-03')).toBe(true); // Sun Working
  });

  it('marks recurring weekly-off Saturdays as weekly_off (never absent) in AttendanceCalculationService', () => {
    const calc = new AttendanceCalculationService();
    const result = calc.calculate({
      date: '2026-05-09', // 2nd Saturday of May 2026
      checkInTime: null,
      checkOutTime: null,
      isHoliday: false,
      isOnApprovedLeave: false,
      schedule: {
        workingDays: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday:2nd_4th_off',
        ],
        startTime: '09:00',
        endTime: '18:00',
        breakMinutes: 60,
        lunchMinutes: 30,
        timeZone: 'UTC',
        scheduleRef: 'General Shift',
      },
      policy: FALLBACK_ATTENDANCE_POLICY,
    });
    expect(result.status).toBe('weekly_off');
  });

  it('accepts shiftId and recurring Saturday tokens in employee workSchedule validation', () => {
    const validated = validateEmployeeRecordSection('workSchedule', {
      workingCalendar: null,
      workSchedule: 'Operations Shift',
      shiftId: 'shift_ops_01',
      workingDays: [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday:2nd_4th_off',
      ],
      startTime: '09:00',
      endTime: '18:00',
      breakMinutes: 60,
      lunchMinutes: 30,
      timeZone: 'Asia/Kolkata',
    });
    expect(validated.shiftId).toBe('shift_ops_01');
    expect(validated.workingDays).toContain('Saturday:2nd_4th_off');
  });
});
