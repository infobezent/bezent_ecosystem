import { describe, expect, it } from 'vitest';
import type { PenaltyRulesConfig } from '../../../attendance/types/attendance.types.js';
import { AttendanceCalculationService } from '../../../attendance/service/attendanceCalculation.service.js';
import { changePenalties, readPenalties } from '../policySetupApply.js';

const HOURLY = {
  afterMinutes: 20,
  firstUpToMinutes: 60,
  firstHours: 1,
  stepMinutes: 30,
  stepHours: 1,
};
const COUNTED = { times: 5, days: 0.5 };
const base: PenaltyRulesConfig = {
  enabled: true,
  lateMarksThreshold: 3,
  penaltyUnit: 'half_day',
  period: 'payroll_period',
  isRepeating: true,
};

/** What payroll would deduct for days with these late minutes. */
const deducted = (rules: PenaltyRulesConfig | null | undefined, late: number[]) => {
  const { lateMarkPenaltyUnits, hourlySlabPenaltyHours } =
    new AttendanceCalculationService().calculateMonthlyPolicyPenalties(
      late.map((lateMinutes) => ({ lateMinutes, earlyMinutes: 0 })),
      { gracePeriodMinutes: 20, penaltyRules: rules },
    );
  return { days: lateMarkPenaltyUnits, hours: hourlySlabPenaltyHours };
};

describe('late deductions from a policy', () => {
  it('turning one deduction on does not turn the other on', () => {
    const hourly = changePenalties(null, { lateHourlyDeduction: HOURLY });
    expect(readPenalties(hourly)).toMatchObject({
      lateHourlyDeduction: HOURLY,
      lateCountDeduction: null,
    });
    expect(deducted(hourly, [45, 45, 45, 45, 80])).toEqual({ days: 0, hours: 6 });

    const switchedOff = {
      ...base,
      enabled: false,
      hourlySlabDeduction: { ...hourly!.hourlySlabDeduction!, enabled: true },
    };
    const counted = changePenalties(switchedOff, { lateCountDeduction: COUNTED });
    expect(readPenalties(counted)).toMatchObject({
      lateHourlyDeduction: null,
      lateCountDeduction: COUNTED,
    });
    expect(deducted(counted, [45, 45, 45, 45])).toEqual({ days: 0, hours: 0 });
    expect(deducted(counted, Array(10).fill(45) as number[])).toEqual({ days: 0.5, hours: 0 });
  });

  it('keeps the rest of the rules, and undoing gives back the old ones', () => {
    const changed = changePenalties(base, {
      graceTimes: 2,
      lateHourlyDeduction: { afterMinutes: 30, firstUpToMinutes: 60, firstHours: 2 },
      lateCountDeduction: COUNTED,
      earlyDeparture: { minutes: 60, times: 1 },
    });
    expect(changed).toMatchObject({ period: 'payroll_period', isRepeating: true });
    expect(readPenalties(changed)).toEqual({
      graceTimes: 2,
      lateHourlyDeduction: { afterMinutes: 30, firstUpToMinutes: 60, firstHours: 2 },
      lateCountDeduction: COUNTED,
      earlyDeparture: { minutes: 60, times: 1 },
    });
    expect(readPenalties(changePenalties(changed, readPenalties(base)))).toEqual(
      readPenalties(base),
    );
  });

  it('leaves rules that nothing changes, and refuses a part of a day it cannot deduct', () => {
    expect(changePenalties(base, { graceMinutes: 10 })).toBe(base);
    expect(changePenalties(null, {})).toBeNull();
    const warning = { ...base, warningOnly: true };
    expect(changePenalties(warning, { graceTimes: 2 })).toMatchObject({
      enabled: true,
      warningOnly: true,
    });
    expect(() => changePenalties(base, { lateCountDeduction: { times: 3, days: 2 } })).toThrow(
      'quarter, half or full day',
    );
  });
});
