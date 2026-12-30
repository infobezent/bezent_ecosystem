import type {
  SetupCatalog,
  SetupGroup,
  SetupSetting,
  SetupValue,
} from '../../../../platform/ai/setup/aiSetup.js';
import { attendanceSettingsService } from '../../attendance/service/attendanceSettings.service.js';
import type { PenaltyRulesConfig } from '../../attendance/types/attendance.types.js';
import { leaveAccrualService } from '../../leave/service/leaveAccrual.service.js';
import { leaveGeneralSettingsService } from '../../leave/service/leaveGeneralSettings.service.js';
import { recruitmentExtendedService } from '../../recruitment/service/recruitmentExtended.service.js';
import { workforceSettingsService } from '../../workforce/service/workforceSettings.service.js';
import * as save from './policySetupApply.js';
import { LEAVE_KINDS, part } from './policySetupApply.js';
import * as read from './policySetupReaders.js';

const SETTINGS_PAGE = '/hrms/settings';

const unit =
  (one: string, many = `${one}s`) =>
  (value: SetupValue) =>
    `${String(value)} ${value === 1 ? one : many}`;
const days = unit('day');
const minutes = unit('minute');
const SATURDAY_TEXT: Record<string, string> = {
  all_working: 'Every Saturday is a working day',
  all_off: 'Every Saturday off',
  '1st_3rd_off': '1st and 3rd Saturdays off',
  '2nd_4th_off': '2nd and 4th Saturdays off',
};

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
      question: { text: 'What time does the working day start?', answer: { type: 'time' } },
    },
    {
      id: 'dayHours',
      label: 'Hours a day, breaks included',
      read: read.readHoursWithBreaks,
      describe: unit('hour'),
      question: {
        text: 'How many hours is the working day, breaks included?',
        answer: { type: 'number', min: 1, max: 23 },
      },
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
      describe: (value) =>
        SATURDAY_TEXT[String(value)] ??
        `Saturdays ${String(value).slice('custom:'.length).replaceAll(',', ', ')} of the month off`,
      question: {
        text: 'Which Saturdays are off?',
        options: ['all_off', '2nd_4th_off', '1st_3rd_off', 'all_working'].map((value) => ({
          value,
          label: SATURDAY_TEXT[value]!,
        })),
      },
    },
  ],
  async describeTarget(scope) {
    const shift = await save.findOfficeShift(scope);
    return shift ? shift.name : 'No general shift found, so these need the shifts page.';
  },
  async readCurrent(scope) {
    const shift = await save.findOfficeShift(scope);
    if (!shift) return {};
    return {
      startTime: shift.startTime.slice(0, 5),
      dayHours: save.minutesBetween(shift.startTime, shift.endTime) / 60,
      lunchMinutes: shift.lunchMinutes,
      breakMinutes: shift.breakMinutes,
      saturdayRule: save.saturdayRuleOf(shift),
    };
  },
  apply: save.applyWorkingHours,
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
      question: {
        text: 'How many minutes late may someone arrive without a penalty?',
        answer: { type: 'number', min: 0, max: 240 },
      },
    },
    {
      id: 'graceTimes',
      label: 'Late arrivals allowed a month',
      read: read.readGraceTimesPerMonth,
      describe: unit('time'),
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
  ],
  async readCurrent({ tenantId, companyId }, date) {
    const { policy } = await attendanceSettingsService.resolveEffectivePolicy(
      tenantId,
      companyId,
      undefined,
      undefined,
      date,
    );
    return {
      graceMinutes: policy.gracePeriodMinutes,
      ...save.readPenalties(policy.penaltyRules as unknown as PenaltyRulesConfig | null),
    };
  },
  apply: save.applyAttendancePolicy,
};

const attendanceCorrections: SetupGroup = {
  id: 'attendance_corrections',
  label: 'Attendance corrections',
  pagePath: `${SETTINGS_PAGE}?module=attendance&tab=regularization`,
  anyPermission: ['hrms.settings.manage'],
  applies: 'at_once',
  settings: [
    {
      id: 'regularizationDays',
      label: 'Days to correct attendance',
      read: read.readAttendanceSetting('regularizationWindowDays'),
      describe: days,
      question: {
        text: 'Within how many days may an employee correct a missed punch?',
        answer: { type: 'number', min: 1, max: 365 },
      },
    },
  ],
  async readCurrent({ tenantId, companyId }) {
    const settings = await attendanceSettingsService.getRegularizationSettings(tenantId, companyId);
    return { regularizationDays: settings.submissionWindowDays };
  },
  apply: save.applyAttendanceCorrections,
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
  async readCurrent(scope, date) {
    return { compOffValidityDays: (await save.compOffPolicyOn(scope, date))?.validityDays };
  },
  apply: save.applyCompOff,
};

const leaveDays = (kind: (typeof LEAVE_KINDS)[number]): SetupSetting => ({
  id: `${kind.id}Days`,
  label: `${kind.label} a year`,
  read: read.readLeaveDays(kind.name),
  describe: days,
  ...(kind.id === 'annual' || kind.id === 'maternity'
    ? {
        question: {
          text: `How many days of ${kind.label.toLowerCase()} does an employee get?`,
          answer: { type: 'number', min: 0, max: 365 },
        },
      }
    : {}),
});

const leave: SetupGroup = {
  id: 'leave',
  label: 'Leave days',
  pagePath: `${SETTINGS_PAGE}?module=leave`,
  anyPermission: ['hrms.leave.settings.manage'],
  applies: 'from_a_date',
  settings: LEAVE_KINDS.map(leaveDays),
  async readCurrent(scope, date) {
    const types = await save.listActiveLeaveTypes(scope);
    const policy = await save.leavePolicyOn(scope, date);
    return Object.fromEntries(
      LEAVE_KINDS.map(({ id }) => {
        const type = save.leaveTypeFor(id, types);
        return [
          `${id}Days`,
          policy?.entitlements.find((e) => e.leaveTypeId === type?.id)?.annualQuota,
        ];
      }),
    );
  },
  apply: save.applyLeaveDays,
};

const leaveYear: SetupGroup = {
  id: 'leave_year',
  label: 'Leave year',
  pagePath: `${SETTINGS_PAGE}?module=leave`,
  anyPermission: ['hrms.leave.settings.manage'],
  applies: 'at_once',
  settings: [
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
  ],
  async readCurrent({ tenantId, companyId }) {
    const { settings } = await leaveGeneralSettingsService.getSettings(tenantId, companyId);
    return { leaveYear: save.leaveYearValue(settings) };
  },
  apply: save.applyLeaveYear,
};

const leaveRules: SetupGroup = {
  id: 'leave_rules',
  label: 'Leave rules',
  pagePath: `${SETTINGS_PAGE}?module=leave`,
  anyPermission: ['hrms.leave.settings.manage'],
  applies: 'at_once',
  settings: [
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
      describe: (value) => (value === 'no_limit' ? 'All unused days' : days(value)),
      question: {
        text: 'How many unused days of annual leave carry over? Enter 0 for none.',
        answer: { type: 'number', min: 0, max: 365 },
      },
    },
    {
      id: 'certificateAfterDays',
      label: 'Medical certificate needed after',
      read: read.readCertificateDays,
      describe: (value) =>
        value === 'optional' ? 'Optional' : value === 0 ? 'Always needed' : days(value),
      question: {
        text: 'After how many days of sick leave is a medical certificate needed?',
        answer: { type: 'number', min: 1, max: 365 },
      },
    },
    {
      id: 'daysOffInsideLeave',
      label: 'Weekly offs and holidays inside a leave',
      describe: (value) => (value === 'count' ? 'Every day counts' : 'Only working days count'),
      question: {
        text: 'Someone is on leave from Friday to Monday. Do the days off in between use up leave?',
        options: [
          { value: 'exclude', label: 'No, only working days count' },
          { value: 'count', label: 'Yes, every day counts' },
        ],
      },
    },
  ],
  async readCurrent(scope, date) {
    const { tenantId, companyId } = scope;
    const [types, { settings }] = await Promise.all([
      save.listActiveLeaveTypes(scope),
      leaveGeneralSettingsService.getSettings(tenantId, companyId),
    ]);
    const annual = save.leaveTypeFor('annual', types);
    const sick = save.leaveTypeFor('sick', types);
    const carry = annual && (await leaveAccrualService.ruleFor(annual.id, date));
    return {
      annualInProbation: annual?.allowedInProbation,
      carryForwardDays:
        carry && (carry.carryForwardEnabled ? (carry.maxCarryForwardDays ?? 'no_limit') : 0),
      certificateAfterDays: sick && save.certificateValue(sick),
      daysOffInsideLeave: settings.dayCountingMethod === 'calendar_days' ? 'count' : 'exclude',
    };
  },
  apply: save.applyLeaveRules,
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
      question: {
        text: 'How many days is probation?',
        answer: { type: 'number', min: 0, max: 365 },
      },
    },
    {
      id: 'confirmedNoticeDays',
      label: 'Notice after confirmation',
      read: read.readNoticeDays,
      describe: days,
      question: {
        text: 'How many days of notice does a confirmed employee give?',
        answer: { type: 'number', min: 0, max: 365 },
      },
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
  apply: save.applyWorkforce,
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
  apply: save.applyHiring,
};

/** What HRMS lets BEZENT AI plan from a company's policies (ADR-033). */
export const hrmsSetupCatalog: SetupCatalog = {
  groups: [
    workingHours,
    attendancePolicy,
    attendanceCorrections,
    compOff,
    leave,
    // Before the leave rules: saving those can start leave, which fixes the leave year.
    leaveYear,
    leaveRules,
    workforce,
    hiring,
  ],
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
