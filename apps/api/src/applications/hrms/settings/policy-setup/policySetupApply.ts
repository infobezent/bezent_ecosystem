import { BadRequestError, ConflictError } from '../../../../app/errors/AppError.js';
import type {
  SetupActor,
  SetupChanges,
  SetupScope,
  SetupValue,
} from '../../../../platform/ai/setup/aiSetup.js';
import { attendanceCompOffService } from '../../attendance/service/attendanceCompOff.service.js';
import { attendanceSettingsService } from '../../attendance/service/attendanceSettings.service.js';
import type {
  ClassificationRulesConfig,
  OnDutyRulesConfig,
  PenaltyRulesConfig,
} from '../../attendance/types/attendance.types.js';
import { leaveAccrualService } from '../../leave/service/leaveAccrual.service.js';
import { leaveDefaultsService } from '../../leave/service/leaveDefaults.service.js';
import { leaveGeneralSettingsService } from '../../leave/service/leaveGeneralSettings.service.js';
import { leavePoliciesRepository } from '../../leave/repository/leavePolicies.repository.js';
import { localDateInTimezone } from '../../leave/rules/leaveValidation.js';
import { leavePoliciesService } from '../../leave/service/leavePolicies.service.js';
import { leaveTypesService } from '../../leave/service/leaveTypes.service.js';
import type { LeavePolicyView } from '../../leave/types/leavePolicies.types.js';
import type {
  LeaveGeneralSettingsSnapshot,
  LeaveYearCycle,
} from '../../leave/types/settings.types.js';
import { recruitmentExtendedService } from '../../recruitment/service/recruitmentExtended.service.js';
import { shiftService } from '../../shifts/service/shift.service.js';
import {
  isSaturdayToken,
  parseWeeklyOffConfigFromWorkingDays,
  type SaturdayRule,
} from '../../shifts/utils/weeklyOff.js';
import { workforceSettingsService } from '../../workforce/service/workforceSettings.service.js';
import {
  validateUpdateOffboardingPolicy,
  validateUpdateProbationPolicy,
} from '../../workforce/validation/workforceSettings.schema.js';

type Apply = (
  scope: SetupScope,
  actor: SetupActor,
  changes: SetupChanges,
  date: string,
) => Promise<void>;

const CHANGE_REASON = 'Approved in a BEZENT AI settings plan';

/** One field of a value that has several, such as the parts of a deduction. */
export const part = (value: SetupValue | null | undefined, key: string) =>
  typeof value === 'object' && value !== null ? value[key] : undefined;

function dayBefore(date: string): string {
  return new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
}

function assertNoDraft(draft: { name: string } | undefined, kind: string): void {
  if (draft) {
    throw new ConflictError(
      `There is an unfinished ${kind} draft, "${draft.name}". Publish or remove it, then try again.`,
    );
  }
}

function assertNoneLater(later: { effectiveFrom: string } | undefined, kind: string): void {
  if (later) {
    throw new ConflictError(
      `Another ${kind} already starts on ${later.effectiveFrom}. Change that one on the settings page.`,
    );
  }
}

/** Runs every task, so one that fails does not stop the others, then reports the first failure. */
async function runAll(tasks: (() => Promise<unknown>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const task of tasks) {
    try {
      await task();
    } catch (err) {
      errors.push(err);
    }
  }
  if (errors.length > 0) throw errors[0];
}

/* ── Working hours ──────────────────────────────────────────────── */

const toMinutes = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};

export function minutesBetween(start: string, end: string): number {
  return (toMinutes(end) - toMinutes(start) + 1440) % 1440;
}

function addHours(start: string, hours: number): string {
  const at = (toMinutes(start) + Math.round(hours * 60)) % 1440;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

/**
 * The shift a policy's office hours describe: the only active one, or the
 * company's general shift. BEZENT AI does not choose between any others.
 */
export async function findOfficeShift({ tenantId, companyId }: SetupScope) {
  const { items } = await shiftService.listShifts(tenantId, companyId, { status: 'active' });
  if (items.length === 1) return items[0];
  const general = items.filter((s) => /^GEN(?:-|$)/i.test(s.code) || /^general\b/i.test(s.name));
  return general.length === 1 ? general[0] : undefined;
}

/** Custom Saturdays carry their week numbers, so an undo can restore them. */
export function saturdayRuleOf(shift: {
  workingDays: string[];
  weeklyOffConfig: Parameters<typeof parseWeeklyOffConfigFromWorkingDays>[1];
}): string {
  const config = parseWeeklyOffConfigFromWorkingDays(shift.workingDays, shift.weeklyOffConfig);
  return config.saturdayRule === 'custom'
    ? `custom:${(config.customSaturdayOffWeeks ?? []).join(',')}`
    : config.saturdayRule;
}

export const applyWorkingHours: Apply = async (scope, actor, changes) => {
  const shift = await findOfficeShift(scope);
  if (!shift) {
    throw new BadRequestError(
      'This company has several shifts and none is the general shift. Set the hours on the shifts page.',
    );
  }
  const update: Record<string, unknown> = {};
  if ('startTime' in changes || 'dayHours' in changes) {
    const start = String(changes.startTime ?? shift.startTime.slice(0, 5));
    const hours = Number(changes.dayHours ?? minutesBetween(shift.startTime, shift.endTime) / 60);
    update.startTime = start;
    update.endTime = addHours(start, hours);
  }
  if ('lunchMinutes' in changes) update.lunchMinutes = Number(changes.lunchMinutes);
  if ('breakMinutes' in changes) update.breakMinutes = Number(changes.breakMinutes);
  if (typeof changes.saturdayRule === 'string') {
    const [rule = '', weeks = ''] = changes.saturdayRule.split(':');
    const { sundayRule } = parseWeeklyOffConfigFromWorkingDays(
      shift.workingDays,
      shift.weeklyOffConfig,
    );
    const otherDays = shift.workingDays.filter((d) => !isSaturdayToken(d));
    update.workingDays = rule === 'all_off' ? otherDays : [...otherDays, 'Saturday'];
    update.weeklyOffConfig = {
      saturdayRule: rule as SaturdayRule,
      sundayRule,
      ...(rule === 'custom' ? { customSaturdayOffWeeks: weeks.split(',').map(Number) } : {}),
    };
  }
  await shiftService.updateShift(scope.tenantId, scope.companyId, shift.id, update, actor.userId);
};

/* ── Attendance policy ──────────────────────────────────────────── */

/** The part of a day each penalty takes. A unit left out takes none. */
const PENALTY_DAYS: Partial<Record<PenaltyRulesConfig['penaltyUnit'], number>> = {
  quarter_day: 0.25,
  half_day: 0.5,
  full_day: 1,
  loss_of_pay: 1,
};

/** What a policy deducts now. One switch covers both kinds, so each is read with it. */
export function readPenalties(rules: PenaltyRulesConfig | null | undefined) {
  const slab = rules?.hourlySlabDeduction;
  const early = rules?.earlyDepartureAllowance;
  const lateDays =
    rules?.enabled && !rules.warningOnly ? PENALTY_DAYS[rules.penaltyUnit] : undefined;
  return {
    graceTimes: rules?.monthlyGraceAllowanceCount ?? null,
    lateHourlyDeduction:
      rules?.enabled && slab?.enabled
        ? {
            afterMinutes: slab.thresholdMinutes,
            firstUpToMinutes: slab.firstSlabMinutes,
            firstHours: slab.firstSlabPenaltyHours,
            // No further deduction is stored as a step of zero hours.
            ...(slab.stepPenaltyHours > 0
              ? { stepMinutes: slab.stepMinutes, stepHours: slab.stepPenaltyHours }
              : {}),
          }
        : null,
    lateCountDeduction:
      rules && lateDays ? { times: rules.lateMarksThreshold, days: lateDays } : null,
    earlyDeparture: early?.enabled
      ? { minutes: early.maxMinutesPerOccurrence, times: early.maxOccurrencesPerMonth }
      : null,
  };
}

/** The policy's rules with the changes. Turning one deduction on never turns the other on. */
export function changePenalties(
  existing: PenaltyRulesConfig | null | undefined,
  changes: SetupChanges,
): PenaltyRulesConfig | null | undefined {
  const keys = ['graceTimes', 'lateHourlyDeduction', 'lateCountDeduction', 'earlyDeparture'];
  if (!keys.some((key) => key in changes)) return existing;

  const rules: PenaltyRulesConfig = {
    enabled: false,
    lateMarksThreshold: 3,
    penaltyUnit: 'half_day',
    period: 'calendar_month',
    ...existing,
  };
  if ('graceTimes' in changes) {
    rules.monthlyGraceAllowanceCount =
      changes.graceTimes === null ? null : Number(changes.graceTimes);
  }
  if ('earlyDeparture' in changes) {
    const early = changes.earlyDeparture;
    rules.earlyDepartureAllowance = early
      ? {
          enabled: true,
          maxMinutesPerOccurrence: Number(part(early, 'minutes')),
          maxOccurrencesPerMonth: Number(part(early, 'times')),
        }
      : null;
  }
  if (!('lateHourlyDeduction' in changes) && !('lateCountDeduction' in changes)) return rules;

  const now = readPenalties(existing);
  const warns = rules.enabled && !now.lateCountDeduction;
  let hourly = now.lateHourlyDeduction !== null;
  let counted = now.lateCountDeduction !== null;

  if ('lateHourlyDeduction' in changes) {
    const slab = changes.lateHourlyDeduction;
    hourly = Boolean(slab);
    if (slab) {
      rules.hourlySlabDeduction = {
        ...rules.hourlySlabDeduction,
        enabled: true,
        thresholdMinutes: Number(part(slab, 'afterMinutes')),
        firstSlabMinutes: Number(part(slab, 'firstUpToMinutes')),
        firstSlabPenaltyHours: Number(part(slab, 'firstHours')),
        stepMinutes: Number(part(slab, 'stepMinutes') ?? 60),
        stepPenaltyHours: Number(part(slab, 'stepHours') ?? 0),
      };
    }
  }
  if ('lateCountDeduction' in changes) {
    const late = changes.lateCountDeduction;
    if (late) {
      const days = part(late, 'days');
      const unit = (['quarter_day', 'half_day', 'full_day'] as const).find(
        (u) => PENALTY_DAYS[u] === days,
      );
      if (!unit) {
        throw new BadRequestError('Late arrivals can cost a quarter, half or full day only.');
      }
      // A policy that says "from the 5th time" means once, unless it already repeats.
      if (!counted) rules.isRepeating = false;
      rules.lateMarksThreshold = Number(part(late, 'times'));
      rules.penaltyUnit = unit;
    }
    counted = Boolean(late);
  }
  if (rules.hourlySlabDeduction) {
    rules.hourlySlabDeduction = { ...rules.hourlySlabDeduction, enabled: hourly };
  }
  rules.enabled = hourly || counted || warns;
  rules.warningOnly = rules.enabled && !counted;
  return rules;
}

/** Published policies stay as they are, so a change is a new version from the start date. */
export const applyAttendancePolicy: Apply = async (scope, actor, changes, date) => {
  const { tenantId, companyId } = scope;
  const { policy } = await attendanceSettingsService.resolveEffectivePolicy(
    tenantId,
    companyId,
    undefined,
    undefined,
    date,
  );
  const all = await attendanceSettingsService.listPolicies(tenantId, companyId, {
    scope: 'company',
  });
  const draft = all.find((p) => p.status === 'draft');
  assertNoDraft(draft && { name: draft.policyName }, 'attendance policy');
  assertNoneLater(
    all.find((p) => p.status === 'published' && p.effectiveFrom > date),
    'attendance policy',
  );

  const grace = 'graceMinutes' in changes ? Number(changes.graceMinutes) : undefined;
  const classification = policy.classificationRules as unknown as
    ClassificationRulesConfig | null | undefined;
  await attendanceSettingsService.createPolicy(
    tenantId,
    companyId,
    {
      policyName: policy.policyName,
      version: Math.max(...all.map((p) => p.version)) + 1,
      status: 'published',
      description: policy.description,
      scope: 'company',
      overridesPriority: policy.overridesPriority,
      captureMethods: policy.captureMethods,
      breakDeductionMethod: policy.breakDeductionMethod as 'scheduled' | 'actual' | 'none',
      enableLateTracking: policy.enableLateTracking,
      gracePeriodMinutes: grace ?? policy.gracePeriodMinutes,
      enableEarlyExitTracking: policy.enableEarlyExitTracking,
      halfDayThresholdHours: policy.halfDayThresholdHours,
      fullDayThresholdHours: policy.fullDayThresholdHours,
      missingPunchPolicy: policy.missingPunchPolicy as
        'mark_absent' | 'half_day' | 'flag_exception' | 'none',
      allowRegularization: policy.allowRegularization,
      regularizationCutoffDays: policy.regularizationCutoffDays,
      requiresApproval: policy.requiresApproval,
      effectiveFrom: date,
      penaltyRules: changePenalties(
        policy.penaltyRules as unknown as PenaltyRulesConfig | null | undefined,
        changes,
      ),
      odRules: policy.odRules as unknown as OnDutyRulesConfig | null | undefined,
      classificationRules:
        grace !== undefined && classification?.lateArrivalConfig?.graceMinutes !== undefined
          ? {
              ...classification,
              lateArrivalConfig: { ...classification.lateArrivalConfig, graceMinutes: grace },
            }
          : classification,
      changeReason: CHANGE_REASON,
    },
    actor.userId,
  );
};

export const applyAttendanceCorrections: Apply = async (scope, actor, changes) => {
  await attendanceSettingsService.updateRegularizationSettings(
    scope.tenantId,
    scope.companyId,
    { submissionWindowDays: Number(changes.regularizationDays) },
    actor.userId,
  );
};

/* ── Compensatory off ───────────────────────────────────────────── */

async function companyCompOffPolicies({ tenantId, companyId }: SetupScope) {
  const all = await attendanceCompOffService.listPolicies(tenantId, companyId);
  return all.filter((p) => p.scope === 'company' && !p.scopeId && p.isActive);
}

/** The company's published policy on a date, chosen as the comp-off calculation does. */
export async function compOffPolicyOn(scope: SetupScope, date: string) {
  return (await companyCompOffPolicies(scope))
    .filter(
      (p) =>
        p.status === 'published' &&
        p.effectiveFrom <= date &&
        (!p.effectiveTo || p.effectiveTo >= date),
    )
    .sort(
      (a, b) =>
        b.overridesPriority - a.overridesPriority ||
        b.effectiveFrom.localeCompare(a.effectiveFrom) ||
        b.version - a.version,
    )[0];
}

export const applyCompOff: Apply = async (scope, _actor, changes, date) => {
  const current = await compOffPolicyOn(scope, date);
  if (!current) {
    // Creating one would also decide who earns compensatory off, which nobody approved.
    throw new BadRequestError(
      'There is no compensatory off policy yet. Create one on the settings page first.',
    );
  }
  const all = await companyCompOffPolicies(scope);
  const draft = all.find((p) => p.status === 'draft');
  assertNoDraft(draft && { name: draft.policyName }, 'compensatory off');
  assertNoneLater(
    all.find((p) => p.status === 'published' && p.effectiveFrom > date),
    'compensatory off policy',
  );
  await attendanceCompOffService.createPolicy(scope.tenantId, scope.companyId, {
    ...current,
    version: Math.max(...all.map((p) => p.version)) + 1,
    effectiveFrom: date,
    validityDays: Number(changes.compOffValidityDays),
  });
};

/* ── Leave ──────────────────────────────────────────────────────── */

export const LEAVE_KINDS = [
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

type LeaveKind = (typeof LEAVE_KINDS)[number];

/** A new company gets its default leave types and policy first, as when the leave page opens. */
export async function listActiveLeaveTypes({ tenantId, companyId }: SetupScope) {
  await leaveDefaultsService.ensureDefaultLeaveSetup(tenantId, companyId);
  const { items } = await leaveTypesService.listLeaveTypes(tenantId, companyId, {
    status: 'active',
    limit: 100,
  });
  return items;
}

/** A company may have renamed a leave type or its code, so either one counts. */
export function leaveTypeFor<T extends { code: string; name: string }>(
  kindId: LeaveKind['id'],
  types: readonly T[],
): T | undefined {
  const kind = LEAVE_KINDS.find((k) => k.id === kindId)!;
  const named = new RegExp(`^${kind.name}\\b`, 'i');
  return (
    types.find((t) => (kind.codes as readonly string[]).includes(t.code)) ??
    types.find((t) => named.test(t.name))
  );
}

const leaveToday = async ({ tenantId, companyId }: SetupScope) =>
  localDateInTimezone(await leavePoliciesRepository.getCompanyTimezone(tenantId, companyId));

async function companyLeavePolicies({ tenantId, companyId }: SetupScope) {
  const { items } = await leavePoliciesService.listLeavePolicies(tenantId, companyId, {
    scope: 'company',
    limit: 100,
  });
  return items;
}

const inForce = (p: LeavePolicyView) => p.status === 'active' || p.status === 'scheduled';

export async function leavePolicyOn(scope: SetupScope, date: string) {
  return (await companyLeavePolicies(scope)).find(
    (p) => inForce(p) && p.effectiveFrom <= date && (!p.effectiveTo || p.effectiveTo >= date),
  );
}

/** Yearly days. The current policy ends the day before and a copy with the changes takes over. */
export const applyLeaveDays: Apply = async (scope, actor, changes, date) => {
  const { tenantId, companyId } = scope;
  const types = await listActiveLeaveTypes(scope);
  const policies = await companyLeavePolicies(scope);
  assertNoDraft(
    policies.find((p) => p.status === 'draft'),
    'leave policy',
  );
  assertNoneLater(
    policies.find((p) => inForce(p) && p.effectiveFrom > date),
    'leave policy',
  );
  const current = await leavePolicyOn(scope, date);

  const entitlements = new Map(
    (current?.entitlements ?? []).map(({ leaveTypeId, annualQuota, maxPerYearOverride }) => [
      leaveTypeId,
      { leaveTypeId, annualQuota, maxPerYearOverride },
    ]),
  );
  for (const kind of LEAVE_KINDS) {
    const quota = changes[`${kind.id}Days`];
    if (quota === undefined) continue;
    let type = leaveTypeFor(kind.id, types);
    if (quota === null) {
      if (type) entitlements.delete(type.id);
      continue;
    }
    type ??= await leaveTypesService.createLeaveType(tenantId, companyId, actor.userId, {
      name: kind.label,
      code: kind.codes[0],
      ...(kind.id === 'maternity'
        ? { category: 'statutory', genderEligibility: 'female' }
        : kind.id === 'paternity'
          ? { genderEligibility: 'male' }
          : {}),
    });
    const annualQuota = Number(quota);
    const limit =
      entitlements.get(type.id)?.maxPerYearOverride ??
      (type.maxPerYear === null ? null : Number(type.maxPerYear));
    entitlements.set(type.id, {
      leaveTypeId: type.id,
      annualQuota,
      // The approved days must not be stopped by an older, lower yearly limit.
      maxPerYearOverride:
        limit !== null && annualQuota > limit
          ? annualQuota
          : (entitlements.get(type.id)?.maxPerYearOverride ?? null),
    });
  }
  const next = [...entitlements.values()];

  // Nothing ran under it before this date, so there is no earlier version to keep.
  if (current && current.effectiveFrom === date) {
    await leavePoliciesService.updateLeavePolicy(tenantId, companyId, current.id, actor.userId, {
      entitlements: next,
    });
    return;
  }

  const baseName = (current?.name ?? 'Leave policy').replace(/ from \d{4}-\d{2}-\d{2}.*$/, '');
  const taken = new Set(policies.flatMap((p) => [p.name.toLowerCase(), p.code]));
  let name = '';
  let code = '';
  for (let n = 1; !name || taken.has(name.toLowerCase()) || taken.has(code); n++) {
    const suffix = n === 1 ? '' : `_${n}`;
    name = `${baseName.slice(0, 75)} from ${date}${suffix.replace('_', ' v')}`;
    code = `LP_${date.replaceAll('-', '')}${suffix}`;
  }
  // As a draft first: everything about it is checked before the current policy ends.
  const created = await leavePoliciesService.createLeavePolicy(tenantId, companyId, actor.userId, {
    name,
    code,
    description: current?.description ?? undefined,
    status: 'draft',
    scope: 'company',
    effectiveFrom: date,
    effectiveTo: current?.effectiveTo,
    priority: current?.priority,
    entitlements: next,
  });
  const setStatus = (id: string, status: 'active' | 'archived') =>
    leavePoliciesService.changeStatus(tenantId, companyId, id, actor.userId, status);
  const endCurrent = (effectiveTo: string | null) =>
    leavePoliciesService.updateLeavePolicy(tenantId, companyId, current!.id, actor.userId, {
      effectiveTo,
    });
  let reopen: (() => Promise<unknown>) | null = null;
  try {
    if (current && (await leaveToday(scope)) < date) {
      await endCurrent(dayBefore(date));
      reopen = () => endCurrent(current.effectiveTo);
    } else if (current) {
      // A policy cannot be given an end date in the past; archiving ends it now.
      await setStatus(current.id, 'archived');
    }
    await setStatus(created.id, 'active');
  } catch (err) {
    await reopen?.();
    await setStatus(created.id, 'archived');
    throw err;
  }
};

export const applyLeaveRules: Apply = async (scope, actor, changes, date) => {
  const { tenantId, companyId } = scope;
  const types = await listActiveLeaveTypes(scope);
  const typeFor = (kind: 'annual' | 'sick') => {
    const type = leaveTypeFor(kind, types);
    if (!type) {
      throw new BadRequestError(`There is no ${kind} leave type. Add it on the leave page first.`);
    }
    return type;
  };
  const tasks: (() => Promise<unknown>)[] = [];
  if ('annualInProbation' in changes) {
    tasks.push(async () =>
      leaveTypesService.updateLeaveType(tenantId, companyId, typeFor('annual').id, actor.userId, {
        allowedInProbation: changes.annualInProbation === true,
      }),
    );
  }
  if ('carryForwardDays' in changes) {
    const days = changes.carryForwardDays;
    tasks.push(async () =>
      leaveAccrualService.saveRule(
        tenantId,
        companyId,
        typeFor('annual').id,
        actor.userId,
        {
          carryForwardEnabled: days !== 0 && days !== null,
          maxCarryForwardDays: typeof days === 'number' && days > 0 ? days : null,
        },
        date,
      ),
    );
  }
  if ('certificateAfterDays' in changes) {
    tasks.push(async () =>
      leaveTypesService.updateLeaveType(
        tenantId,
        companyId,
        typeFor('sick').id,
        actor.userId,
        certificateRule(changes.certificateAfterDays ?? null),
      ),
    );
  }
  if ('daysOffInsideLeave' in changes) {
    tasks.push(() =>
      updateLeaveGeneralSettings(scope, actor, {
        dayCountingMethod:
          changes.daysOffInsideLeave === 'count' ? 'calendar_days' : 'working_days',
      }),
    );
  }
  await runAll(tasks);
};

/** Null, `optional`, 0 for always, or the days after which a certificate is needed. */
export function certificateValue(type: {
  documentRequirement: string;
  documentThresholdDays: number | null;
}): SetupValue | null {
  if (type.documentRequirement === 'mandatory_after_n_days') return type.documentThresholdDays;
  if (type.documentRequirement === 'mandatory') return 0;
  return type.documentRequirement === 'optional' ? 'optional' : null;
}

function certificateRule(value: SetupValue | null) {
  if (value === null) return { documentRequirement: 'none' as const };
  if (value === 'optional') return { documentRequirement: 'optional' as const };
  if (value === 0) return { documentRequirement: 'mandatory' as const };
  return {
    documentRequirement: 'mandatory_after_n_days' as const,
    documentThresholdDays: Number(value),
  };
}

/** Chosen dates carry their start date, so an undo can restore them. */
export const leaveYearValue = (settings: LeaveGeneralSettingsSnapshot): string =>
  settings.leaveYearCycle === 'custom'
    ? `custom:${settings.customYearStartDate ?? ''}`
    : settings.leaveYearCycle;

/** Fixed for good once the company has started using leave; the service refuses it then. */
export const applyLeaveYear: Apply = async (scope, actor, changes) => {
  const [cycle = '', start = ''] = String(changes.leaveYear).split(':');
  await updateLeaveGeneralSettings(scope, actor, {
    leaveYearCycle: cycle as LeaveYearCycle,
    customYearStartDate: start || null,
  });
};

async function updateLeaveGeneralSettings(
  scope: SetupScope,
  actor: SetupActor,
  change: Partial<LeaveGeneralSettingsSnapshot>,
): Promise<void> {
  const { tenantId, companyId } = scope;
  const save = async () => {
    const { settings, latestPublishedVersion, hasScheduledFutureVersion } =
      await leaveGeneralSettingsService.getSettings(tenantId, companyId);
    if (hasScheduledFutureVersion) {
      throw new ConflictError(
        'A change to the leave settings is already scheduled. Apply or cancel it on the leave page first.',
      );
    }
    await leaveGeneralSettingsService.updateSettings(
      tenantId,
      companyId,
      {
        leaveYearCycle: settings.leaveYearCycle,
        customYearStartDate: settings.customYearStartDate,
        goLiveDate: settings.goLiveDate,
        dayCountingMethod: settings.dayCountingMethod,
        balancePrecision: settings.balancePrecision,
        balanceRoundingRule: settings.balanceRoundingRule,
        maxBackdatedDays: settings.maxBackdatedDays,
        maxAdvanceBookingDays: settings.maxAdvanceBookingDays,
        ...change,
        changeReason: CHANGE_REASON,
        expectedCurrentVersionNumber:
          latestPublishedVersion?.versionNumber ?? settings.currentVersionNumber,
      },
      actor.userId,
    );
  };
  try {
    await save();
  } catch (err) {
    if (!(err instanceof ConflictError) || err.code !== 'DUPLICATE_EFFECTIVE_TIMESTAMP') throw err;
    // Versions are kept by the second, and a plan can save this twice within one.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await save();
  }
}

/* ── Probation, notice and hiring ───────────────────────────────── */

export const applyWorkforce: Apply = async ({ tenantId, companyId }, _actor, changes) => {
  const { defaultProbationDays, ...offboarding } = changes;
  const tasks: (() => Promise<unknown>)[] = [];
  if (defaultProbationDays !== undefined) {
    tasks.push(async () =>
      workforceSettingsService.updateProbationPolicy(
        tenantId,
        companyId,
        validateUpdateProbationPolicy({ defaultProbationDays }),
      ),
    );
  }
  if (Object.keys(offboarding).length > 0) {
    tasks.push(async () =>
      workforceSettingsService.updateOffboardingPolicy(
        tenantId,
        companyId,
        validateUpdateOffboardingPolicy(offboarding),
      ),
    );
  }
  await runAll(tasks);
};

export const applyHiring: Apply = async ({ tenantId, companyId }, actor, changes) => {
  await recruitmentExtendedService.updateSettings(tenantId, companyId, changes, actor);
};
