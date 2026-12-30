import {
  AttendanceSettingsRepository,
  attendanceSettingsRepository,
} from '../repository/attendanceSettings.repository.js';
import { AttendanceRepository, attendanceRepository } from '../repository/attendance.repository.js';
import {
  attendanceCalculationService,
  normalizeInsufficientHoursAction,
} from './attendanceCalculation.service.js';
import { DEFAULT_DEVICE_PORT, probeTcp } from './attendanceDeviceProbe.js';
import {
  computePeriodBounds,
  daysBetweenInclusive,
  periodCodeForDate,
  periodCodesUpTo,
} from './attendancePeriodCalendar.js';
import {
  attendancePayrollDaysService,
  type AttendancePayrollDaysService,
} from './attendancePayrollDays.service.js';
import { attendanceMonthlySummaryService } from './attendanceMonthlySummary.service.js';
import { attendanceMonthlySummaryRepository } from '../repository/attendanceMonthlySummary.repository.js';
import type {
  AttendancePolicy,
  AttendanceGeneralSettingsWithV1,
  AttendanceRegularizationSettings,
  AttendanceDevice,
  AttendanceImportBatch,
  AttendanceSecuritySettingsWithRemote,
  EmployeeRegisteredDeviceRecord,
  AttendancePayrollSettings,
  AttendancePeriod,
  AttendancePayrollHandoverBatch,
  AttendanceSettingsAuditLog,
  GeneralSettingsInput,
  UpdateAttendancePolicyInput,
  RegularizationSettingsInput,
  DeviceInput,
  SecuritySettingsInput,
  PayrollSettingsInput,
  SettingsAuditFilter,
  PenaltyRulesConfig,
  OnDutyRulesConfig,
  ClassificationRulesConfig,
  EffectivePolicyResolution,
  PublishPolicyInput,
  CompanyShiftTemplate,
  ShiftRosterSettings,
  UpdateShiftRosterSettingsInput,
  CreateShiftInput,
  UpdateShiftInput,
} from '../types/attendance.types.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../../../app/errors/AppError.js';
import { normalizeWorkingDaysWithWeeklyOff } from '../../shifts/utils/weeklyOff.js';
import { isDuplicateKeyError } from '../../leave/rules/leaveValidation.js';
import { isValidAllowlistEntry } from './attendanceSecurity.service.js';
import { listLockedPeriodsFrom } from '../repository/attendanceLockedPeriods.repository.js';

/** Policy fields a department or employee override can set or inherit (audit ATT-09). */
export const INHERITABLE_POLICY_FIELDS = [
  'breakDeductionMethod',
  'enableLateTracking',
  'gracePeriodMinutes',
  'enableEarlyExitTracking',
  'halfDayThresholdHours',
  'fullDayThresholdHours',
  'missingPunchPolicy',
  'allowRegularization',
  'regularizationCutoffDays',
  'requiresApproval',
  'penaltyRules',
  'odRules',
  'classificationRules',
] as const;

/**
 * Parts of classificationRules that belong to their own settings section and
 * can be overridden apart from the rest of the block ("classificationRules"
 * itself then means the remaining keys: threshold mode, below-minimum action).
 */
export const CLASSIFICATION_RULE_PARTS = [
  'workingHoursConfig',
  'autoBreakConfig',
  'lateArrivalConfig',
  'earlyExitConfig',
] as const;

/** Every entry an override's overriddenFields may hold. */
export const POLICY_OVERRIDE_FIELDS: readonly string[] = [
  ...INHERITABLE_POLICY_FIELDS,
  ...CLASSIFICATION_RULE_PARTS.map((part) => `classificationRules.${part}`),
];

const fieldsSent = (input: UpdateAttendancePolicyInput): string[] => {
  const sent: string[] = INHERITABLE_POLICY_FIELDS.filter(
    (key) =>
      (input as Record<string, unknown>)[key] !== undefined &&
      (input as Record<string, unknown>)[key] !== null,
  );
  const rules = input.classificationRules as Record<string, unknown> | null | undefined;
  if (rules) {
    for (const part of CLASSIFICATION_RULE_PARTS) {
      if (rules[part] !== undefined && rules[part] !== null) {
        sent.push(`classificationRules.${part}`);
      }
    }
  }
  return sent;
};

/**
 * The fields an override sets. Company policies set every field (null). An
 * explicit list must name inheritable fields only. Without a list, a new
 * override sets the fields sent, and an update adds the fields sent to the
 * stored list (a stored null already means every field).
 */
function resolveOverriddenFields(
  input: UpdateAttendancePolicyInput,
  existing?: { scope: string; overriddenFields: string[] | null },
): string[] | null | undefined {
  const scope = input.scope ?? existing?.scope ?? 'company';
  if (scope === 'company') return null;
  if (Array.isArray(input.overriddenFields)) {
    const unknown = input.overriddenFields.filter((k) => !POLICY_OVERRIDE_FIELDS.includes(k));
    if (unknown.length > 0) {
      throw new BadRequestError(`Unknown policy fields in overriddenFields: ${unknown.join(', ')}`);
    }
    return [...new Set(input.overriddenFields)];
  }
  if (!existing) return fieldsSent(input);
  if (existing.overriddenFields === null) return undefined;
  return [...new Set([...existing.overriddenFields, ...fieldsSent(input)])];
}

/**
 * Stores the Below-Minimum Hours action in its canonical form ('mark_absent'
 * from older clients becomes 'absent') and rejects values the engine cannot
 * apply, so a saved policy always does what its label says.
 */
function withCanonicalBelowMinimumAction(
  input: UpdateAttendancePolicyInput,
): UpdateAttendancePolicyInput {
  const rules = input.classificationRules;
  const raw = rules?.insufficientHoursAction as unknown;
  if (!rules || raw === undefined || raw === null) return input;
  const action = normalizeInsufficientHoursAction(raw);
  if (!action) {
    throw new BadRequestError(
      'Below-minimum hours action must be one of: absent, half_day, flag_exception',
    );
  }
  return { ...input, classificationRules: { ...rules, insufficientHoursAction: action } };
}

function assertIntegerInRange(value: unknown, min: number, max: number, label: string): void {
  if (value === undefined) return;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new BadRequestError(`${label} must be a whole number between ${min} and ${max}`);
  }
}

/**
 * Rejects security values the punch checks cannot apply (audit ATT-14) and
 * stores the IP allowlist trimmed, without blanks or repeats. Enforcing IP
 * restriction needs at least one network, otherwise the check silently does
 * nothing (ATT-17).
 */
function validateSecurityInput(
  input: SecuritySettingsInput,
  prev: AttendanceSecuritySettingsWithRemote,
): SecuritySettingsInput {
  const out: SecuritySettingsInput = { ...input };

  if (input.ipAllowlist !== undefined) {
    if (!Array.isArray(input.ipAllowlist) || input.ipAllowlist.some((e) => typeof e !== 'string')) {
      throw new BadRequestError('IP allowlist must be a list of IP addresses or ranges');
    }
    const entries = [...new Set(input.ipAllowlist.map((e) => e.trim()).filter(Boolean))];
    const invalid = entries.filter((e) => !isValidAllowlistEntry(e));
    if (invalid.length > 0) {
      throw new BadRequestError(
        `Invalid IP address or range: ${invalid.join(', ')}. Use IPv4 or IPv6 addresses, or ranges such as 192.168.1.0/24 or 2001:db8::/32.`,
        'INVALID_IP_ALLOWLIST',
      );
    }
    out.ipAllowlist = entries;
  }

  if (input.enforceIpRestriction !== undefined || input.ipAllowlist !== undefined) {
    const enforce = input.enforceIpRestriction ?? prev.enforceIpRestriction;
    const list = out.ipAllowlist ?? (prev.ipAllowlist ?? []).filter(Boolean);
    if (enforce && list.length === 0) {
      throw new BadRequestError(
        'Add at least one office IP address or range before enforcing IP restriction',
        'IP_ALLOWLIST_REQUIRED',
      );
    }
  }

  assertIntegerInRange(input.maxDevicesPerEmployee, 1, 10, 'Device binding limit');
  assertIntegerInRange(input.rapidPunchThrottlingSeconds, 0, 3600, 'Rapid punch throttle seconds');

  if (input.geofenceConfigs !== undefined) {
    if (!Array.isArray(input.geofenceConfigs)) {
      throw new BadRequestError('Geofences must be a list');
    }
    for (const g of input.geofenceConfigs) {
      if (!g || typeof g.name !== 'string' || !g.name.trim()) {
        throw new BadRequestError('Each geofence needs a name');
      }
      const { latitude, longitude, radiusMeters } = g;
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      ) {
        throw new BadRequestError(
          `Geofence "${g.name}" needs a latitude between -90 and 90 and a longitude between -180 and 180`,
        );
      }
      if (
        typeof radiusMeters !== 'number' ||
        !Number.isFinite(radiusMeters) ||
        radiusMeters <= 0 ||
        radiusMeters > 100000
      ) {
        throw new BadRequestError(
          `Geofence "${g.name}" radius must be greater than 0 and at most 100000 meters`,
        );
      }
    }
  }

  return out;
}

/** 2.0: day counts come from the monthly summary engine; payable days include paid weekly offs. */
const PAYROLL_CALCULATION_VERSION = '2.0';

export class AttendanceSettingsService {
  constructor(
    private readonly repo: AttendanceSettingsRepository = attendanceSettingsRepository,
    private readonly attRepo: AttendanceRepository = attendanceRepository,
    private readonly payrollDays: Pick<
      AttendancePayrollDaysService,
      'calculatePeriod'
    > = attendancePayrollDaysService,
  ) {}

  /**
   * Returns a company's settings row, creating the defaults on first read.
   * Concurrent first reads race on the company's unique index; the ones that
   * lose read the row the winner created instead of failing (audit ATT-07).
   */
  private async readOrCreateDefaults<T>(
    read: () => Promise<T | null>,
    create: () => Promise<T>,
  ): Promise<T> {
    const existing = await read();
    if (existing) return existing;
    try {
      return await create();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      const created = await read();
      if (!created) throw err;
      return created;
    }
  }

  /* ── 1. General Settings ────────────────────────────────────────── */

  async getGeneralSettings(
    tenantId: string,
    companyId: string,
  ): Promise<AttendanceGeneralSettingsWithV1> {
    return this.readOrCreateDefaults(
      () => this.repo.getGeneralSettings(tenantId, companyId),
      () => this.repo.upsertGeneralSettings(tenantId, companyId, {}),
    );
  }

  async updateGeneralSettings(
    tenantId: string,
    companyId: string,
    input: GeneralSettingsInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendanceGeneralSettingsWithV1> {
    const prev = await this.getGeneralSettings(tenantId, companyId);

    // 1. Timezone validation (valid IANA timezone)
    if (input.timezone) {
      try {
        Intl.DateTimeFormat(undefined, { timeZone: input.timezone });
      } catch {
        throw new BadRequestError(`Invalid IANA timezone identifier: ${input.timezone}`);
      }
    }

    // 2. Workday Rollover Mode & Cutoff Validation
    if (
      input.dayBoundaryMode &&
      !['shift_workday_based', 'calendar_midnight'].includes(input.dayBoundaryMode)
    ) {
      throw new BadRequestError(
        'Invalid workday rollover mode. Must be shift_workday_based or calendar_midnight',
      );
    }

    if (input.dayBoundaryMode === 'calendar_midnight') {
      input.unscheduledFallbackCutoff = '00:00:00';
      input.dayBoundaryTime = '00:00:00';
    } else {
      const cutoffTime = input.unscheduledFallbackCutoff || input.dayBoundaryTime;
      if (cutoffTime) {
        const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(cutoffTime);
        if (!match) {
          throw new BadRequestError(
            'Day boundary fallback cutoff time must be in HH:mm or HH:mm:ss format',
          );
        }
        const [hours, minutes, seconds] = [
          Number(match[1]),
          Number(match[2]),
          Number(match[3] ?? 0),
        ];
        if (hours > 23 || minutes > 59 || seconds > 59) {
          throw new BadRequestError(
            'Day boundary fallback cutoff time must be a valid 24-hour time (00:00:00 to 23:59:59)',
          );
        }
      }
    }

    // 3. Controlled modification for Tracking Start Date (Go-Live Date)
    if (input.trackingStartDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.trackingStartDate)) {
        throw new BadRequestError('Tracking start date must be in YYYY-MM-DD format');
      }
      const targetDate = new Date(`${input.trackingStartDate}T00:00:00Z`);
      if (isNaN(targetDate.getTime())) {
        throw new BadRequestError('Invalid tracking start date');
      }
      const maxFuture = new Date();
      maxFuture.setFullYear(maxFuture.getFullYear() + 1);
      if (targetDate > maxFuture) {
        throw new BadRequestError(
          'Tracking start date cannot be scheduled more than 1 year in advance',
        );
      }
      const minPast = new Date();
      minPast.setFullYear(minPast.getFullYear() - 10);
      if (targetDate < minPast) {
        throw new BadRequestError('Tracking start date cannot be more than 10 years in the past');
      }

      // If tracking start date is changed after initial setup, require change reason
      if (prev?.trackingStartDate && prev.trackingStartDate !== input.trackingStartDate) {
        if (!input.trackingStartDateReason || !input.trackingStartDateReason.trim()) {
          throw new BadRequestError(
            'A change reason is required when modifying the attendance tracking start date',
          );
        }
      }
    }

    // 4. Controlled manual entry permissions validation
    if (input.manualEntryAllowed && input.manualEntryConfig) {
      const validRoles = ['hr', 'reporting_manager', 'company_admin', 'super_admin'];
      const hasInvalidRole = input.manualEntryConfig.allowedRoles?.some(
        (role) => !validRoles.includes(role),
      );
      if (hasInvalidRole) {
        throw new BadRequestError('Manual attendance entry config specifies unauthorized roles');
      }
    }

    // 5. Default history view validation
    if (input.defaultHistoryView === 'custom' && typeof input.defaultHistoryViewDays === 'number') {
      if (input.defaultHistoryViewDays < 1 || input.defaultHistoryViewDays > 365) {
        throw new BadRequestError('Custom history view days must be between 1 and 365');
      }
    }

    // 6. Alert timing & escalation bounds validation
    if (input.alertSettings?.timing) {
      const delay = input.alertSettings.timing.missingPunchDelayMinutes;
      if (typeof delay === 'number' && (Number.isNaN(delay) || delay < 0 || delay > 180)) {
        throw new BadRequestError('Missing punch delay minutes must be between 0 and 180');
      }
    }
    if (input.alertSettings?.escalation?.enabled) {
      const deadline = input.alertSettings.escalation.deadlineHours;
      if (
        typeof deadline === 'number' &&
        (Number.isNaN(deadline) || deadline < 1 || deadline > 168)
      ) {
        throw new BadRequestError('Escalation deadline hours must be between 1 and 168');
      }
    }

    const updated = await this.repo.upsertGeneralSettings(tenantId, companyId, input);

    const isTzModified = Boolean(
      prev?.timezone && input.timezone && prev.timezone !== input.timezone,
    );
    const isStartModified = Boolean(
      prev?.trackingStartDate &&
      input.trackingStartDate &&
      prev.trackingStartDate !== input.trackingStartDate,
    );

    const reasonSummary =
      input.trackingStartDateReason ||
      (isTzModified && isStartModified
        ? `Timezone changed to ${input.timezone} and go-live date changed to ${input.trackingStartDate}`
        : isTzModified
          ? `Timezone changed from ${prev?.timezone} to ${input.timezone}`
          : isStartModified
            ? `Tracking start date changed to ${input.trackingStartDate}`
            : 'Attendance general settings updated');

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'general',
      action: 'updated',
      entityId: updated.id,
      entityType: 'attendance_general_settings',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: {
        ...(input as Record<string, unknown>),
        changeReason: reasonSummary,
      },
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  /* ── 2. Policies & Overrides ────────────────────────────────────── */

  async listPolicies(
    tenantId: string,
    companyId: string,
    filter?: {
      scope?: 'company' | 'department' | 'employee';
      status?: 'draft' | 'published' | 'archived';
    },
  ): Promise<AttendancePolicy[]> {
    return this.repo.listPolicies(tenantId, companyId, filter);
  }

  async getPolicyById(
    tenantId: string,
    companyId: string,
    policyId: string,
  ): Promise<AttendancePolicy> {
    const policy = await this.repo.getPolicyById(tenantId, companyId, policyId);
    if (!policy) throw new NotFoundError(`Attendance policy ${policyId} not found`);
    return policy;
  }

  private async validatePolicyInput(
    tenantId: string,
    companyId: string,
    input: Partial<UpdateAttendancePolicyInput> | AttendancePolicy,
    isCreate = false,
    prev?: AttendancePolicy | null,
  ): Promise<void> {
    if (isCreate || input.policyName !== undefined) {
      if (!input.policyName || !input.policyName.trim()) {
        throw new BadRequestError('Policy name is required');
      }
    }

    const effectiveScope = input.scope ?? prev?.scope ?? 'company';
    const effectiveScopeId = input.scopeId !== undefined ? input.scopeId : (prev?.scopeId ?? null);

    if (effectiveScope === 'department') {
      if (!effectiveScopeId || !effectiveScopeId.trim()) {
        throw new BadRequestError('Department ID is required for department policy override');
      }
      const valid = await this.repo.validateScopeId(
        tenantId,
        companyId,
        'department',
        effectiveScopeId,
      );
      if (!valid) {
        throw new BadRequestError(
          `Department ${effectiveScopeId} does not exist or does not belong to this company`,
        );
      }
    }
    if (effectiveScope === 'employee') {
      if (!effectiveScopeId || !effectiveScopeId.trim()) {
        throw new BadRequestError('Employee ID is required for employee policy override');
      }
      const valid = await this.repo.validateScopeId(
        tenantId,
        companyId,
        'employee',
        effectiveScopeId,
      );
      if (!valid) {
        throw new BadRequestError(
          `Employee ${effectiveScopeId} does not exist or does not belong to this company`,
        );
      }
    }

    // Day thresholds: 0 < half day < full day <= 24 hours (audit ATT-23). A
    // value not sent keeps the stored one; a new override may send neither.
    const thresholdHours = (value: unknown, label: string): number | null => {
      if (value === undefined || value === null || value === '') return null;
      const hours = Number(value);
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
        throw new BadRequestError(`${label} must be more than 0 and at most 24 hours`);
      }
      return hours;
    };
    const halfDay =
      thresholdHours(input.halfDayThresholdHours, 'Half day minimum hours') ??
      (prev ? Number(prev.halfDayThresholdHours) : null);
    const fullDay =
      thresholdHours(input.fullDayThresholdHours, 'Full day minimum hours') ??
      (prev ? Number(prev.fullDayThresholdHours) : null);
    if (halfDay !== null && fullDay !== null && fullDay <= halfDay) {
      throw new BadRequestError(
        'Full day minimum hours must be greater than half day minimum hours',
      );
    }

    if (input.gracePeriodMinutes !== undefined && Number(input.gracePeriodMinutes) < 0) {
      throw new BadRequestError('Grace period minutes cannot be negative');
    }

    // Validate classificationRules if provided or merged
    const rawCr = input.classificationRules ?? prev?.classificationRules;
    if (rawCr) {
      const cr = rawCr as unknown as ClassificationRulesConfig;
      if (cr.thresholdMode === 'fixed_hours') {
        const full = cr.minHoursForPresent ?? fullDay ?? 0;
        const half = cr.minHoursForHalfDay ?? halfDay ?? 0;
        if (full > 0 && half > 0 && full <= half) {
          throw new BadRequestError(
            'Full day minimum hours must be greater than half day minimum hours',
          );
        }
      } else if (cr.thresholdMode === 'percentage_of_shift') {
        const fullPct = cr.fullDayPercentage ?? 100;
        const halfPct = cr.halfDayPercentage ?? 50;
        if (!(halfPct > 0) || !(fullPct <= 100)) {
          throw new BadRequestError(
            'Day percentages must be more than 0 and at most 100 percent of the shift',
          );
        }
        if (fullPct <= halfPct) {
          throw new BadRequestError('Full day percentage must be greater than half day percentage');
        }
      }

      if (cr.workingHoursConfig) {
        const wh = cr.workingHoursConfig;
        if (wh.fullDayHours !== undefined && (wh.fullDayHours <= 0 || wh.fullDayHours > 24)) {
          throw new BadRequestError('Standard working hours must be greater than 0 and at most 24');
        }
      }

      if (cr.lateArrivalConfig) {
        const la = cr.lateArrivalConfig;
        if (la.graceMinutes !== undefined && la.graceMinutes < 0) {
          throw new BadRequestError('Late grace minutes cannot be negative');
        }
      }

      if (cr.earlyExitConfig) {
        const ee = cr.earlyExitConfig;
        if (ee.graceMinutes !== undefined && ee.graceMinutes < 0) {
          throw new BadRequestError('Early exit grace minutes cannot be negative');
        }
      }

      if (cr.autoBreakConfig) {
        const ab = cr.autoBreakConfig;
        if (
          ab.minWorkHoursForAutoDeduction !== undefined &&
          (ab.minWorkHoursForAutoDeduction < 0 || ab.minWorkHoursForAutoDeduction > 24)
        ) {
          throw new BadRequestError('Auto break minimum work hours must be between 0 and 24');
        }
        if (
          ab.autoDeductionMinutes !== undefined &&
          (ab.autoDeductionMinutes < 0 || ab.autoDeductionMinutes > 480)
        ) {
          throw new BadRequestError('Auto break deduction minutes must be between 0 and 480');
        }
        if (
          ab.maxBreakDurationMinutes !== undefined &&
          (ab.maxBreakDurationMinutes < 1 || ab.maxBreakDurationMinutes > 480)
        ) {
          throw new BadRequestError('Max break duration must be between 1 and 480 minutes');
        }
      }
    }

    // Validate penaltyRules if provided
    if (input.penaltyRules) {
      const pr = input.penaltyRules as unknown as PenaltyRulesConfig;
      if (pr.enabled) {
        if (
          pr.lateMarksThreshold !== undefined &&
          (!Number.isInteger(Number(pr.lateMarksThreshold)) || Number(pr.lateMarksThreshold) < 1)
        ) {
          throw new BadRequestError('Late marks threshold must be a positive integer');
        }
        if (
          pr.maxPenaltyUnits !== undefined &&
          pr.maxPenaltyUnits !== null &&
          Number(pr.maxPenaltyUnits) < 0
        ) {
          throw new BadRequestError('Maximum penalty units cannot be negative');
        }
      }
    }
  }

  async resolveEffectivePolicy(
    tenantId: string,
    companyId: string,
    employeeId?: string,
    departmentId?: string,
    targetDate?: string,
    /**
     * inheritedOnly: leave out the most specific level asked for (the
     * employee's, else the department's own override), giving the values that
     * override inherits (audit ATT-09).
     */
    options: { inheritedOnly?: boolean } = {},
  ): Promise<EffectivePolicyResolution> {
    const effectiveDate = targetDate ?? new Date().toISOString().slice(0, 10);
    const skipLevel = options.inheritedOnly
      ? employeeId
        ? 'employee'
        : departmentId
          ? 'department'
          : null
      : null;

    let effectiveDeptId = departmentId;
    if (employeeId && !effectiveDeptId) {
      effectiveDeptId =
        (await this.repo.getEmployeeDepartmentId(tenantId, companyId, employeeId)) ?? undefined;
    }

    const all = await this.repo.listPolicies(tenantId, companyId, {
      status: 'published',
      effectiveBefore: effectiveDate,
    });

    let companyPolicy = all.find((p) => p.scope === 'company');
    if (!companyPolicy) {
      // Find the earliest published company policy to apply as baseline for historical dates
      // rather than mutating the database on read during resolution!
      const allCompany = await this.repo.listPolicies(tenantId, companyId, {
        scope: 'company',
        status: 'published',
      });
      if (allCompany.length > 0) {
        allCompany.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
        companyPolicy = allCompany[0];
      }
    }
    if (!companyPolicy) {
      const genSettings = await this.repo.getGeneralSettings(tenantId, companyId);
      const trackingStart = genSettings?.trackingStartDate || '2000-01-01';
      companyPolicy = await this.repo.ensureDefaultCompanyPolicy(
        tenantId,
        companyId,
        trackingStart,
      );
    }

    const deptPolicy =
      effectiveDeptId && skipLevel !== 'department'
        ? all.find((p) => p.scope === 'department' && p.scopeId === effectiveDeptId)
        : null;
    const empPolicy =
      employeeId && skipLevel !== 'employee'
        ? all.find((p) => p.scope === 'employee' && p.scopeId === employeeId)
        : null;

    const provenance: Record<string, 'employee' | 'department' | 'company' | 'default'> = {};
    const resolved: AttendancePolicy = { ...companyPolicy };

    // An override sets a field only when it holds a value and, once it has a
    // field list, lists it; otherwise the field is inherited (audit ATT-09).
    const overrideSets = (policy: AttendancePolicy, key: string): boolean => {
      const value = (policy as Record<string, unknown>)[key];
      if (value === null || value === undefined) return false;
      const listed = policy.overriddenFields as string[] | null;
      return !Array.isArray(listed) || listed.includes(key);
    };

    for (const key of INHERITABLE_POLICY_FIELDS) {
      if (key === 'classificationRules') continue;
      if (empPolicy && overrideSets(empPolicy, key)) {
        (resolved as Record<string, unknown>)[key] = (empPolicy as Record<string, unknown>)[key];
        provenance[key] = 'employee';
      } else if (deptPolicy && overrideSets(deptPolicy, key)) {
        (resolved as Record<string, unknown>)[key] = (deptPolicy as Record<string, unknown>)[key];
        provenance[key] = 'department';
      } else if (
        companyPolicy &&
        (companyPolicy as Record<string, unknown>)[key] !== null &&
        (companyPolicy as Record<string, unknown>)[key] !== undefined
      ) {
        (resolved as Record<string, unknown>)[key] = (companyPolicy as Record<string, unknown>)[
          key
        ];
        provenance[key] = 'company';
      } else {
        provenance[key] = 'default';
      }
    }

    // classificationRules holds settings from several sections, so an override
    // replaces only the parts it lists: the department over the company, then
    // the employee over that. An override without a list replaces the block.
    let rules = (companyPolicy?.classificationRules as Record<string, unknown> | null) ?? null;
    const rulesLevel = rules ? 'company' : 'default';
    provenance.classificationRules = rulesLevel;
    for (const part of CLASSIFICATION_RULE_PARTS) {
      provenance[`classificationRules.${part}`] = rulesLevel;
    }
    for (const [level, policy] of [
      ['department', deptPolicy],
      ['employee', empPolicy],
    ] as const) {
      const own = (policy?.classificationRules as Record<string, unknown> | null) ?? null;
      if (!policy || !own) continue;
      const listed = policy.overriddenFields as string[] | null;
      const sets = (field: string) => !Array.isArray(listed) || listed.includes(field);
      if (!Array.isArray(listed)) {
        rules = { ...own };
      } else {
        rules = { ...(rules ?? {}) };
        if (sets('classificationRules')) {
          for (const [k, v] of Object.entries(own)) {
            if (!(CLASSIFICATION_RULE_PARTS as readonly string[]).includes(k)) rules[k] = v;
          }
        }
        for (const part of CLASSIFICATION_RULE_PARTS) {
          if (sets(`classificationRules.${part}`) && own[part] !== undefined) {
            rules[part] = own[part];
          }
        }
      }
      if (sets('classificationRules')) provenance.classificationRules = level;
      for (const part of CLASSIFICATION_RULE_PARTS) {
        if (sets(`classificationRules.${part}`) && own[part] !== undefined) {
          provenance[`classificationRules.${part}`] = level;
        }
      }
    }
    resolved.classificationRules = rules as AttendancePolicy['classificationRules'];

    // Set identification based on highest level
    if (empPolicy) {
      resolved.id = empPolicy.id;
      resolved.policyName = `${empPolicy.policyName} (Resolved with Company Defaults)`;
      resolved.scope = 'employee';
      resolved.scopeId = empPolicy.scopeId;
      resolved.version = empPolicy.version;
    } else if (deptPolicy) {
      resolved.id = deptPolicy.id;
      resolved.policyName = `${deptPolicy.policyName} (Resolved with Company Defaults)`;
      resolved.scope = 'department';
      resolved.scopeId = deptPolicy.scopeId;
      resolved.version = deptPolicy.version;
    }

    const activeOverridesCount = Object.values(provenance).filter(
      (source) => source === 'employee' || source === 'department',
    ).length;

    return {
      policy: resolved,
      provenance,
      activeOverridesCount,
      effectiveDate: resolved.effectiveFrom || new Date().toISOString().slice(0, 10),
    };
  }

  async createPolicy(
    tenantId: string,
    companyId: string,
    input: UpdateAttendancePolicyInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendancePolicy> {
    input = withCanonicalBelowMinimumAction(input);
    await this.validatePolicyInput(tenantId, companyId, input, true);
    input = { ...input, overriddenFields: resolveOverriddenFields(input) };

    // A policy is created as a draft unless the caller asks to publish it; a
    // direct publish follows the same version and effective-date rules as
    // publishing a draft (audit ATT-06/20/22).
    const publishNow = input.status === 'published';
    const created = publishNow
      ? await this.repo.createAndPublishPolicy(tenantId, companyId, input)
      : await this.repo.createPolicy(tenantId, companyId, {
          ...input,
          status: input.status ?? 'draft',
        });

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'policy',
      action: publishNow ? 'published' : 'draft_created',
      entityId: created.id,
      entityType: 'attendance_policies',
      newValues: created as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return created;
  }

  async updatePolicy(
    tenantId: string,
    companyId: string,
    policyId: string,
    input: UpdateAttendancePolicyInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendancePolicy> {
    const prev = await this.getPolicyById(tenantId, companyId, policyId);
    if (!prev) {
      throw new NotFoundError(`Policy ${policyId} not found`);
    }

    if (prev.status === 'published' || prev.status === 'archived') {
      throw new BadRequestError(
        `Cannot edit a ${prev.status} attendance policy directly. Published and archived policies are immutable. Create a new draft or publish a new version.`,
        'POLICY_IMMUTABLE',
      );
    }

    input = withCanonicalBelowMinimumAction(input);
    await this.validatePolicyInput(tenantId, companyId, input, false, prev);
    input = {
      ...input,
      overriddenFields: resolveOverriddenFields(input, {
        scope: prev.scope,
        overriddenFields: (prev.overriddenFields as string[] | null) ?? null,
      }),
    };

    // Saving a draft with status 'published' publishes it: save the edits as
    // the draft, then publish under the normal version and date rules.
    const publishNow = input.status === 'published';
    let updated = await this.repo.updatePolicy(
      tenantId,
      companyId,
      policyId,
      publishNow ? { ...input, status: 'draft' } : input,
    );
    if (publishNow) {
      updated = await this.repo.publishPolicy(tenantId, companyId, policyId, input.effectiveFrom);
    }

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'policy',
      action: publishNow ? 'published' : 'updated',
      entityId: policyId,
      entityType: 'attendance_policies',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: input as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  async publishPolicy(
    tenantId: string,
    companyId: string,
    policyId: string,
    input: PublishPolicyInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendancePolicy> {
    if (!input.changeReason || !input.changeReason.trim()) {
      throw new BadRequestError('A change reason is required when publishing an attendance policy');
    }
    const prev = await this.getPolicyById(tenantId, companyId, policyId);
    if (!prev) {
      throw new NotFoundError(`Policy ${policyId} not found`);
    }
    if (prev.status === 'archived') {
      throw new BadRequestError('Archived policies cannot be published', 'POLICY_ARCHIVED');
    }

    await this.validatePolicyInput(tenantId, companyId, prev, false, prev);

    // A version reaching into a locked payroll period would change locked days
    // the next time they are calculated (audit ATT-21).
    const effectiveFrom =
      input.effectiveFrom || prev.effectiveFrom || new Date().toISOString().slice(0, 10);
    const [lockedPeriod] = await listLockedPeriodsFrom(tenantId, companyId, effectiveFrom);
    if (lockedPeriod) {
      throw new ConflictError(
        `Payroll period ${lockedPeriod.startDate} to ${lockedPeriod.endDate} is locked. Choose an effective date after ${lockedPeriod.endDate}.`,
        'POLICY_EFFECTIVE_DATE_LOCKED',
      );
    }

    const published = await this.repo.publishPolicy(
      tenantId,
      companyId,
      policyId,
      input.effectiveFrom,
    );

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'policy',
      action: 'published',
      entityId: published.id,
      entityType: 'attendance_policies',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: {
        ...(published as unknown as Record<string, unknown>),
        changeReason: input.changeReason,
      },
      changedByUserId: userId,
      clientIp,
    });

    return published;
  }

  async deletePolicy(
    tenantId: string,
    companyId: string,
    policyId: string,
    userId?: string,
    clientIp?: string,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.getPolicyById(tenantId, companyId, policyId);
    if (existing.status !== 'draft') {
      throw new BadRequestError('Only draft attendance policies can be deleted');
    }
    if (existing.scope === 'company') {
      throw new BadRequestError('The company default attendance policy cannot be deleted');
    }

    const deleted = await this.repo.deletePolicy(tenantId, companyId, policyId);
    if (!deleted) {
      throw new NotFoundError(`Attendance policy ${policyId} not found`);
    }

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'policy',
      action: 'deleted',
      entityId: existing.id,
      entityType: 'attendance_policies',
      previousValues: existing as unknown as Record<string, unknown>,
      newValues: { deleted: true },
      changedByUserId: userId,
      clientIp,
    });

    return { deleted: true, id: policyId };
  }

  async rollbackPolicyVersion(
    tenantId: string,
    companyId: string,
    targetPolicyId: string,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendancePolicy> {
    const target = await this.getPolicyById(tenantId, companyId, targetPolicyId);

    // Rollback publishes a new version of the target's scope, effective today,
    // that copies the old version's configuration.
    const rolledBack = await this.repo.createAndPublishPolicy(tenantId, companyId, {
      policyName: `${target.policyName} (Restored v${target.version})`,
      status: 'published',
      description: `Rolled back from version ${target.version} (snapshot id: ${target.id})`,
      scope: target.scope as 'company' | 'department' | 'employee',
      scopeId: target.scopeId,
      captureMethods: target.captureMethods,
      breakDeductionMethod: target.breakDeductionMethod as 'scheduled' | 'actual' | 'none',
      enableLateTracking: target.enableLateTracking,
      gracePeriodMinutes: target.gracePeriodMinutes,
      enableEarlyExitTracking: target.enableEarlyExitTracking,
      halfDayThresholdHours: Number(target.halfDayThresholdHours),
      fullDayThresholdHours: Number(target.fullDayThresholdHours),
      missingPunchPolicy: target.missingPunchPolicy as
        'mark_absent' | 'half_day' | 'flag_exception' | 'none',
      allowRegularization: target.allowRegularization,
      regularizationCutoffDays: target.regularizationCutoffDays,
      requiresApproval: target.requiresApproval,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      penaltyRules: target.penaltyRules as unknown as PenaltyRulesConfig | undefined,
      odRules: target.odRules as unknown as OnDutyRulesConfig | undefined,
      classificationRules: target.classificationRules as unknown as
        ClassificationRulesConfig | undefined,
      overriddenFields: (target.overriddenFields as string[] | null) ?? null,
    });

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'policy',
      action: 'rolled_back',
      entityId: rolledBack.id,
      entityType: 'attendance_policies',
      previousValues: { fromPolicyId: targetPolicyId, fromVersion: target.version },
      newValues: { newPolicyId: rolledBack.id, newVersion: rolledBack.version },
      changedByUserId: userId,
      clientIp,
    });

    return rolledBack;
  }

  /* ── 3. Regularization Settings ─────────────────────────────────── */

  async getRegularizationSettings(
    tenantId: string,
    companyId: string,
  ): Promise<AttendanceRegularizationSettings> {
    return this.readOrCreateDefaults(
      () => this.repo.getRegularizationSettings(tenantId, companyId),
      () => this.repo.upsertRegularizationSettings(tenantId, companyId, {}),
    );
  }

  async updateRegularizationSettings(
    tenantId: string,
    companyId: string,
    input: RegularizationSettingsInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendanceRegularizationSettings> {
    if (
      input.submissionWindowDays !== undefined &&
      (!Number.isFinite(input.submissionWindowDays) ||
        input.submissionWindowDays < 1 ||
        input.submissionWindowDays > 365)
    ) {
      throw new BadRequestError('Submission window days must be between 1 and 365');
    }
    if (
      input.maxRequestsPerMonth !== undefined &&
      (!Number.isFinite(input.maxRequestsPerMonth) ||
        input.maxRequestsPerMonth < 1 ||
        input.maxRequestsPerMonth > 100)
    ) {
      throw new BadRequestError('Monthly request quota must be between 1 and 100');
    }
    if (
      input.autoApproveGraceMinutes !== undefined &&
      (!Number.isFinite(input.autoApproveGraceMinutes) ||
        input.autoApproveGraceMinutes < 0 ||
        input.autoApproveGraceMinutes > 1440)
    ) {
      throw new BadRequestError('Auto-approve grace minutes must be between 0 and 1440');
    }

    const prev = await this.getRegularizationSettings(tenantId, companyId);
    const updated = await this.repo.upsertRegularizationSettings(tenantId, companyId, input);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'regularization',
      action: 'updated',
      entityId: updated.id,
      entityType: 'attendance_regularization_settings',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: input as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  /* ── 4. Capture & Devices ───────────────────────────────────────── */

  async listDevices(tenantId: string, companyId: string): Promise<AttendanceDevice[]> {
    return this.repo.listDevices(tenantId, companyId);
  }

  async listRegisteredDevices(
    tenantId: string,
    companyId: string,
    filter?: { employeeId?: string; status?: 'active' | 'revoked' | 'all' },
  ): Promise<EmployeeRegisteredDeviceRecord[]> {
    return this.repo.listEmployeeRegisteredDevices(tenantId, companyId, filter);
  }

  async revokeRegisteredDevice(
    tenantId: string,
    companyId: string,
    deviceId: string,
    userId?: string,
    clientIp?: string,
    reason?: string,
  ): Promise<{ revoked: true }> {
    const revoked = await this.repo.revokeEmployeeDevice(
      tenantId,
      companyId,
      deviceId,
      userId ?? null,
      reason,
    );
    if (!revoked) {
      throw new NotFoundError('Active registered device not found');
    }
    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'location_security',
      action: 'device_revoked',
      entityId: deviceId,
      entityType: 'employee_registered_devices',
      newValues: { status: 'revoked', reason: reason ?? null },
      changedByUserId: userId,
      clientIp,
    });
    return { revoked: true };
  }

  async resetEmployeeDevices(
    tenantId: string,
    companyId: string,
    employeeId: string,
    userId?: string,
    clientIp?: string,
    reason?: string,
  ): Promise<{ revokedCount: number }> {
    const revokedCount = await this.repo.resetEmployeeDevices(
      tenantId,
      companyId,
      employeeId,
      userId ?? null,
      reason,
    );
    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'location_security',
      action: 'employee_devices_reset',
      entityId: employeeId,
      entityType: 'employee_registered_devices',
      newValues: { revokedCount, reason: reason ?? null },
      changedByUserId: userId,
      clientIp,
    });
    return { revokedCount };
  }

  async registerDevice(
    tenantId: string,
    companyId: string,
    input: DeviceInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendanceDevice> {
    if (!input.deviceName || !input.deviceCode) {
      throw new BadRequestError('Device name and device code are required');
    }
    const created = await this.repo.createDevice(tenantId, companyId, input);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'capture_device',
      action: 'device_registered',
      entityId: created.id,
      entityType: 'attendance_devices',
      newValues: created as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return created;
  }

  async updateDevice(
    tenantId: string,
    companyId: string,
    deviceId: string,
    input: Partial<DeviceInput>,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendanceDevice> {
    const prev = await this.repo.getDeviceById(tenantId, companyId, deviceId);
    if (!prev) throw new NotFoundError(`Device ${deviceId} not found`);

    const updated = await this.repo.updateDevice(tenantId, companyId, deviceId, input);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'capture_device',
      action: 'device_updated',
      entityId: deviceId,
      entityType: 'attendance_devices',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: input as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  async testDeviceConnection(
    tenantId: string,
    companyId: string,
    deviceId: string,
  ): Promise<{ status: 'online' | 'offline' | 'testing'; latencyMs: number; message: string }> {
    const device = await this.repo.getDeviceById(tenantId, companyId, deviceId);
    if (!device) throw new NotFoundError(`Device ${deviceId} not found`);

    if (!device.ipAddress) {
      return {
        status: 'offline',
        latencyMs: 0,
        message: `Device ${device.deviceCode} has no host or IP address configured.`,
      };
    }

    const port = device.port ?? DEFAULT_DEVICE_PORT;
    const probe = await probeTcp(device.ipAddress, port);
    const status = probe.reachable ? 'online' : 'offline';
    await this.repo.updateDevice(tenantId, companyId, deviceId, {
      status,
      lastHeartbeatAt: probe.reachable ? new Date() : undefined,
    });

    const reasons: Record<NonNullable<typeof probe.error>, string> = {
      timeout: 'the connection timed out',
      refused: 'the connection was refused',
      unreachable: 'the host could not be reached',
      blocked: 'the address is not allowed for device checks',
    };
    return {
      status,
      latencyMs: probe.latencyMs,
      message: probe.reachable
        ? `Device ${device.deviceCode} accepted a connection on ${device.ipAddress}:${port} in ${probe.latencyMs}ms.`
        : `Device ${device.deviceCode} is unreachable at ${device.ipAddress}:${port}: ${reasons[probe.error ?? 'unreachable']}.`,
    };
  }

  async listImportBatches(tenantId: string, companyId: string): Promise<AttendanceImportBatch[]> {
    return this.repo.listImportBatches(tenantId, companyId);
  }

  /* ── 5. Location & Security Settings ────────────────────────────── */

  async getSecuritySettings(
    tenantId: string,
    companyId: string,
  ): Promise<AttendanceSecuritySettingsWithRemote> {
    return this.readOrCreateDefaults(
      () => this.repo.getSecuritySettings(tenantId, companyId),
      () => this.repo.upsertSecuritySettings(tenantId, companyId, {}),
    );
  }

  async updateSecuritySettings(
    tenantId: string,
    companyId: string,
    input: SecuritySettingsInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendanceSecuritySettingsWithRemote> {
    const prev = await this.getSecuritySettings(tenantId, companyId);
    input = validateSecurityInput(input, prev);
    const updated = await this.repo.upsertSecuritySettings(tenantId, companyId, input);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'location_security',
      action: 'updated',
      entityId: updated.id,
      entityType: 'attendance_security_settings',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: input as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  /* ── 6. Payroll & Locking ───────────────────────────────────────── */

  async getPayrollSettings(
    tenantId: string,
    companyId: string,
  ): Promise<AttendancePayrollSettings> {
    return this.readOrCreateDefaults(
      () => this.repo.getPayrollSettings(tenantId, companyId),
      () => this.repo.upsertPayrollSettings(tenantId, companyId, {}),
    );
  }

  async updatePayrollSettings(
    tenantId: string,
    companyId: string,
    input: PayrollSettingsInput,
    userId?: string,
    clientIp?: string,
  ): Promise<AttendancePayrollSettings> {
    if (
      input.cutoffDay !== undefined &&
      (!Number.isFinite(input.cutoffDay) || input.cutoffDay < 1 || input.cutoffDay > 31)
    ) {
      throw new BadRequestError('Monthly cutoff day must be between 1 and 31');
    }

    const prev = await this.getPayrollSettings(tenantId, companyId);
    const updated = await this.repo.upsertPayrollSettings(tenantId, companyId, input);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'payroll_locking',
      action: 'updated',
      entityId: updated.id,
      entityType: 'attendance_payroll_settings',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: input as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  /**
   * The period for `periodCode`, created on first use and (while still open)
   * re-aligned to the company's current payroll cycle. Locked periods keep the
   * boundaries they were locked with.
   */
  private async ensurePeriod(
    tenantId: string,
    companyId: string,
    periodCode: string,
  ): Promise<AttendancePeriod> {
    const settings = await this.getPayrollSettings(tenantId, companyId);
    const bounds = computePeriodBounds(periodCode, settings.cycleType, settings.cutoffDay);
    if (!bounds) {
      throw new BadRequestError(`Invalid period code '${periodCode}'. Use YYYY-MM.`);
    }
    const existing = await this.repo.getPeriodByCode(tenantId, companyId, periodCode);
    if (!existing) {
      return this.repo.upsertPeriod(tenantId, companyId, bounds);
    }
    if (
      existing.status === 'open' &&
      (existing.startDate !== bounds.startDate || existing.endDate !== bounds.endDate)
    ) {
      await this.repo.updateOpenPeriodBounds(tenantId, companyId, periodCode, bounds);
      return (await this.repo.getPeriodByCode(tenantId, companyId, periodCode))!;
    }
    return existing;
  }

  async listPeriods(tenantId: string, companyId: string): Promise<AttendancePeriod[]> {
    const periods = await this.repo.listPeriods(tenantId, companyId);
    const settings = await this.getPayrollSettings(tenantId, companyId);
    const currentCode = periodCodeForDate(
      new Date().toISOString().slice(0, 10),
      settings.cycleType,
      settings.cutoffDay,
    );
    const earliestCode = periods.reduce<string | null>(
      (min, p) => (min === null || p.periodCode < min ? p.periodCode : min),
      null,
    );
    // Every month up to the current one needs a period, or HR could never lock and export it.
    const existingCodes = new Set(periods.map((p) => p.periodCode));
    const missingCodes = periodCodesUpTo(earliestCode, currentCode).filter(
      (code) => !existingCodes.has(code),
    );
    // Open periods follow the current cycle settings; locked ones are left as locked.
    const aligned = await Promise.all([
      ...periods.map((p) =>
        p.status === 'open' ? this.ensurePeriod(tenantId, companyId, p.periodCode) : p,
      ),
      ...missingCodes.map((code) => this.ensurePeriod(tenantId, companyId, code)),
    ]);
    return aligned.sort((a, b) => b.startDate.localeCompare(a.startDate));
  }

  async checkPeriodLockReadiness(
    tenantId: string,
    companyId: string,
    periodCode: string,
  ): Promise<{
    canLock: boolean;
    unresolvedMissingPunches: number;
    pendingRegularizations: number;
    unreviewedMonthlySummaries: number;
    warnings: string[];
  }> {
    const period = await this.ensurePeriod(tenantId, companyId, periodCode);
    const payrollSettings = await this.getPayrollSettings(tenantId, companyId);

    // Inspect pending regularizations and missing punches
    const pendingRegularizations = await this.repo.countPendingRegularizationsInRange(
      tenantId,
      companyId,
      period.startDate,
      period.endDate,
    );
    const rows = await this.attRepo.getPeriodMatrix(
      tenantId,
      companyId,
      period.startDate,
      period.endDate,
    );

    let unresolvedMissingPunches = 0;
    for (const emp of rows) {
      for (const day of Object.values(emp.days)) {
        if (day.isMissingPunch) {
          unresolvedMissingPunches++;
        }
      }
    }

    const warnings: string[] = [];
    if (pendingRegularizations > 0) {
      warnings.push(
        `${pendingRegularizations} employee regularization request(s) remain pending in this period.`,
      );
    }
    if (unresolvedMissingPunches > 0) {
      warnings.push(
        `${unresolvedMissingPunches} missing punch instance(s) have not been reconciled.`,
      );
    }

    // "Require approval before lock" is a hard requirement, independent of the
    // blocking severity used for the soft checks above.
    let unreviewedMonthlySummaries = 0;
    let approvalMissing = false;
    if (payrollSettings.requireApprovalBeforeLock) {
      const reviews = await this.repo.countMonthlySummaryReviews(tenantId, companyId, periodCode);
      unreviewedMonthlySummaries = reviews.notReviewed;
      if (reviews.total === 0) {
        approvalMissing = true;
        warnings.push(
          `No reviewed monthly attendance summary exists for ${periodCode}; company settings require review before locking.`,
        );
      } else if (reviews.notReviewed > 0) {
        approvalMissing = true;
        warnings.push(
          `${reviews.notReviewed} monthly attendance summar${reviews.notReviewed === 1 ? 'y is' : 'ies are'} not reviewed; company settings require review before locking.`,
        );
      }
    }

    const canLock =
      !approvalMissing &&
      (payrollSettings.blockingSeverity === 'warning_only' ||
        (pendingRegularizations === 0 && unresolvedMissingPunches === 0));

    return {
      canLock,
      unresolvedMissingPunches,
      pendingRegularizations,
      unreviewedMonthlySummaries,
      warnings,
    };
  }

  async lockPeriod(
    tenantId: string,
    companyId: string,
    periodCode: string,
    userId: string,
    clientIp?: string,
  ): Promise<AttendancePeriod> {
    const readiness = await this.checkPeriodLockReadiness(tenantId, companyId, periodCode);
    if (!readiness.canLock) {
      throw new BadRequestError(
        `Cannot lock period ${periodCode}: Unresolved items present under hard-block policy. ${readiness.warnings.join(' ')}`,
      );
    }

    const locked = await this.repo.lockPeriod(tenantId, companyId, periodCode, userId);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'payroll_locking',
      action: 'period_locked',
      entityId: locked.id,
      entityType: 'attendance_periods',
      newValues: { periodCode, lockedAt: locked.lockedAt },
      changedByUserId: userId,
      clientIp,
    });

    return locked;
  }

  async unlockPeriod(
    tenantId: string,
    companyId: string,
    periodCode: string,
    reason: string,
    userId: string,
    clientIp?: string,
  ): Promise<AttendancePeriod> {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestError(
        'A detailed reason (minimum 5 characters) is required to reopen a locked period',
      );
    }

    await this.ensurePeriod(tenantId, companyId, periodCode);
    const unlocked = await this.repo.unlockPeriod(tenantId, companyId, periodCode, userId, reason);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'payroll_locking',
      action: 'period_unlocked',
      entityId: unlocked.id,
      entityType: 'attendance_periods',
      newValues: { periodCode, reason },
      changedByUserId: userId,
      clientIp,
    });

    return unlocked;
  }

  async listHandoverBatches(
    tenantId: string,
    companyId: string,
  ): Promise<AttendancePayrollHandoverBatch[]> {
    return this.repo.listHandoverBatches(tenantId, companyId);
  }

  async generatePayrollHandover(
    tenantId: string,
    companyId: string,
    periodCode: string,
    format: 'csv' | 'json' | 'api_push',
    userId?: string,
    clientIp?: string,
  ): Promise<{ batch: AttendancePayrollHandoverBatch; exportData: string }> {
    const period = await this.repo.getPeriodByCode(tenantId, companyId, periodCode);
    if (!period) throw new NotFoundError(`Period ${periodCode} not found`);
    // Payroll must receive figures that can no longer change (audit ATT-05).
    if (period.status !== 'locked' && period.status !== 'finalized') {
      throw new ConflictError(
        `Lock period ${periodCode} before generating its payroll handover.`,
        'PERIOD_NOT_LOCKED',
      );
    }

    const rows = await this.payrollDays.calculatePeriod(
      tenantId,
      companyId,
      period.startDate,
      period.endDate,
    );
    const daysInMonth = daysBetweenInclusive(period.startDate, period.endDate);

    // Penalties follow the policy each employee had at the end of the period,
    // including department and employee overrides (audit ATT-35).
    const effectivePolicy = await this.resolveEffectivePolicy(
      tenantId,
      companyId,
      undefined,
      undefined,
      period.endDate,
    );
    const employeePolicies = new Map<string, EffectivePolicyResolution>();
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      const resolved = await Promise.all(
        chunk.map((r) =>
          this.resolveEffectivePolicy(
            tenantId,
            companyId,
            r.employeeId,
            r.departmentId ?? undefined,
            period.endDate,
          ),
        ),
      );
      chunk.forEach((r, idx) => employeePolicies.set(r.employeeId, resolved[idx]!));
    }

    let totalEligibleDays = 0;
    let totalPayableDays = 0;
    let totalRecommendedPenaltyUnits = 0;
    const records = rows.map((r) => {
      const employeePolicy = employeePolicies.get(r.employeeId) ?? effectivePolicy;
      const penaltyRules = employeePolicy.policy
        .penaltyRules as unknown as PenaltyRulesConfig | null;
      // 1. Attendance Facts
      const lateMarks = r.lateMarks;
      const unresolvedExceptions = r.unresolvedDays;

      // 2. Policy-derived penalty recommendation (ADVISORY, NOT DIRECT DEDUCTION OF ATTENDANCE PAYABLE DAYS)
      const penalty = penaltyRules
        ? attendanceCalculationService.calculatePenaltyUnits(lateMarks, penaltyRules)
        : {
            penaltyUnits: 0,
            triggers: 0,
            isCapped: false,
            isWarningOnly: false,
            unitType: 'none',
            explanation: 'No penalty rules configured',
          };
      const penaltyDays = penalty.penaltyUnits ?? 0;

      // Working days earned; payableDays adds the paid weekly offs on top.
      const eligibleWorkDays = r.presentDays + r.paidLeaveDays + r.holidayDays;
      const readinessStatus: 'ready' | 'blocked' | 'requires_review' =
        unresolvedExceptions > 0 || r.employmentStatus === 'suspended'
          ? 'requires_review'
          : 'ready';

      totalEligibleDays += eligibleWorkDays;
      totalPayableDays += r.payableDays;
      totalRecommendedPenaltyUnits += penaltyDays;

      return {
        employeeId: r.employeeId,
        employeeCode: r.employeeCode,
        employeeName: r.employeeName,
        department: r.departmentName ?? 'General',
        attendanceSummary: {
          totalDays: daysInMonth,
          employedDays: r.employedDays,
          scheduledDays: r.scheduledDays,
          presentDays: r.presentDays,
          halfDays: r.halfDays,
          absentDays: r.absentDays,
          approvedLeaveDays: r.paidLeaveDays + r.unpaidLeaveDays,
          paidLeaveDays: r.paidLeaveDays,
          unpaidLeaveDays: r.unpaidLeaveDays,
          approvedOdDays: r.onDutyDays,
          holidayDays: r.holidayDays,
          weeklyOffDays: r.weeklyOffDays,
          pendingDays: r.pendingDays,
          verifiedWorkedMinutes: r.workedMinutes,
          eligibleWorkDays,
          payableDays: r.payableDays,
        },
        penaltyRecommendations: [
          {
            policyVersionId: employeePolicy.policy.id || 'v1',
            reasonCode: 'LATE_ARRIVAL_PENALTY',
            occurrenceCount: lateMarks,
            dayEquivalentUnits: Math.round(penaltyDays * 10) / 10,
          },
        ],
        readiness: {
          status: readinessStatus,
          unresolvedExceptionCount: unresolvedExceptions,
        },
        calculationVersion: PAYROLL_CALCULATION_VERSION,
        // Backward-compatibility fields for consumers
        totalDays: daysInMonth,
        presentDays: r.presentDays,
        absentDays: r.absentDays,
        halfDays: r.halfDays,
        leaveDays: r.paidLeaveDays + r.unpaidLeaveDays,
        holidayDays: r.holidayDays,
        payableDays: r.payableDays,
        deductionUnits: Math.round(penaltyDays * 10) / 10,
        penaltyUnits: Math.round(penaltyDays * 10) / 10,
        workedHours: Math.round((r.workedMinutes / 60) * 10) / 10,
        lateMinutes: r.lateMinutes,
      };
    });

    const batchNumber = `PAY-HO-${periodCode}-${Date.now().toString().slice(-4)}`;
    const batch = await this.repo.createHandoverBatch(tenantId, companyId, {
      periodId: period.id,
      batchNumber,
      totalEmployees: rows.length,
      totalPayableDays: Math.round(totalPayableDays * 10) / 10,
      totalDeductionUnits: Math.round(totalRecommendedPenaltyUnits * 10) / 10,
      exportedFormat: format,
      generatedByUserId: userId,
      summarySnapshot: {
        totalEmployees: rows.length,
        totalPayableDays: Math.round(totalPayableDays * 10) / 10,
        totalEligibleWorkDays: Math.round(totalEligibleDays * 10) / 10,
        totalRecommendedPenaltyUnits: Math.round(totalRecommendedPenaltyUnits * 10) / 10,
        periodCode,
        policyVersionId: effectivePolicy.policy.id,
        calculationVersion: PAYROLL_CALCULATION_VERSION,
      },
    });

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'payroll_locking',
      action: 'payroll_handover_generated',
      entityId: batch.id,
      entityType: 'attendance_payroll_handover_batches',
      newValues: { batchNumber, format, employees: rows.length },
      changedByUserId: userId,
      clientIp,
    });

    if (format === 'json') {
      return { batch, exportData: JSON.stringify(records, null, 2) };
    }

    // CSV format
    const headers = [
      'Employee Code',
      'Employee Name',
      'Department',
      'Total Days',
      'Employed Days',
      'Working Days',
      'Present Days',
      'On Duty Days',
      'Half Days',
      'Absent Days',
      'Paid Leave Days',
      'Unpaid Leave Days (LOP)',
      'Holidays',
      'Weekly Offs',
      'Days Not Yet Completed',
      'Payable Days',
      'Verified Worked Hours',
      'Recommended Penalty Units',
      'Readiness Status',
    ];
    const csvLines = [
      headers.join(','),
      ...records.map((rec) =>
        [
          `"${rec.employeeCode}"`,
          `"${rec.employeeName}"`,
          `"${rec.department}"`,
          rec.totalDays,
          rec.attendanceSummary.employedDays,
          rec.attendanceSummary.scheduledDays,
          rec.presentDays,
          rec.attendanceSummary.approvedOdDays,
          rec.halfDays,
          rec.absentDays,
          rec.attendanceSummary.paidLeaveDays,
          rec.attendanceSummary.unpaidLeaveDays,
          rec.holidayDays,
          rec.attendanceSummary.weeklyOffDays,
          rec.attendanceSummary.pendingDays,
          rec.payableDays,
          rec.workedHours,
          rec.deductionUnits,
          rec.readiness.status,
        ].join(','),
      ),
    ];

    return { batch, exportData: csvLines.join('\n') };
  }

  /* ── 7. Audit & History ─────────────────────────────────────────── */

  async getAuditLogs(
    tenantId: string,
    companyId: string,
    filter?: SettingsAuditFilter,
  ): Promise<{ items: AttendanceSettingsAuditLog[]; total: number }> {
    return this.repo.queryAuditLogs(tenantId, companyId, filter);
  }

  /* ── 8. Shift & Roster Configuration ────────────────────────────── */

  async getShiftRosterSettings(tenantId: string, companyId: string): Promise<ShiftRosterSettings> {
    return this.repo.getShiftRosterSettings(tenantId, companyId);
  }

  async updateShiftRosterSettings(
    tenantId: string,
    companyId: string,
    input: UpdateShiftRosterSettingsInput,
    userId?: string,
    clientIp?: string,
  ): Promise<ShiftRosterSettings> {
    const prev = await this.repo.getShiftRosterSettings(tenantId, companyId);
    const updated = await this.repo.updateShiftRosterSettings(tenantId, companyId, input);
    await attendanceMonthlySummaryRepository
      .markNonLockedSummariesStale(tenantId, companyId)
      .catch(() => {});

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'general',
      action: 'roster_settings_updated',
      entityId: companyId,
      entityType: 'shift_roster_settings',
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: updated as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  async createCompanyShift(
    tenantId: string,
    companyId: string,
    input: CreateShiftInput,
    userId?: string,
    clientIp?: string,
  ): Promise<CompanyShiftTemplate> {
    if (!input.name || !input.code || !input.startTime || !input.endTime) {
      throw new BadRequestError('Shift name, code, start time, and end time are required');
    }

    const normalized = normalizeWorkingDaysWithWeeklyOff(
      input.workingDays ?? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      input.weeklyOffConfig,
    );
    if (normalized.error) {
      throw new BadRequestError(normalized.error);
    }

    const code = input.code.trim().toLowerCase();
    const { shifts } = await this.repo.getShiftRosterSettings(tenantId, companyId);
    if (shifts.some((s) => s.code.trim().toLowerCase() === code)) {
      throw new ConflictError(`A shift with code '${input.code}' already exists in this company`);
    }

    const created = await this.repo.createCompanyShift(tenantId, companyId, {
      ...input,
      workingDays: normalized.workingDays,
      weeklyOffConfig: normalized.weeklyOffConfig,
    });

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'general',
      action: 'shift_created',
      entityId: created.id,
      entityType: 'company_shifts',
      newValues: created as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return created;
  }

  async updateCompanyShift(
    tenantId: string,
    companyId: string,
    shiftId: string,
    input: UpdateShiftInput,
    userId?: string,
    clientIp?: string,
  ): Promise<CompanyShiftTemplate> {
    const prevSettings = await this.repo.getShiftRosterSettings(tenantId, companyId);
    const prevShift = prevSettings.shifts.find((s) => s.id === shiftId);
    if (!prevShift) {
      throw new NotFoundError(`Shift template '${shiftId}' was not found`);
    }

    let nextInput: UpdateShiftInput = input;
    if (input.workingDays !== undefined || input.weeklyOffConfig !== undefined) {
      const normalized = normalizeWorkingDaysWithWeeklyOff(
        input.workingDays ?? prevShift.workingDays,
        input.weeklyOffConfig ?? (input.workingDays ? undefined : prevShift.weeklyOffConfig),
      );
      if (normalized.error) {
        throw new BadRequestError(normalized.error);
      }
      nextInput = {
        ...input,
        workingDays: normalized.workingDays,
        weeklyOffConfig: normalized.weeklyOffConfig,
      };
    }

    const updated = await this.repo.updateCompanyShift(tenantId, companyId, shiftId, nextInput);
    if (!updated) {
      throw new NotFoundError(`Shift template '${shiftId}' was not found`);
    }

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'general',
      action: 'shift_updated',
      entityId: shiftId,
      entityType: 'company_shifts',
      previousValues: prevShift as unknown as Record<string, unknown>,
      newValues: updated as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return updated;
  }

  async deleteCompanyShift(
    tenantId: string,
    companyId: string,
    shiftId: string,
    userId?: string,
    clientIp?: string,
  ): Promise<{ success: boolean }> {
    const prevSettings = await this.repo.getShiftRosterSettings(tenantId, companyId);
    const prevShift = prevSettings.shifts.find((s) => s.id === shiftId);
    if (!prevShift) {
      throw new NotFoundError(`Shift template '${shiftId}' was not found`);
    }

    const success = await this.repo.deleteCompanyShift(tenantId, companyId, shiftId);

    await this.repo.recordAuditLog(tenantId, companyId, {
      category: 'general',
      action: 'shift_deleted',
      entityId: shiftId,
      entityType: 'company_shifts',
      previousValues: prevShift as unknown as Record<string, unknown>,
      changedByUserId: userId,
      clientIp,
    });

    return { success };
  }
}

export const attendanceSettingsService = new AttendanceSettingsService();
