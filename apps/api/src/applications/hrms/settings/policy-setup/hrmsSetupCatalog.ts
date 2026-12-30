import type {
  SetupCatalog,
  SetupGroup,
  SetupSetting,
  SetupValue,
} from '../../../../platform/ai/setup/aiSetup.js';
import { attendanceCompOffService } from '../../attendance/service/attendanceCompOff.service.js';
import { attendanceSettingsService } from '../../attendance/service/attendanceSettings.service.js';
import { leaveGeneralSettingsService } from '../../leave/service/leaveGeneralSettings.service.js';
import { leavePoliciesService } from '../../leave/service/leavePolicies.service.js';
import { leaveTypesService } from '../../leave/service/leaveTypes.service.js';
import { recruitmentExtendedService } from '../../recruitment/service/recruitmentExtended.service.js';
import { shiftService } from '../../shifts/service/shift.service.js';
import { workforceSettingsService } from '../../workforce/service/workforceSettings.service.js';
import type { PenaltyRulesConfig } from '../../attendance/types/attendance.types.js';
import * as read from './policySetupReaders.js';

const SETTINGS_PAGE = '/hrms/settings';

const unit =
  (one: string, many = `${one}s`) =>
  (value: SetupValue) =>
    `${String(value)} ${value === 1 ? one : many}`;
const days = unit('day');
const minutes = unit('minute');
const part = (value: SetupValue, key: string) =>
  typeof value === 'object' ? value[key] : undefined;

const SATURDAY_TEXT: Record<string, string> = {
  all_working: 'Every Saturday is a working day',
  all_off: 'Every Saturday off',
  '1st_3rd_off': '1st and 3rd Saturdays off',
  '2nd_4th_off': '2nd and 4th Saturdays off',
  custom: 'Chosen Saturdays off',
};

function minutesBetween(start: string, end: string): number {
  const at = (time: string) => {
    const [h = 0, m = 0] = time.split(':').map(Number);
    return h * 60 + m;
  };
  return (at(end) - at(start) + 1440) % 1440;
}

const workingHours: SetupGroup = {
  id: 'working_hours',
  label: 'Working hours',
  pagePath: `${SETTINGS_PAGE}?module=attendance&tab=shifts`,
  anyPermission: ['hrms.shifts.manage'],
  applies: 'at_once',
  settings: [
    {
      id: 'startTime',
      label: 'Start time',
      read: read.readStartTime,
      question: { text: 'What time does the working day start?' },
    },
    {
      id: 'dayHours',
      label: 'Hours a day, breaks included',
      read: read.readHoursWithBreaks,
      describe: unit('hour'),
      question: { text: 'How many hours is the working day, breaks included?' },
    },
    {
      id: 'lunchMinutes',
      label: 'Lunch break',
      read: read.readLunchMinutes,
      describe: minutes,
    },
    {
      id: 'breakMinutes',
      label: 'Short breaks in total',
      read: read.readShortBreakMinutes,
      describe: minutes,
    },
    {
      id: 'saturdayRule',
      label: 'Saturdays',
      read: read.readSaturdays,
      describe: (value) => SATURDAY_TEXT[String(value)] ?? String(value),
      question: {
        text: 'Which Saturdays are off?',
        options: ['all_off', '2nd_4th_off', '1st_3rd_off', 'all_working'].map((value) => ({
          value,
          label: SATURDAY_TEXT[value]!,
        })),
      },
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const { items } = await shiftService.listShifts(tenantId, companyId, { status: 'active' });
    // With several shifts there is no single value to compare with.
    const shift = items.length === 1 ? items[0] : undefined;
    if (!shift) return {};
    return {
      startTime: shift.startTime.slice(0, 5),
      dayHours: minutesBetween(shift.startTime, shift.endTime) / 60,
      lunchMinutes: shift.lunchMinutes,
      breakMinutes: shift.breakMinutes,
      saturdayRule: shift.weeklyOffConfig?.saturdayRule,
    };
  },
};

const attendancePolicy: SetupGroup = {
  id: 'attendance_policy',
  label: 'Attendance policy',
  pagePath: `${SETTINGS_PAGE}?module=attendance&tab=policies`,
  anyPermission: ['hrms.settings.manage'],
  applies: 'from_a_date',
  settings: [
    {
      id: 'graceMinutes',
      label: 'Late arrival allowed',
      read: read.readGraceMinutes,
      describe: minutes,
      question: { text: 'How many minutes late may someone arrive without a penalty?' },
    },
    {
      id: 'graceTimes',
      label: 'Late arrivals allowed a month',
      read: read.readGraceTimesPerMonth,
      describe: unit('time'),
    },
    {
      id: 'lateAfterAllowance',
      label: 'Late again after the monthly allowance',
      affectsPay: true,
      asksOnlyWith: 'graceTimes',
      question: {
        text: 'The allowance is used up and someone is a few minutes late again. What happens?',
        options: [
          { value: 'none', label: 'Mark late, no deduction' },
          { value: 'one_hour', label: "Deduct one hour's pay" },
        ],
      },
    },
    {
      id: 'lateHourlyDeduction',
      label: 'Pay deducted for a long late arrival',
      affectsPay: true,
      read: read.readLateHourlyDeduction,
      describe: (value) => {
        const base = `${String(part(value, 'firstHours'))} hour's pay when ${String(part(value, 'afterMinutes'))} to ${String(part(value, 'firstUpToMinutes'))} minutes late`;
        return part(value, 'stepMinutes')
          ? `${base}, then ${String(part(value, 'stepHours'))} hour's pay for each further ${String(part(value, 'stepMinutes'))} minutes`
          : base;
      },
    },
    {
      id: 'lateCountDeduction',
      label: 'Pay deducted for being late often',
      affectsPay: true,
      read: read.readLateCountDeduction,
      describe: (value) =>
        `${part(value, 'days') === 0.5 ? "Half a day's" : `${String(part(value, 'days'))} day's`} pay from the ${String(part(value, 'times'))}th late arrival in a month`,
    },
    {
      id: 'earlyDeparture',
      label: 'Leaving early with permission',
      read: read.readEarlyDeparture,
      describe: (value) =>
        `Up to ${minutes(part(value, 'minutes') ?? 0)}, ${unit('time')(part(value, 'times') ?? 0)} a month`,
    },
    {
      id: 'regularizationDays',
      label: 'Days to correct attendance',
      read: read.readAttendanceSetting('regularizationWindowDays'),
      describe: days,
      question: { text: 'Within how many days may an employee correct a missed punch?' },
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const { policy } = await attendanceSettingsService.resolveEffectivePolicy(tenantId, companyId);
    const penalty = policy.penaltyRules as PenaltyRulesConfig | null;
    const slab = penalty?.hourlySlabDeduction;
    const early = penalty?.earlyDepartureAllowance;
    const unitDays = { quarter_day: 0.25, half_day: 0.5, full_day: 1 } as Record<string, number>;
    const lateDays = penalty?.enabled ? unitDays[penalty.penaltyUnit] : undefined;
    return {
      graceMinutes: policy.gracePeriodMinutes,
      graceTimes: penalty?.monthlyGraceAllowanceCount,
      lateHourlyDeduction: slab?.enabled
        ? {
            afterMinutes: slab.thresholdMinutes,
            firstUpToMinutes: slab.firstSlabMinutes,
            firstHours: slab.firstSlabPenaltyHours,
            stepMinutes: slab.stepMinutes,
            stepHours: slab.stepPenaltyHours,
          }
        : null,
      lateCountDeduction:
        penalty && lateDays ? { times: penalty.lateMarksThreshold, days: lateDays } : null,
      earlyDeparture: early?.enabled
        ? { minutes: early.maxMinutesPerOccurrence, times: early.maxOccurrencesPerMonth }
        : null,
      regularizationDays: policy.regularizationCutoffDays,
    };
  },
};

const compOff: SetupGroup = {
  id: 'comp_off',
  label: 'Compensatory off',
  pagePath: `${SETTINGS_PAGE}?module=attendance&tab=overtime_compoff`,
  anyPermission: ['hrms.attendance.policy_manage'],
  applies: 'from_a_date',
  settings: [
    {
      id: 'compOffValidityDays',
      label: 'Use a compensatory off within',
      read: read.readCompOffDays,
      describe: days,
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const policies = await attendanceCompOffService.listPolicies(tenantId, companyId, 'published');
    return { compOffValidityDays: policies.find((p) => p.scope === 'company')?.validityDays };
  },
};

const LEAVE_KINDS = [
  {
    id: 'annual',
    label: 'Annual leave',
    name: '(?:annual|earned|privilege)',
    codes: ['AL', 'EL', 'PL'],
  },
  { id: 'casual', label: 'Casual leave', name: 'casual', codes: ['CL'] },
  { id: 'sick', label: 'Sick leave', name: '(?:sick|medical)', codes: ['SL'] },
  { id: 'maternity', label: 'Maternity leave', name: 'maternity', codes: ['ML', 'MAT'] },
  { id: 'paternity', label: 'Paternity leave', name: 'paternity', codes: ['PTL', 'PAT'] },
] as const;

const leaveDays = (kind: (typeof LEAVE_KINDS)[number]): SetupSetting => ({
  id: `${kind.id}Days`,
  label: `${kind.label} a year`,
  read: read.readLeaveDays(kind.name),
  describe: days,
  ...(kind.id === 'annual' || kind.id === 'maternity'
    ? { question: { text: `How many days of ${kind.label.toLowerCase()} does an employee get?` } }
    : {}),
});

const leave: SetupGroup = {
  id: 'leave',
  label: 'Leave',
  pagePath: `${SETTINGS_PAGE}?module=leave`,
  anyPermission: ['hrms.leave.settings.manage'],
  applies: 'from_a_date',
  settings: [
    ...LEAVE_KINDS.map(leaveDays),
    {
      id: 'leaveYear',
      label: 'Leave year',
      read: read.readLeaveYear,
      describe: (value) =>
        value === 'calendar_year'
          ? 'January to December'
          : value === 'financial_year'
            ? 'April to March'
            : 'Chosen dates',
    },
    {
      id: 'annualInProbation',
      label: 'Annual leave during probation',
      read: read.readLeaveInProbation,
      describe: (value) => (value ? 'Allowed' : 'Not allowed'),
    },
    {
      id: 'carryForwardDays',
      label: 'Unused annual leave carried to next year',
      read: read.readCarryForward,
      describe: days,
      question: { text: 'How many unused days of annual leave carry over? Enter 0 for none.' },
    },
    {
      id: 'certificateAfterDays',
      label: 'Medical certificate needed after',
      read: read.readCertificateDays,
      describe: days,
      question: { text: 'After how many days of sick leave is a medical certificate needed?' },
    },
    {
      id: 'daysOffInsideLeave',
      label: 'Weekly offs and holidays inside a leave',
      question: {
        text: 'Someone is on leave from Friday to Monday. Do the days off in between use up leave?',
        options: [
          { value: 'exclude', label: 'No, only working days count' },
          { value: 'count', label: 'Yes, every day counts' },
        ],
      },
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const [{ items: types }, { items: policies }, { settings }] = await Promise.all([
      leaveTypesService.listLeaveTypes(tenantId, companyId, { status: 'active', limit: 100 }),
      leavePoliciesService.listLeavePolicies(tenantId, companyId, {
        status: 'active',
        scope: 'company',
        limit: 100,
      }),
      leaveGeneralSettingsService.getSettings(tenantId, companyId),
    ]);
    const entitlements = policies.length === 1 ? (policies[0]?.entitlements ?? []) : [];
    const typeOf = (codes: readonly string[]) => types.find((t) => codes.includes(t.code));
    const annual = typeOf(LEAVE_KINDS[0].codes);
    const current: Record<string, SetupValue | null | undefined> = {
      leaveYear: settings.leaveYearCycle,
      annualInProbation: annual?.allowedInProbation,
    };
    for (const kind of LEAVE_KINDS) {
      const type = typeOf(kind.codes);
      current[`${kind.id}Days`] = entitlements.find((e) => e.leaveTypeId === type?.id)?.annualQuota;
    }
    return current;
  },
};

const workforce: SetupGroup = {
  id: 'workforce',
  label: 'Probation and notice',
  pagePath: `${SETTINGS_PAGE}?module=workforce`,
  anyPermission: ['hrms.settings.manage', 'hrms.workforce.manage'],
  applies: 'at_once',
  settings: [
    {
      id: 'defaultProbationDays',
      label: 'Probation',
      read: read.readProbationDays,
      describe: days,
      question: { text: 'How many days is probation?' },
    },
    {
      id: 'confirmedNoticeDays',
      label: 'Notice after confirmation',
      read: read.readNoticeDays,
      describe: days,
      question: { text: 'How many days of notice does a confirmed employee give?' },
    },
    {
      id: 'allowNoticeBuyout',
      label: 'Pay instead of serving notice',
      affectsPay: true,
      read: read.readNoticeBuyout,
      describe: (value) => (value ? 'Allowed' : 'Not allowed'),
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const [probation, offboarding] = await Promise.all([
      workforceSettingsService.getProbationPolicy(tenantId, companyId),
      workforceSettingsService.getOffboardingPolicy(tenantId, companyId),
    ]);
    return {
      defaultProbationDays: probation.defaultProbationDays,
      confirmedNoticeDays: offboarding.confirmedNoticeDays,
      allowNoticeBuyout: offboarding.allowNoticeBuyout,
    };
  },
};

const HIRING_SETTINGS = [
  { id: 'requisitionSlaDays', label: 'Fill an approved position within', describe: days },
  { id: 'interviewFeedbackSlaHours', label: 'Interview feedback within', describe: unit('hour') },
  { id: 'offerValidityDays', label: 'Offer stays open for', describe: days },
  {
    id: 'assessmentPassScorePct',
    label: 'Assessment pass score',
    describe: (value: SetupValue) => `${String(value)}%`,
  },
  { id: 'reapplicationCooldownDays', label: 'Wait before applying again', describe: days },
] as const;

const hiring: SetupGroup = {
  id: 'hiring',
  label: 'Hiring',
  pagePath: `${SETTINGS_PAGE}?module=hiring`,
  anyPermission: ['hrms.recruitment.settings_manage'],
  applies: 'at_once',
  settings: HIRING_SETTINGS.map((s) => ({ ...s, read: read.readHiringSetting(s.id) })),
  async readCurrent({ tenantId, companyId }) {
    const settings = await recruitmentExtendedService.getSettings(tenantId, companyId);
    return Object.fromEntries(HIRING_SETTINGS.map(({ id }) => [id, settings[id]]));
  },
};

/** What HRMS lets BEZENT AI plan from a company's policies (ADR-033). */
export const hrmsSetupCatalog: SetupCatalog = {
  groups: [workingHours, attendancePolicy, compOff, leave, workforce, hiring],
  unsupported: [
    {
      label: 'Travel and expense claims',
      matches: /(?:travel|expense)\s+claims?|night\s+travel|lodging/,
    },
    {
      label: 'Salary payment date',
      matches: /(?:salary|salaries)[^.]{0,60}(?:working\s+)?day\s+of\s+(?:the|each|every)/,
    },
    {
      label: 'Incentives and commission',
      matches: /\bincentives?\b[^.]{0,60}\d|\d[\d,.]*\s*%?[^.]{0,20}\bincentive/,
    },
    { label: 'Referral reward', matches: /referral\s+(?:reward|bonus)/ },
    { label: 'Attendance reward', matches: /attendance\s+(?:reward|bonus)/ },
  ],
};
