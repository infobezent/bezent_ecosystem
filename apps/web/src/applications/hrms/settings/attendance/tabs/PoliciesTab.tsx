import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  Grid,
  Input,
  Select,
  Switch,
  Checkbox,
  Stack,
  Inline,
  Button,
  Badge,
  Alert,
  LoadingState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Modal,
  Divider,
  LocaleDatePicker,
} from '../../../../../design-system/components';
import {
  fetchAttendancePoliciesList,
  fetchEffectiveAttendancePolicy,
  createAttendancePolicy,
  updateAttendancePolicyV1,
  publishAttendancePolicy,
  fetchAttendancePolicyImpact,
  recalculateAttendanceFromDate,
  rollbackAttendancePolicyVersion,
  deleteAttendancePolicy,
} from '../../../attendance/api/attendanceApi';
import { fetchDepartments } from '../../../api/organizationMastersApi';
import { fetchEmployees } from '../../../employees/api/employeesApi';
import type {
  AttendancePolicy,
  AttendancePolicyImpact,
  EffectivePolicyResolution,
  WorkingHoursConfig,
  LateArrivalConfig,
  EarlyExitConfig,
  AutoBreakConfig,
  ScheduledBreakWindow,
  ClassificationRulesConfig,
  PenaltyRulesConfig,
  OnDutyRulesConfig,
} from '../../../attendance/types/attendance.types';
import { SettingsRow } from '../components/SettingsRow';
import { useToast } from '../../../../../platform/toast';

/**
 * Settings sections a department or employee override can set or inherit,
 * and the policy fields each one holds (audit ATT-09).
 */
type OverrideSection =
  | 'workingHours'
  | 'lateArrival'
  | 'earlyExit'
  | 'classification'
  | 'latePenalty'
  | 'regularization'
  | 'onDuty';

const OVERRIDE_SECTION_FIELDS: Record<OverrideSection, string[]> = {
  workingHours: [
    'fullDayThresholdHours',
    'halfDayThresholdHours',
    'breakDeductionMethod',
    'classificationRules.workingHoursConfig',
    'classificationRules.autoBreakConfig',
  ],
  lateArrival: [
    'enableLateTracking',
    'gracePeriodMinutes',
    'classificationRules.lateArrivalConfig',
  ],
  earlyExit: ['enableEarlyExitTracking', 'classificationRules.earlyExitConfig'],
  classification: ['missingPunchPolicy', 'classificationRules'],
  latePenalty: ['penaltyRules'],
  regularization: ['allowRegularization', 'regularizationCutoffDays', 'requiresApproval'],
  onDuty: ['odRules'],
};

const ALL_OVERRIDE_SECTIONS = Object.keys(OVERRIDE_SECTION_FIELDS) as OverrideSection[];

/** The sections an override sets; no list (older overrides) means all of them. */
const sectionsFromFields = (fields: string[] | null | undefined): Set<OverrideSection> =>
  new Set(
    fields == null
      ? ALL_OVERRIDE_SECTIONS
      : ALL_OVERRIDE_SECTIONS.filter((section) =>
          OVERRIDE_SECTION_FIELDS[section].some((field) => fields.includes(field)),
        ),
  );

const LEVEL_LABEL: Record<string, string> = {
  employee: 'Employee',
  department: 'Department',
  company: 'Company',
  default: 'System Default',
};

export interface PoliciesTabProps {
  onNavigateTab?: (tab: 'shifts') => void;
}

export function PoliciesTab({ onNavigateTab }: PoliciesTabProps = {}) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Policy List & Selection
  const [policies, setPolicies] = useState<AttendancePolicy[]>([]);
  const [activePolicyId, setActivePolicyId] = useState<string | null>(null);
  const [effectiveResolution, setEffectiveResolution] = useState<EffectivePolicyResolution | null>(
    null,
  );

  // Departments & Employees for Scope selection
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; fullName: string }>>([]);

  // Selected Scope View filter
  const [selectedScope, setSelectedScope] = useState<'company' | 'department' | 'employee'>(
    'company',
  );
  const [selectedScopeId, setSelectedScopeId] = useState<string>('');

  // Accordion Expand/Collapse state (Working hours open by default)
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    workingHours: true,
    lateArrival: false,
    earlyExit: false,
    classification: false,
    latePenalty: false,
    assignment: false,
    onDuty: false,
  });

  // Policy Form State
  const [policyName, setPolicyName] = useState('Standard Corporate Attendance Policy');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('published');
  const [version, setVersion] = useState<number>(1);
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));

  // 1. Working Hours Policy
  const [fullDayHours, setFullDayHours] = useState('8.00');
  const [halfDayHours, setHalfDayHours] = useState('4.00');
  const [workingHoursMode, setWorkingHoursMode] = useState<'fixed_policy' | 'shift_based'>(
    'fixed_policy',
  );
  const [netOrGross, setNetOrGross] = useState<'net' | 'gross'>('net');
  const [breakDeductionMethod, setBreakDeductionMethod] = useState<'scheduled' | 'actual' | 'none'>(
    'scheduled',
  );

  // 1a. Auto Break System State
  const [enableAutoDeduction, setEnableAutoDeduction] = useState(false);
  const [minWorkHoursForAutoDeduction, setMinWorkHoursForAutoDeduction] = useState(5);
  const [autoDeductionMinutes, setAutoDeductionMinutes] = useState(60);
  const [enableAutoEndBreak, setEnableAutoEndBreak] = useState(false);
  const [maxBreakDurationMinutes, setMaxBreakDurationMinutes] = useState(60);
  const [autoEndBreakOnCheckOut, setAutoEndBreakOnCheckOut] = useState(true);
  const [enableScheduledWindows, setEnableScheduledWindows] = useState(false);
  const [scheduledWindows, setScheduledWindows] = useState<ScheduledBreakWindow[]>([
    {
      id: 'coffee',
      label: 'Coffee break',
      startTime: '10:30',
      endTime: '10:45',
      durationMinutes: 15,
    },
    {
      id: 'lunch',
      label: 'Lunch break',
      startTime: '13:00',
      endTime: '13:45',
      durationMinutes: 45,
    },
    { id: 'tea', label: 'Tea break', startTime: '16:00', endTime: '16:15', durationMinutes: 15 },
  ]);

  // 1b. Shift Allocation Automation State
  const [shiftAssignmentMode, setShiftAssignmentMode] = useState<
    'roster_assigned' | 'auto_detect_punch'
  >('roster_assigned');
  const [shiftMatchingWindowMinutes, setShiftMatchingWindowMinutes] = useState(60);
  const [fallbackShiftName, setFallbackShiftName] = useState('Standard General Shift');
  const [allowOvernightSpanning, setAllowOvernightSpanning] = useState(true);

  // 2. Late Arrival Policy
  const [enableLateTracking, setEnableLateTracking] = useState(true);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(15);
  const [lateCountingMode, setLateCountingMode] = useState<'after_grace' | 'from_start'>(
    'after_grace',
  );
  const [extendedLateThresholdMinutes, setExtendedLateThresholdMinutes] = useState(60);
  const [extendedLateAction, setExtendedLateAction] = useState<
    'flag_review' | 'half_day' | 'mark_absent' | 'none'
  >('flag_review');

  // 3. Early Exit Policy
  const [enableEarlyExitTracking, setEnableEarlyExitTracking] = useState(true);
  const [earlyExitGraceMinutes, setEarlyExitGraceMinutes] = useState(10);
  const [extendedEarlyExitThresholdMinutes, setExtendedEarlyExitThresholdMinutes] = useState(60);
  const [extendedEarlyExitAction, setExtendedEarlyExitAction] = useState<
    'flag_review' | 'half_day' | 'mark_absent' | 'none'
  >('flag_review');

  // 4. Attendance Classification
  const [thresholdMode, setThresholdMode] = useState<'fixed_hours' | 'percentage_of_shift'>(
    'fixed_hours',
  );
  const [fullDayPercentage, setFullDayPercentage] = useState(100);
  const [halfDayPercentage, setHalfDayPercentage] = useState(50);
  const [belowMinimumAction, setBelowMinimumAction] = useState<
    'absent' | 'half_day' | 'flag_exception'
  >('absent');
  const [missingPunchPolicy, setMissingPunchPolicy] = useState<
    'mark_absent' | 'half_day' | 'flag_exception' | 'none'
  >('flag_exception');

  // 5. Late Penalty Rules
  const [penaltyEnabled, setPenaltyEnabled] = useState(true);
  const [lateMarksThreshold, setLateMarksThreshold] = useState(3);
  const [penaltyUnit, setPenaltyUnit] = useState<PenaltyRulesConfig['penaltyUnit']>('half_day');
  const [penaltyPeriod, setPenaltyPeriod] =
    useState<PenaltyRulesConfig['period']>('calendar_month');
  const [penaltyIsRepeating, setPenaltyIsRepeating] = useState(true);
  const [maxPenaltyUnits, setMaxPenaltyUnits] = useState<string>('2.0');
  const [monthlyGraceAllowanceCount, setMonthlyGraceAllowanceCount] = useState<string>('');
  const [hourlySlabEnabled, setHourlySlabEnabled] = useState(false);
  const [hourlyThresholdMins, setHourlyThresholdMins] = useState(30);
  const [hourlyFirstSlabMins, setHourlyFirstSlabMins] = useState(60);
  const [hourlyFirstPenaltyHrs, setHourlyFirstPenaltyHrs] = useState(1);
  const [hourlyStepMins, setHourlyStepMins] = useState(30);
  const [hourlyStepPenaltyHrs, setHourlyStepPenaltyHrs] = useState(1);
  const [earlyAllowanceEnabled, setEarlyAllowanceEnabled] = useState(false);
  const [earlyAllowanceMaxCount, setEarlyAllowanceMaxCount] = useState(1);
  const [earlyAllowanceMaxMins, setEarlyAllowanceMaxMins] = useState(60);

  // 6. Policy Assignment & Overrides
  const [allowRegularization, setAllowRegularization] = useState(true);
  const [regularizationCutoffDays, setRegularizationCutoffDays] = useState(7);
  const [requiresApproval, setRequiresApproval] = useState(true);

  // 7. On-Duty (OD) Policy
  const [odEnabled, setOdEnabled] = useState(true);
  const [odTypes, setOdTypes] = useState<string[]>([
    'Client Visit',
    'Site Inspection',
    'Business Travel',
    'Training',
    'Field Work',
  ]);
  const [newOdTypeInput, setNewOdTypeInput] = useState('');
  const [odAllowFullDay, setOdAllowFullDay] = useState(true);
  const [odAllowHalfDay, setOdAllowHalfDay] = useState(true);
  const [odAllowHourly, setOdAllowHourly] = useState(false);
  const [odAllowMultiDay, setOdAllowMultiDay] = useState(true);
  const [odCreditTreatment, setOdCreditTreatment] = useState<'count_as_present' | 'verified_hours'>(
    'count_as_present',
  );
  const [odPunchRule, setOdPunchRule] = useState<'exempt' | 'required_at_location'>('exempt');
  const [odExemptGeofence, setOdExemptGeofence] = useState(true);
  const [odAdvanceDays, setOdAdvanceDays] = useState(2);
  const [odBackdatedDays, setOdBackdatedDays] = useState(3);
  const [odRequiresApproval, setOdRequiresApproval] = useState(true);
  const [odRequiresReason, setOdRequiresReason] = useState(true);
  const [odRequiresEvidence, setOdRequiresEvidence] = useState(false);

  // Dirty State Detection
  const [isDirty, setIsDirty] = useState(false);

  // Review & Publish Modal
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [publishReason, setPublishReason] = useState('');
  const [publishEffectiveDate, setPublishEffectiveDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  // Override sections set at this scope, and what the scope inherits (audit ATT-09)
  const [overriddenSections, setOverriddenSections] = useState<Set<OverrideSection>>(
    () => new Set(ALL_OVERRIDE_SECTIONS),
  );
  const [inheritedResolution, setInheritedResolution] = useState<EffectivePolicyResolution | null>(
    null,
  );
  const isOverrideScope = selectedScope !== 'company';
  const inheritsSection = (section: OverrideSection) =>
    isOverrideScope && !overriddenSections.has(section);

  // What publishing from the chosen date changes (audit ATT-11/21)
  const [publishImpact, setPublishImpact] = useState<AttendancePolicyImpact | null>(null);
  const [recalcOffer, setRecalcOffer] = useState<AttendancePolicyImpact | null>(null);
  const [recalcProgress, setRecalcProgress] = useState<string | null>(null);
  const [recalculating, setRecalculating] = useState(false);

  useEffect(() => {
    if (!isPublishModalOpen || !/^\d{4}-\d{2}-\d{2}$/.test(publishEffectiveDate)) {
      setPublishImpact(null);
      return;
    }
    let cancelled = false;
    fetchAttendancePolicyImpact({
      scope: selectedScope,
      scopeId: selectedScope === 'company' ? null : selectedScopeId,
      effectiveFrom: publishEffectiveDate,
    })
      .then((impact) => {
        if (!cancelled) setPublishImpact(impact);
      })
      .catch(() => {
        if (!cancelled) setPublishImpact(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isPublishModalOpen, publishEffectiveDate, selectedScope, selectedScopeId]);

  const handleRecalculateFromDate = async (impact: AttendancePolicyImpact) => {
    setRecalculating(true);
    setError(null);
    const totals = { recalculated: 0, skippedLocked: 0, skippedCorrected: 0, failed: 0 };
    try {
      let after: { date: string; employeeId: string } | null = null;
      do {
        const batch = await recalculateAttendanceFromDate({
          scope: impact.scope,
          scopeId: impact.scopeId,
          effectiveFrom: impact.effectiveFrom,
          after,
        });
        totals.recalculated += batch.recalculated;
        totals.skippedLocked += batch.skippedLocked;
        totals.skippedCorrected += batch.skippedCorrected;
        totals.failed += batch.failed.length;
        after = batch.next;
        setRecalcProgress(
          `Recalculated ${totals.recalculated} days${batch.remaining > 0 ? `, ${batch.remaining} to go` : ''}...`,
        );
      } while (after);
      toast.success(
        `Recalculated ${totals.recalculated} days from ${impact.effectiveFrom}. Skipped ${totals.skippedCorrected} hand-corrected and ${totals.skippedLocked} locked days.` +
          (totals.failed > 0 ? ` ${totals.failed} days could not be recalculated.` : ''),
      );
      setRecalcOffer(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to recalculate attendance');
    } finally {
      setRecalculating(false);
      setRecalcProgress(null);
    }
  };
  // Delete Draft Override Modal
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Toggle Accordion section
  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  // Load Policies and scope entities
  // Fills the form from a policy; with `only`, just those sections (audit ATT-09).
  const applyPolicyValues = useCallback(
    (pol: AttendancePolicy, only?: ReadonlySet<OverrideSection>) => {
      const want = (section: OverrideSection) => !only || only.has(section);
      const rules = pol.classificationRules;

      if (want('workingHours')) {
        setFullDayHours(String(pol.fullDayThresholdHours ?? '8.00'));
        setHalfDayHours(String(pol.halfDayThresholdHours ?? '4.00'));
        setBreakDeductionMethod(pol.breakDeductionMethod || 'scheduled');
        if (rules?.workingHoursConfig) {
          const wh = rules.workingHoursConfig;
          setWorkingHoursMode(wh.workingHoursMode || 'fixed_policy');
          setNetOrGross(wh.netOrGross || 'net');
          setShiftAssignmentMode(wh.shiftAssignmentMode || 'roster_assigned');
          setShiftMatchingWindowMinutes(wh.shiftMatchingWindowMinutes ?? 60);
          setFallbackShiftName(wh.fallbackShiftName || 'Standard General Shift');
          setAllowOvernightSpanning(wh.allowOvernightSpanning ?? true);
        }
        if (rules?.autoBreakConfig) {
          const ab = rules.autoBreakConfig;
          setEnableAutoDeduction(ab.enableAutoDeduction ?? false);
          setMinWorkHoursForAutoDeduction(ab.minWorkHoursForAutoDeduction ?? 5);
          setAutoDeductionMinutes(ab.autoDeductionMinutes ?? 60);
          setEnableAutoEndBreak(ab.enableAutoEndBreak ?? false);
          setMaxBreakDurationMinutes(ab.maxBreakDurationMinutes ?? 60);
          setAutoEndBreakOnCheckOut(ab.autoEndBreakOnCheckOut ?? true);
          setEnableScheduledWindows(ab.enableScheduledWindows ?? false);
          if (ab.scheduledWindows && ab.scheduledWindows.length > 0) {
            setScheduledWindows(ab.scheduledWindows);
          }
        }
      }

      if (want('lateArrival')) {
        setEnableLateTracking(pol.enableLateTracking ?? true);
        setGracePeriodMinutes(pol.gracePeriodMinutes ?? 15);
        if (rules?.lateArrivalConfig) {
          setLateCountingMode(rules.lateArrivalConfig.countingMode || 'after_grace');
          setExtendedLateThresholdMinutes(
            rules.lateArrivalConfig.extendedLateThresholdMinutes ?? 60,
          );
          setExtendedLateAction(rules.lateArrivalConfig.extendedLateAction || 'flag_review');
        }
      }

      if (want('earlyExit')) {
        setEnableEarlyExitTracking(pol.enableEarlyExitTracking ?? true);
        if (rules?.earlyExitConfig) {
          setEarlyExitGraceMinutes(rules.earlyExitConfig.graceMinutes ?? 10);
          setExtendedEarlyExitThresholdMinutes(
            rules.earlyExitConfig.extendedEarlyExitThresholdMinutes ?? 60,
          );
          setExtendedEarlyExitAction(
            rules.earlyExitConfig.extendedEarlyExitAction || 'flag_review',
          );
        }
      }

      if (want('classification')) {
        setMissingPunchPolicy(pol.missingPunchPolicy || 'flag_exception');
        if (rules) {
          setThresholdMode(rules.thresholdMode || 'fixed_hours');
          setFullDayPercentage(rules.fullDayPercentage ?? 100);
          setHalfDayPercentage(rules.halfDayPercentage ?? 50);
          // Policies saved before the value was aligned with the API store
          // 'mark_absent'; it means the same as 'absent'.
          const storedAction = rules.insufficientHoursAction;
          setBelowMinimumAction(
            !storedAction || storedAction === 'mark_absent' ? 'absent' : storedAction,
          );
        }
      }

      if (want('regularization')) {
        setAllowRegularization(pol.allowRegularization ?? true);
        setRegularizationCutoffDays(pol.regularizationCutoffDays ?? 7);
        setRequiresApproval(pol.requiresApproval ?? true);
      }

      if (want('latePenalty') && pol.penaltyRules) {
        setPenaltyEnabled(pol.penaltyRules.enabled ?? true);
        setLateMarksThreshold(pol.penaltyRules.lateMarksThreshold ?? 3);
        setPenaltyUnit(pol.penaltyRules.penaltyUnit || 'half_day');
        const rawPeriod = pol.penaltyRules.period as string | undefined;
        setPenaltyPeriod(
          !rawPeriod || rawPeriod === 'monthly'
            ? 'calendar_month'
            : (rawPeriod as PenaltyRulesConfig['period']),
        );
        setPenaltyIsRepeating(pol.penaltyRules.isRepeating ?? true);
        setMaxPenaltyUnits(
          pol.penaltyRules.maxPenaltyUnits != null
            ? String(pol.penaltyRules.maxPenaltyUnits)
            : '2.0',
        );
        setMonthlyGraceAllowanceCount(
          pol.penaltyRules.monthlyGraceAllowanceCount != null
            ? String(pol.penaltyRules.monthlyGraceAllowanceCount)
            : '',
        );
        const slab = pol.penaltyRules.hourlySlabDeduction;
        setHourlySlabEnabled(Boolean(slab?.enabled));
        setHourlyThresholdMins(slab?.thresholdMinutes ?? 30);
        setHourlyFirstSlabMins(slab?.firstSlabMinutes ?? 60);
        setHourlyFirstPenaltyHrs(slab?.firstSlabPenaltyHours ?? 1);
        setHourlyStepMins(slab?.stepMinutes ?? 30);
        setHourlyStepPenaltyHrs(slab?.stepPenaltyHours ?? 1);
        const earlyPerm = pol.penaltyRules.earlyDepartureAllowance;
        setEarlyAllowanceEnabled(Boolean(earlyPerm?.enabled));
        setEarlyAllowanceMaxCount(earlyPerm?.maxOccurrencesPerMonth ?? 1);
        setEarlyAllowanceMaxMins(earlyPerm?.maxMinutesPerOccurrence ?? 60);
      }

      if (want('onDuty') && pol.odRules) {
        setOdEnabled(pol.odRules.enabled ?? true);
        if (Array.isArray(pol.odRules.odTypes) && pol.odRules.odTypes.length > 0) {
          setOdTypes(pol.odRules.odTypes);
        }
        setOdAllowFullDay(pol.odRules.allowFullDay ?? true);
        setOdAllowHalfDay(pol.odRules.allowHalfDay ?? true);
        setOdAllowHourly(pol.odRules.allowHourly ?? false);
        setOdAllowMultiDay(pol.odRules.allowMultiDay ?? true);
        setOdCreditTreatment(pol.odRules.creditTreatment || 'count_as_present');
        setOdPunchRule(pol.odRules.punchRule || 'exempt');
        setOdExemptGeofence(pol.odRules.exemptFromGeofence ?? true);
        setOdAdvanceDays(pol.odRules.advanceSubmissionDays ?? 2);
        setOdBackdatedDays(pol.odRules.backdatedAllowedDays ?? 3);
        setOdRequiresApproval(pol.odRules.requiresApproval ?? true);
        setOdRequiresReason(pol.odRules.requiresReason ?? true);
        setOdRequiresEvidence(pol.odRules.requiresEvidence ?? false);
      }
    },
    [],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [policiesList, deptsRes, empsRes] = await Promise.all([
        fetchAttendancePoliciesList(),
        fetchDepartments({ status: 'all' }).catch(() => []),
        fetchEmployees({ pageSize: 100 }).catch(() => ({ data: [] })),
      ]);

      setPolicies(policiesList);

      const deptList = (Array.isArray(deptsRes) ? deptsRes : []).map(
        (d: { id: string; name: string }) => ({
          id: d.id,
          name: d.name,
        }),
      );
      setDepartments(deptList);

      const empList = (empsRes.data ?? []).map(
        (e: { id: string; firstName: string; lastName?: string | null }) => ({
          id: e.id,
          fullName: `${e.firstName} ${e.lastName || ''}`.trim(),
        }),
      );
      setEmployees(empList);

      // Resolve effective policy based on current selected scope
      const empId = selectedScope === 'employee' ? selectedScopeId : undefined;
      const deptId = selectedScope === 'department' ? selectedScopeId : undefined;
      const resolution = await fetchEffectiveAttendancePolicy({
        employeeId: empId,
        departmentId: deptId,
      });
      setEffectiveResolution(resolution);

      // Check if an explicit policy record already exists for this exact scope and scopeId
      const exactScopePolicy = policiesList.find((p) => {
        if (selectedScope === 'company') {
          return p.scope === 'company';
        }
        return p.scope === selectedScope && p.scopeId === selectedScopeId;
      });

      // Populate form state from the exact scope policy (including drafts) when present,
      // falling back to the effective resolved policy for inheritance previews.
      const pol = exactScopePolicy ?? resolution.policy;
      if (exactScopePolicy) {
        setActivePolicyId(exactScopePolicy.id);
        setPolicyName(exactScopePolicy.policyName);
        setDescription(exactScopePolicy.description || '');
        setStatus(exactScopePolicy.status === 'draft' ? 'draft' : 'published');
        setVersion(exactScopePolicy.version ?? 1);
        setEffectiveFrom(exactScopePolicy.effectiveFrom || new Date().toISOString().slice(0, 10));
      } else if (selectedScope !== 'company') {
        setActivePolicyId(null);
        setStatus('draft');
        setVersion(1);
        const entityName =
          selectedScope === 'department'
            ? deptList.find((d: { id: string; name: string }) => d.id === selectedScopeId)?.name ||
              'Department'
            : empList.find((e: { id: string; fullName: string }) => e.id === selectedScopeId)
                ?.fullName || 'Employee';
        setPolicyName(`${entityName} Attendance Policy`);
        setDescription(`Custom attendance policy override for ${entityName}`);
        setEffectiveFrom(new Date().toISOString().slice(0, 10));
      } else {
        setActivePolicyId(pol.id);
        setPolicyName(pol.policyName);
        setDescription(pol.description || '');
        setStatus(pol.status === 'draft' ? 'draft' : 'published');
        setVersion(pol.version ?? 1);
        setEffectiveFrom(pol.effectiveFrom || new Date().toISOString().slice(0, 10));
      }

      if (selectedScope === 'company') {
        setInheritedResolution(null);
        setOverriddenSections(new Set(ALL_OVERRIDE_SECTIONS));
        applyPolicyValues(pol);
      } else {
        // An override shows what it inherits in the sections it does not set.
        const inherited = await fetchEffectiveAttendancePolicy({
          employeeId: empId,
          departmentId: deptId,
          inherited: true,
        });
        const sections = exactScopePolicy
          ? sectionsFromFields(exactScopePolicy.overriddenFields)
          : new Set<OverrideSection>();
        setInheritedResolution(inherited);
        setOverriddenSections(sections);
        applyPolicyValues(inherited.policy);
        if (exactScopePolicy) applyPolicyValues(exactScopePolicy, sections);
      }

      setIsDirty(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load policy data');
    } finally {
      setLoading(false);
    }
  }, [selectedScope, selectedScopeId, applyPolicyValues]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFieldChange = () => {
    setIsDirty(true);
  };

  const handleAddOdType = () => {
    const trimmed = newOdTypeInput.trim();
    if (trimmed && !odTypes.includes(trimmed)) {
      setOdTypes([...odTypes, trimmed]);
      setNewOdTypeInput('');
      handleFieldChange();
    }
  };

  const handleRemoveOdType = (target: string) => {
    setOdTypes(odTypes.filter((t) => t !== target));
    handleFieldChange();
  };

  // Construct current form payload
  const currentPayload = useMemo(() => {
    const workingHours: WorkingHoursConfig = {
      workingHoursMode,
      fullDayHours: Number(fullDayHours),
      halfDayHours: Number(halfDayHours),
      netOrGross,
      breakDeductionMethod,
      shiftAssignmentMode,
      enableAutoShiftAllocation: shiftAssignmentMode === 'auto_detect_punch',
      shiftMatchingWindowMinutes,
      fallbackShiftName,
      allowOvernightSpanning,
    };

    const lateArrival: LateArrivalConfig = {
      enabled: enableLateTracking,
      graceMinutes: gracePeriodMinutes,
      countingMode: lateCountingMode,
      extendedLateThresholdMinutes,
      extendedLateAction,
    };

    const earlyExit: EarlyExitConfig = {
      enabled: enableEarlyExitTracking,
      graceMinutes: earlyExitGraceMinutes,
      extendedEarlyExitThresholdMinutes,
      extendedEarlyExitAction,
    };

    const autoBreakConfig: AutoBreakConfig = {
      enableAutoDeduction,
      minWorkHoursForAutoDeduction: Number(minWorkHoursForAutoDeduction) || 0,
      autoDeductionMinutes: Number(autoDeductionMinutes) || 0,
      enableAutoEndBreak,
      maxBreakDurationMinutes: Number(maxBreakDurationMinutes) || 60,
      autoEndBreakOnCheckOut,
      enableScheduledWindows,
      scheduledWindows: enableScheduledWindows ? scheduledWindows : undefined,
    };

    const classificationRules: ClassificationRulesConfig = {
      thresholdMode,
      fullDayPercentage: thresholdMode === 'percentage_of_shift' ? fullDayPercentage : undefined,
      halfDayPercentage: thresholdMode === 'percentage_of_shift' ? halfDayPercentage : undefined,
      insufficientHoursAction: belowMinimumAction,
      missingPunchPolicy,
      workingHoursConfig: workingHours,
      lateArrivalConfig: lateArrival,
      earlyExitConfig: earlyExit,
      autoBreakConfig,
    };

    const penaltyRules: PenaltyRulesConfig = {
      enabled: penaltyEnabled,
      lateMarksThreshold,
      penaltyUnit,
      period: penaltyPeriod,
      isRepeating: penaltyIsRepeating,
      maxPenaltyUnits: maxPenaltyUnits ? Number(maxPenaltyUnits) : null,
      warningOnly: penaltyUnit === 'warning_only',
      monthlyGraceAllowanceCount: monthlyGraceAllowanceCount
        ? Number(monthlyGraceAllowanceCount)
        : null,
      hourlySlabDeduction: hourlySlabEnabled
        ? {
            enabled: true,
            thresholdMinutes: Number(hourlyThresholdMins) || 30,
            firstSlabMinutes: Number(hourlyFirstSlabMins) || 60,
            firstSlabPenaltyHours: Number(hourlyFirstPenaltyHrs) || 1,
            stepMinutes: Number(hourlyStepMins) || 30,
            stepPenaltyHours: Number(hourlyStepPenaltyHrs) || 1,
            standardDayHours: Number(fullDayHours) || 8,
          }
        : null,
      earlyDepartureAllowance: earlyAllowanceEnabled
        ? {
            enabled: true,
            maxOccurrencesPerMonth: Number(earlyAllowanceMaxCount) || 1,
            maxMinutesPerOccurrence: Number(earlyAllowanceMaxMins) || 60,
          }
        : null,
    };

    const odRules: OnDutyRulesConfig = {
      enabled: odEnabled,
      odTypes,
      allowFullDay: odAllowFullDay,
      allowHalfDay: odAllowHalfDay,
      allowHourly: odAllowHourly,
      allowMultiDay: odAllowMultiDay,
      creditTreatment: odCreditTreatment,
      punchRule: odPunchRule,
      exemptFromGeofence: odExemptGeofence,
      advanceSubmissionDays: odAdvanceDays,
      backdatedAllowedDays: odBackdatedDays,
      requiresApproval: odRequiresApproval,
      requiresReason: odRequiresReason,
      requiresEvidence: odRequiresEvidence,
      countAsPresent: odCreditTreatment === 'count_as_present',
    };

    return {
      policyName,
      scope: selectedScope,
      scopeId: selectedScope === 'company' ? null : selectedScopeId,
      description,
      status,
      fullDayThresholdHours: Number(fullDayHours),
      halfDayThresholdHours: Number(halfDayHours),
      breakDeductionMethod,
      enableLateTracking,
      gracePeriodMinutes,
      enableEarlyExitTracking,
      missingPunchPolicy,
      allowRegularization,
      regularizationCutoffDays,
      requiresApproval,
      effectiveFrom,
      classificationRules,
      penaltyRules,
      odRules,
      captureMethods: ['web', 'mobile', 'biometric'],
      // An override sends the fields of the sections it sets; the rest are
      // inherited (audit ATT-09).
      ...(selectedScope === 'company'
        ? {}
        : {
            overriddenFields: ALL_OVERRIDE_SECTIONS.filter((section) =>
              overriddenSections.has(section),
            ).flatMap((section) => OVERRIDE_SECTION_FIELDS[section]),
          }),
    };
  }, [
    overriddenSections,
    policyName,
    selectedScope,
    selectedScopeId,
    description,
    status,
    fullDayHours,
    halfDayHours,
    breakDeductionMethod,
    enableAutoDeduction,
    minWorkHoursForAutoDeduction,
    autoDeductionMinutes,
    enableAutoEndBreak,
    maxBreakDurationMinutes,
    autoEndBreakOnCheckOut,
    enableScheduledWindows,
    scheduledWindows,
    enableLateTracking,
    gracePeriodMinutes,
    enableEarlyExitTracking,
    missingPunchPolicy,
    allowRegularization,
    regularizationCutoffDays,
    requiresApproval,
    effectiveFrom,
    thresholdMode,
    fullDayPercentage,
    halfDayPercentage,
    belowMinimumAction,
    workingHoursMode,
    netOrGross,
    shiftAssignmentMode,
    shiftMatchingWindowMinutes,
    fallbackShiftName,
    allowOvernightSpanning,
    lateCountingMode,
    extendedLateThresholdMinutes,
    extendedLateAction,
    earlyExitGraceMinutes,
    extendedEarlyExitThresholdMinutes,
    extendedEarlyExitAction,
    penaltyEnabled,
    lateMarksThreshold,
    penaltyUnit,
    penaltyPeriod,
    penaltyIsRepeating,
    monthlyGraceAllowanceCount,
    hourlySlabEnabled,
    hourlyThresholdMins,
    hourlyFirstSlabMins,
    hourlyFirstPenaltyHrs,
    hourlyStepMins,
    hourlyStepPenaltyHrs,
    earlyAllowanceEnabled,
    earlyAllowanceMaxCount,
    earlyAllowanceMaxMins,
    maxPenaltyUnits,
    odEnabled,
    odTypes,
    odAllowFullDay,
    odAllowHalfDay,
    odAllowHourly,
    odAllowMultiDay,
    odCreditTreatment,
    odPunchRule,
    odExemptGeofence,
    odAdvanceDays,
    odBackdatedDays,
    odRequiresApproval,
    odRequiresReason,
    odRequiresEvidence,
  ]);

  // Handle Save Draft
  const handleSaveDraft = async () => {
    if (!policyName.trim()) {
      setError('Policy name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (activePolicyId && status === 'draft') {
        await updateAttendancePolicyV1(activePolicyId, {
          ...currentPayload,
          status: 'draft',
        });
        toast.success('Policy draft saved successfully.');
      } else {
        const created = await createAttendancePolicy({
          ...currentPayload,
          status: 'draft',
        });
        setActivePolicyId(created.id);
        setStatus('draft');
        toast.success(
          activePolicyId
            ? 'New policy draft version created successfully.'
            : 'New override policy draft created successfully.',
        );
      }
      setIsDirty(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  // Handle Publish
  const handleConfirmPublish = async () => {
    if (!publishReason.trim()) {
      setError('A mandatory change reason is required to publish policy changes for audit trails.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let targetId = activePolicyId;
      if (!targetId || status !== 'draft') {
        const created = await createAttendancePolicy({
          ...currentPayload,
          status: 'draft',
        });
        targetId = created.id;
      } else {
        await updateAttendancePolicyV1(targetId, {
          ...currentPayload,
          status: 'draft',
        });
      }

      const published = await publishAttendancePolicy(targetId, {
        changeReason: publishReason,
        effectiveFrom: publishEffectiveDate,
      });

      toast.success(
        `Policy successfully published as version v${published.version} (Effective from ${published.effectiveFrom}).`,
      );
      // Days already recorded keep their old result until recalculated.
      if (publishImpact && publishImpact.recalculableDays > 0) {
        setRecalcOffer({ ...publishImpact, effectiveFrom: published.effectiveFrom });
      }
      setIsPublishModalOpen(false);
      setPublishReason('');
      setIsDirty(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to publish attendance policy');
    } finally {
      setSaving(false);
    }
  };

  // Handle Rollback
  const handleRollback = async (target: AttendancePolicy) => {
    if (
      !window.confirm(
        `Rollback to policy snapshot v${target.version}? This creates a new published version reflecting this snapshot.`,
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await rollbackAttendancePolicyVersion(target.id);
      toast.success(`Restored policy snapshot from v${target.version} as the new active version.`);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to rollback policy');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!activePolicyId) return;
    setSaving(true);
    setError(null);
    try {
      await deleteAttendancePolicy(activePolicyId);
      setIsDeleteModalOpen(false);
      toast.success(`Draft override policy "${policyName}" deleted.`);
      setSelectedScope('company');
      setSelectedScopeId('');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete draft policy');
    } finally {
      setSaving(false);
    }
  };

  // Helper for provenance badge
  const renderProvenanceBadge = (fieldKey: string) => {
    const prov = effectiveResolution?.provenance?.[fieldKey];
    if (prov === 'employee') {
      return (
        <Badge variant="warning" size="sm">
          Employee Override
        </Badge>
      );
    }
    if (prov === 'department') {
      return (
        <Badge variant="info" size="sm">
          Department Override
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" size="sm">
        Company Default
      </Badge>
    );
  };

  const handleOverrideToggle = (section: OverrideSection, override: boolean) => {
    const next = new Set(overriddenSections);
    if (override) {
      next.add(section);
    } else {
      next.delete(section);
      // Show the inherited values again for this section.
      if (inheritedResolution) applyPolicyValues(inheritedResolution.policy, new Set([section]));
    }
    setOverriddenSections(next);
    handleFieldChange();
  };

  // Company scope: where each value comes from. Override scope: whether this
  // section is set here or inherited, with a switch (audit ATT-09).
  const renderSectionSource = (section: OverrideSection, fieldKey: string) => {
    if (!isOverrideScope) return renderProvenanceBadge(fieldKey);
    const overridden = overriddenSections.has(section);
    const from = LEVEL_LABEL[inheritedResolution?.provenance?.[fieldKey] ?? 'company'];
    return (
      <Inline gap="sm" align="center">
        <Badge
          variant={overridden ? (selectedScope === 'employee' ? 'warning' : 'info') : 'neutral'}
          size="sm"
        >
          {overridden
            ? `Set for this ${selectedScope === 'employee' ? 'employee' : 'department'}`
            : `Inherited from ${from}`}
        </Badge>
        <Switch
          id={`policy-override-${section}`}
          size="compact"
          label="Override"
          checked={overridden}
          onChange={(e) => handleOverrideToggle(section, e.target.checked)}
        />
      </Inline>
    );
  };

  if (loading) {
    return <LoadingState label="Loading Attendance Policies V1.0..." />;
  }

  return (
    <Stack gap="lg">
      {error && <Alert variant="error">{error}</Alert>}

      {/* Scope Selector & Actions Card */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>Attendance Policies</CardTitle>
              <Badge variant={status === 'published' ? 'success' : 'warning'} size="sm">
                v{version} ({status === 'published' ? 'Published' : 'Draft'})
              </Badge>
              <span className="bezent-text-hint">Effective: {effectiveFrom}</span>
            </Inline>
            <Inline gap="sm" align="center">
              {activePolicyId && status === 'draft' && selectedScope !== 'company' && (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={saving}
                  onClick={() => setIsDeleteModalOpen(true)}
                >
                  Delete Draft
                </Button>
              )}
              <Button variant="outline" size="sm" disabled={saving} onClick={handleSaveDraft}>
                Save Draft
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={saving}
                onClick={() => {
                  // A version that already took effect cannot be replaced, so
                  // suggest today unless this policy starts later.
                  const today = new Date().toISOString().slice(0, 10);
                  setPublishEffectiveDate(effectiveFrom > today ? effectiveFrom : today);
                  setIsPublishModalOpen(true);
                }}
              >
                Review & Publish
              </Button>
            </Inline>
          </Inline>
        </CardHeader>

        <Stack gap="md">
          <Alert variant="info">
            <Inline justify="between" align="center" gap="md">
              <span>
                <strong>Workweek &amp; Holiday Rules:</strong> Working days (Mon–Sun) are configured
                per shift template under <strong>Shifts &amp; Rosters</strong>. Public holiday
                calendars are managed under <strong>Settings → Leave / Holiday Calendar</strong>.
              </span>
              {onNavigateTab && (
                <Button variant="outline" size="sm" onClick={() => onNavigateTab('shifts')}>
                  Open Shifts Tab
                </Button>
              )}
            </Inline>
          </Alert>
          <Grid columns={3} gap="md">
            <div>
              <label className="bezent-label">Effective Scope</label>
              <Select
                value={selectedScope}
                onChange={(e) => {
                  setSelectedScope(e.target.value as 'company' | 'department' | 'employee');
                  setSelectedScopeId('');
                }}
                options={[
                  { value: 'company', label: 'Company Default Policy' },
                  { value: 'department', label: 'Department Override' },
                  { value: 'employee', label: 'Employee Override' },
                ]}
              />
            </div>

            {selectedScope === 'department' && (
              <div>
                <label className="bezent-label">Department Target</label>
                <Select
                  value={selectedScopeId}
                  onChange={(e) => setSelectedScopeId(e.target.value)}
                  options={[
                    { value: '', label: '-- Select Department --' },
                    ...departments.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              </div>
            )}

            {selectedScope === 'employee' && (
              <div>
                <label className="bezent-label">Employee Target</label>
                <Select
                  value={selectedScopeId}
                  onChange={(e) => setSelectedScopeId(e.target.value)}
                  options={[
                    { value: '', label: '-- Select Employee --' },
                    ...employees.map((e) => ({ value: e.id, label: e.fullName })),
                  ]}
                />
              </div>
            )}

            <div>
              <label className="bezent-label">Policy Name</label>
              <Input
                value={policyName}
                onChange={(e) => {
                  setPolicyName(e.target.value);
                  handleFieldChange();
                }}
                placeholder="Standard Corporate Attendance Policy"
              />
            </div>
          </Grid>

          {isDirty && (
            <Alert variant="warning">
              <Inline justify="between" align="center">
                <span>You have unsaved changes. Review your updates before publishing.</span>
                <Button size="sm" variant="ghost" onClick={loadData}>
                  Discard Changes
                </Button>
              </Inline>
            </Alert>
          )}
        </Stack>
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 1 — Working Hours Policy
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>1. Working Hours Policy</CardTitle>
              {renderSectionSource('workingHours', 'fullDayThresholdHours')}
              <Badge variant={workingHoursMode === 'shift_based' ? 'info' : 'neutral'} size="sm">
                {workingHoursMode === 'shift_based' ? 'Shift-Based' : 'Fixed Hours'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('workingHours')}>
              {expandedSections.workingHours ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.workingHours && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('workingHours')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Full Day Minimum Threshold (Hours)"
                tooltip="Minimum net worked hours required for full day credit. Fewer hours, down to the half day minimum, count as a half day. Late arrival and early exit within grace count as worked."
                control={
                  <Input
                    type="number"
                    step="0.25"
                    min="1"
                    max="24"
                    value={fullDayHours}
                    onChange={(e) => {
                      setFullDayHours(e.target.value);
                      handleFieldChange();
                    }}
                  />
                }
              />
              <Divider spacing="sm" />

              <SettingsRow
                label="Half Day Minimum Threshold (Hours)"
                tooltip="Minimum net worked hours required for half day credit."
                control={
                  <Input
                    type="number"
                    step="0.25"
                    min="0.5"
                    max="12"
                    value={halfDayHours}
                    onChange={(e) => {
                      setHalfDayHours(e.target.value);
                      handleFieldChange();
                    }}
                  />
                }
              />
              <Divider spacing="sm" />

              <SettingsRow
                label="Working Hours Evaluation Mode"
                tooltip="Evaluate against fixed policy thresholds or scheduled shift length."
                control={
                  <Select
                    value={workingHoursMode}
                    onChange={(e) => {
                      setWorkingHoursMode(e.target.value as 'fixed_policy' | 'shift_based');
                      handleFieldChange();
                    }}
                    options={[
                      { value: 'fixed_policy', label: 'Fixed Policy Thresholds' },
                      { value: 'shift_based', label: 'Shift-Based Required Hours' },
                    ]}
                  />
                }
              />
              {workingHoursMode === 'shift_based' && (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Shift Assignment Strategy"
                    tooltip="Assign shift from predefined roster or automatically detect closest shift matching punch-in time."
                    control={
                      <Select
                        value={shiftAssignmentMode}
                        onChange={(e) => {
                          const val = e.target.value as 'roster_assigned' | 'auto_detect_punch';
                          setShiftAssignmentMode(val);
                          handleFieldChange();
                        }}
                        options={[
                          {
                            value: 'roster_assigned',
                            label: 'Fixed Roster (Pre-Assigned Shift Schedule)',
                          },
                          {
                            value: 'auto_detect_punch',
                            label: 'Auto-Shift Allocation (Punch Time Matching)',
                          },
                        ]}
                      />
                    }
                  />

                  {shiftAssignmentMode === 'auto_detect_punch' && (
                    <>
                      <Divider spacing="sm" />
                      <SettingsRow
                        label="Shift Matching Window (Minutes)"
                        tooltip="Threshold window around shift start time to allocate the shift."
                        control={
                          <Select
                            value={String(shiftMatchingWindowMinutes)}
                            onChange={(e) => {
                              setShiftMatchingWindowMinutes(Number(e.target.value));
                              handleFieldChange();
                            }}
                            options={[
                              { value: '30', label: '±30 Minutes' },
                              { value: '45', label: '±45 Minutes' },
                              { value: '60', label: '±60 Minutes (Recommended)' },
                              { value: '90', label: '±90 Minutes' },
                              { value: '120', label: '±120 Minutes (2 Hours)' },
                            ]}
                          />
                        }
                      />

                      <Divider spacing="sm" />
                      <SettingsRow
                        label="Unscheduled Fallback Shift"
                        tooltip="Fallback shift allocated when employee punches outside all matching windows."
                        control={
                          <Input
                            value={fallbackShiftName}
                            onChange={(e) => {
                              setFallbackShiftName(e.target.value);
                              handleFieldChange();
                            }}
                            placeholder="e.g. Standard General Shift (09:00 - 18:00)"
                          />
                        }
                      />

                      <Divider spacing="sm" />
                      <SettingsRow
                        label="Allow Overnight Shift Spanning"
                        tooltip="Permits automatic matching of night shifts that cross midnight."
                        control={
                          <Switch
                            checked={allowOvernightSpanning}
                            onChange={(e) => {
                              setAllowOvernightSpanning(e.target.checked);
                              handleFieldChange();
                            }}
                          />
                        }
                      />
                    </>
                  )}
                </>
              )}
              <Divider spacing="sm" />

              <SettingsRow
                label="Worked Hours Calculation"
                tooltip="Calculate net hours by deducting breaks or gross span."
                control={
                  <Select
                    value={netOrGross}
                    onChange={(e) => {
                      setNetOrGross(e.target.value as 'net' | 'gross');
                      handleFieldChange();
                    }}
                    options={[
                      { value: 'net', label: 'Net Worked Hours (Deduct break duration)' },
                      { value: 'gross', label: 'Gross Duration (Raw check-in to check-out)' },
                    ]}
                  />
                }
              />
              <Divider spacing="sm" />

              <SettingsRow
                label="Break Deduction Method"
                tooltip="Scheduled break deduction or actual recorded break punches."
                control={
                  <Select
                    value={breakDeductionMethod}
                    onChange={(e) => {
                      setBreakDeductionMethod(e.target.value as 'scheduled' | 'actual' | 'none');
                      handleFieldChange();
                    }}
                    options={[
                      { value: 'scheduled', label: 'Shift Scheduled Breaks' },
                      { value: 'actual', label: 'Actual Recorded Breaks' },
                      { value: 'none', label: 'No Break Deduction' },
                    ]}
                  />
                }
              />
              <Divider spacing="sm" />

              <SettingsRow
                label="Auto-Deduct Break (No Punch Fallback)"
                tooltip="Automatically deduct break minutes once worked hours cross the minimum threshold if no manual break punches are recorded."
                control={
                  <Switch
                    checked={enableAutoDeduction}
                    onChange={(e) => {
                      setEnableAutoDeduction(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />
              {enableAutoDeduction && (
                <Grid columns={2} gap="md">
                  <Input
                    label="Min Work Hours for Auto-Deduction"
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={String(minWorkHoursForAutoDeduction)}
                    onChange={(e) => {
                      setMinWorkHoursForAutoDeduction(Number(e.target.value));
                      handleFieldChange();
                    }}
                  />
                  <Input
                    label="Auto Deduction Minutes (0 = Shift Break)"
                    type="number"
                    min={0}
                    max={480}
                    value={String(autoDeductionMinutes)}
                    onChange={(e) => {
                      setAutoDeductionMinutes(Number(e.target.value));
                      handleFieldChange();
                    }}
                  />
                </Grid>
              )}
              <Divider spacing="sm" />

              <SettingsRow
                label="Auto-End Forgotten Break"
                tooltip="Automatically end an open break once it exceeds the maximum allowed duration or when the employee checks out."
                control={
                  <Switch
                    checked={enableAutoEndBreak}
                    onChange={(e) => {
                      setEnableAutoEndBreak(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />
              {enableAutoEndBreak && (
                <Stack gap="sm">
                  <Grid columns={2} gap="md">
                    <Input
                      label="Max Break Duration (Minutes)"
                      type="number"
                      min={1}
                      max={480}
                      value={String(maxBreakDurationMinutes)}
                      onChange={(e) => {
                        setMaxBreakDurationMinutes(Number(e.target.value));
                        handleFieldChange();
                      }}
                    />
                    <SettingsRow
                      label="Auto-End Break on Check-Out"
                      tooltip="Automatically record Break End if the employee checks out while still on break."
                      control={
                        <Switch
                          checked={autoEndBreakOnCheckOut}
                          onChange={(e) => {
                            setAutoEndBreakOnCheckOut(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                      }
                    />
                  </Grid>
                </Stack>
              )}
              <Divider spacing="sm" />

              <SettingsRow
                label="Scheduled Break Windows"
                tooltip="Define fixed break windows to sync ESS Break Timer allowances and daily break calculations."
                control={
                  <Switch
                    checked={enableScheduledWindows}
                    onChange={(e) => {
                      setEnableScheduledWindows(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />
              {enableScheduledWindows && (
                <Stack gap="sm">
                  {scheduledWindows.map((win, idx) => (
                    <Grid key={win.id} columns={5} gap="sm">
                      <Input
                        label={idx === 0 ? 'Label' : undefined}
                        value={win.label}
                        placeholder="Coffee break"
                        onChange={(e) => {
                          const next = [...scheduledWindows];
                          next[idx] = { ...win, label: e.target.value };
                          setScheduledWindows(next);
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label={idx === 0 ? 'Start' : undefined}
                        type="time"
                        value={win.startTime}
                        onChange={(e) => {
                          const next = [...scheduledWindows];
                          next[idx] = { ...win, startTime: e.target.value };
                          setScheduledWindows(next);
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label={idx === 0 ? 'End' : undefined}
                        type="time"
                        value={win.endTime}
                        onChange={(e) => {
                          const next = [...scheduledWindows];
                          next[idx] = { ...win, endTime: e.target.value };
                          setScheduledWindows(next);
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label={idx === 0 ? 'Duration (m)' : undefined}
                        type="number"
                        min={1}
                        max={240}
                        value={String(win.durationMinutes)}
                        onChange={(e) => {
                          const next = [...scheduledWindows];
                          next[idx] = { ...win, durationMinutes: Number(e.target.value) };
                          setScheduledWindows(next);
                          handleFieldChange();
                        }}
                      />
                      <Inline align="end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setScheduledWindows(scheduledWindows.filter((_, i) => i !== idx));
                            handleFieldChange();
                          }}
                        >
                          Remove
                        </Button>
                      </Inline>
                    </Grid>
                  ))}
                  <Inline>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setScheduledWindows([
                          ...scheduledWindows,
                          {
                            id: `win_${Date.now()}`,
                            label: 'Break',
                            startTime: '12:00',
                            endTime: '12:15',
                            durationMinutes: 15,
                          },
                        ]);
                        handleFieldChange();
                      }}
                    >
                      + Add Break Window
                    </Button>
                  </Inline>
                </Stack>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 2 — Late Arrival Policy
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>2. Late Arrival Policy</CardTitle>
              {renderSectionSource('lateArrival', 'gracePeriodMinutes')}
              <Badge variant={enableLateTracking ? 'success' : 'neutral'} size="sm">
                {enableLateTracking ? `${gracePeriodMinutes}m Grace` : 'Disabled'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('lateArrival')}>
              {expandedSections.lateArrival ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.lateArrival && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('lateArrival')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Enable Late Arrival Tracking"
                tooltip="Track late check-ins against scheduled shift start time."
                control={
                  <Switch
                    checked={enableLateTracking}
                    onChange={(e) => {
                      setEnableLateTracking(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />

              {enableLateTracking && (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Grace Period (Minutes)"
                    tooltip="Check-ins within grace are marked on-time without penalties. Used for employees without a shift template; a shift template's own grace takes precedence."
                    control={
                      <Input
                        type="number"
                        min="0"
                        max="120"
                        value={String(gracePeriodMinutes)}
                        onChange={(e) => {
                          setGracePeriodMinutes(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Late Counting Mode"
                    tooltip="Count late duration only after grace expires or from shift start."
                    control={
                      <Select
                        value={lateCountingMode}
                        onChange={(e) => {
                          setLateCountingMode(e.target.value as 'after_grace' | 'from_start');
                          handleFieldChange();
                        }}
                        options={[
                          {
                            value: 'after_grace',
                            label: 'Count Only After Grace (e.g. 9:16 with 15m grace = 1m late)',
                          },
                          {
                            value: 'from_start',
                            label: 'Count from Shift Start (e.g. 9:16 with 15m grace = 16m late)',
                          },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Extended Late Threshold (Minutes)"
                    tooltip="Arrivals beyond this threshold trigger administrative classification."
                    control={
                      <Input
                        type="number"
                        min="15"
                        max="360"
                        value={String(extendedLateThresholdMinutes)}
                        onChange={(e) => {
                          setExtendedLateThresholdMinutes(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Extended Late Action"
                    tooltip="Action taken when check-in exceeds extended late threshold."
                    control={
                      <Select
                        value={extendedLateAction}
                        onChange={(e) => {
                          setExtendedLateAction(
                            e.target.value as 'flag_review' | 'half_day' | 'mark_absent' | 'none',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'flag_review', label: 'Flag for Authorized Review' },
                          { value: 'half_day', label: 'Convert to Half Day Absent' },
                          { value: 'mark_absent', label: 'Mark Absent for the Day' },
                          { value: 'none', label: 'Standard Late Mark' },
                        ]}
                      />
                    }
                  />
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 3 — Early Exit Policy
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>3. Early Exit Policy</CardTitle>
              {renderSectionSource('earlyExit', 'enableEarlyExitTracking')}
              <Badge variant={enableEarlyExitTracking ? 'success' : 'neutral'} size="sm">
                {enableEarlyExitTracking ? `${earlyExitGraceMinutes}m Grace` : 'Disabled'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('earlyExit')}>
              {expandedSections.earlyExit ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.earlyExit && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('earlyExit')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Enable Early Exit Tracking"
                tooltip="Track departures occurring prior to scheduled shift end time."
                control={
                  <Switch
                    checked={enableEarlyExitTracking}
                    onChange={(e) => {
                      setEnableEarlyExitTracking(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />

              {enableEarlyExitTracking && (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Early Exit Grace (Minutes)"
                    tooltip="Departures within grace are treated as full-shift attendance."
                    control={
                      <Input
                        type="number"
                        min="0"
                        max="60"
                        value={String(earlyExitGraceMinutes)}
                        onChange={(e) => {
                          setEarlyExitGraceMinutes(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Extended Early Departure Threshold (Minutes)"
                    tooltip="Departures earlier than threshold trigger special classification."
                    control={
                      <Input
                        type="number"
                        min="15"
                        max="360"
                        value={String(extendedEarlyExitThresholdMinutes)}
                        onChange={(e) => {
                          setExtendedEarlyExitThresholdMinutes(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Extended Early Exit Action"
                    tooltip="Action taken when departure exceeds extended early threshold."
                    control={
                      <Select
                        value={extendedEarlyExitAction}
                        onChange={(e) => {
                          setExtendedEarlyExitAction(
                            e.target.value as 'flag_review' | 'half_day' | 'mark_absent' | 'none',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'flag_review', label: 'Flag for Authorized Review' },
                          { value: 'half_day', label: 'Convert to Half Day' },
                          { value: 'mark_absent', label: 'Mark Absent' },
                          { value: 'none', label: 'Standard Early Departure' },
                        ]}
                      />
                    }
                  />
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 4 — Attendance Classification
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>4. Attendance Classification</CardTitle>
              {renderSectionSource('classification', 'missingPunchPolicy')}
              <Badge variant="info" size="sm">
                {thresholdMode === 'percentage_of_shift' ? 'Percentage Mode' : 'Fixed Hours'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('classification')}>
              {expandedSections.classification ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.classification && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('classification')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Threshold Evaluation Mode"
                tooltip="Evaluate full and half day credit using fixed hours or shift percentage."
                control={
                  <Select
                    value={thresholdMode}
                    onChange={(e) => {
                      setThresholdMode(e.target.value as 'fixed_hours' | 'percentage_of_shift');
                      handleFieldChange();
                    }}
                    options={[
                      { value: 'fixed_hours', label: 'Fixed Hours Thresholds' },
                      { value: 'percentage_of_shift', label: 'Percentage of Assigned Shift' },
                    ]}
                  />
                }
              />

              {thresholdMode === 'percentage_of_shift' ? (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Full Day Percentage (%)"
                    tooltip="Percentage of scheduled shift required for full day credit."
                    control={
                      <Input
                        type="number"
                        min="50"
                        max="100"
                        value={String(fullDayPercentage)}
                        onChange={(e) => {
                          setFullDayPercentage(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Half Day Percentage (%)"
                    tooltip="Percentage of scheduled shift required for half day credit."
                    control={
                      <Input
                        type="number"
                        min="20"
                        max="80"
                        value={String(halfDayPercentage)}
                        onChange={(e) => {
                          setHalfDayPercentage(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                </>
              ) : (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Below-Minimum Hours Action"
                    tooltip="Status applied when worked hours fall below half day minimum threshold."
                    control={
                      <Select
                        value={belowMinimumAction}
                        onChange={(e) => {
                          setBelowMinimumAction(
                            e.target.value as 'absent' | 'half_day' | 'flag_exception',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'absent', label: 'Mark Absent Automatically' },
                          { value: 'flag_exception', label: 'Flag as Exception for Review' },
                          { value: 'half_day', label: 'Credit Half Day' },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Missing Punch Treatment"
                    tooltip="Provisional treatment for records with missing in or out punches."
                    control={
                      <Select
                        value={missingPunchPolicy}
                        onChange={(e) => {
                          setMissingPunchPolicy(
                            e.target.value as
                              'mark_absent' | 'half_day' | 'flag_exception' | 'none',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'flag_exception', label: 'Flag Exception for Review' },
                          { value: 'mark_absent', label: 'Mark Absent Immediately' },
                          { value: 'half_day', label: 'Credit Half Day' },
                        ]}
                      />
                    }
                  />
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 5 — Late Penalty Rules
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>5. Late Penalty Rules</CardTitle>
              {renderSectionSource('latePenalty', 'penaltyRules')}
              <Badge variant={penaltyEnabled ? 'warning' : 'neutral'} size="sm">
                {penaltyEnabled ? `${lateMarksThreshold} Late = 1 Unit` : 'Disabled'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('latePenalty')}>
              {expandedSections.latePenalty ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.latePenalty && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('latePenalty')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Enable Automated Late Penalty Ledger"
                tooltip="Accumulate penalty units when late-mark count reaches configured threshold."
                control={
                  <Switch
                    checked={penaltyEnabled}
                    onChange={(e) => {
                      setPenaltyEnabled(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />

              {penaltyEnabled && (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Late Marks Threshold"
                    tooltip="Count of late check-ins triggering penalty deduction."
                    control={
                      <Input
                        type="number"
                        min="1"
                        max="15"
                        value={String(lateMarksThreshold)}
                        onChange={(e) => {
                          setLateMarksThreshold(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Penalty Deduction Unit"
                    tooltip="Day-equivalent deduction unit transferred to payroll readiness."
                    control={
                      <Select
                        value={penaltyUnit}
                        onChange={(e) => {
                          setPenaltyUnit(
                            e.target.value as
                              'warning_only' | 'quarter_day' | 'half_day' | 'full_day',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'half_day', label: '0.50 Day-Equivalent Deduction' },
                          { value: 'quarter_day', label: '0.25 Day-Equivalent Deduction' },
                          { value: 'full_day', label: '1.00 Day-Equivalent Deduction' },
                          {
                            value: 'warning_only',
                            label: 'Warning Notice Only (No units deducted)',
                          },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Counting Cycle Period"
                    tooltip="Period cycle for accumulating late marks."
                    control={
                      <Select
                        value={penaltyPeriod}
                        onChange={(e) => {
                          setPenaltyPeriod(
                            e.target.value as 'calendar_month' | 'payroll_period' | 'custom_cycle',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          { value: 'calendar_month', label: 'Calendar Month (1st to month end)' },
                          { value: 'payroll_period', label: 'Payroll Period (Cycle aligned)' },
                          { value: 'custom_cycle', label: 'Custom Attendance Cycle' },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Threshold Frequency"
                    tooltip="Repeat penalty deduction for every threshold multiple or once per period."
                    control={
                      <Select
                        value={penaltyIsRepeating ? 'repeat' : 'once'}
                        onChange={(e) => {
                          setPenaltyIsRepeating(e.target.value === 'repeat');
                          handleFieldChange();
                        }}
                        options={[
                          {
                            value: 'repeat',
                            label: 'Repeat for Every Threshold (3 late = 0.5, 6 late = 1.0)',
                          },
                          { value: 'once', label: 'Once Per Period (Capped after first trigger)' },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Maximum Penalty Cap (Units)"
                    tooltip="Ceiling capping total penalty units per period."
                    control={
                      <Input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="10"
                        value={maxPenaltyUnits}
                        onChange={(e) => {
                          setMaxPenaltyUnits(e.target.value);
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Monthly Grace Allowance (Times / Month)"
                    tooltip="Max times per month an employee can use the daily grace period (leave blank for unlimited daily grace)."
                    control={
                      <Input
                        type="number"
                        min="0"
                        max="31"
                        placeholder="Unlimited"
                        value={monthlyGraceAllowanceCount}
                        onChange={(e) => {
                          setMonthlyGraceAllowanceCount(e.target.value);
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Hourly Late Salary Deduction Slabs"
                    tooltip="Deduct hourly salary for late arrivals beyond threshold (e.g. 30–60m = 1 hr, each extra 30m = +1 hr)."
                    control={
                      <Switch
                        checked={hourlySlabEnabled}
                        onChange={(e) => {
                          setHourlySlabEnabled(e.target.checked);
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  {hourlySlabEnabled && (
                    <Grid columns={3} gap="sm">
                      <Input
                        label="Start Deducting After (Mins)"
                        type="number"
                        min="1"
                        value={String(hourlyThresholdMins)}
                        onChange={(e) => {
                          setHourlyThresholdMins(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label="First Slab Up To (Mins)"
                        type="number"
                        min="1"
                        value={String(hourlyFirstSlabMins)}
                        onChange={(e) => {
                          setHourlyFirstSlabMins(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label="First Slab Deduction (Hrs)"
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={String(hourlyFirstPenaltyHrs)}
                        onChange={(e) => {
                          setHourlyFirstPenaltyHrs(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label="Each Further Step (Mins)"
                        type="number"
                        min="1"
                        value={String(hourlyStepMins)}
                        onChange={(e) => {
                          setHourlyStepMins(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label="Extra Deduction / Step (Hrs)"
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={String(hourlyStepPenaltyHrs)}
                        onChange={(e) => {
                          setHourlyStepPenaltyHrs(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    </Grid>
                  )}
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Monthly Early Departure Permission"
                    tooltip="Allow employees to leave early up to N minutes, M times per month without penalty."
                    control={
                      <Switch
                        checked={earlyAllowanceEnabled}
                        onChange={(e) => {
                          setEarlyAllowanceEnabled(e.target.checked);
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  {earlyAllowanceEnabled && (
                    <Grid columns={2} gap="sm">
                      <Input
                        label="Allowed Times / Month"
                        type="number"
                        min="1"
                        max="10"
                        value={String(earlyAllowanceMaxCount)}
                        onChange={(e) => {
                          setEarlyAllowanceMaxCount(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                      <Input
                        label="Max Early Minutes / Time"
                        type="number"
                        min="1"
                        max="240"
                        value={String(earlyAllowanceMaxMins)}
                        onChange={(e) => {
                          setEarlyAllowanceMaxMins(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    </Grid>
                  )}
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 6 — Policy Assignment & Overrides
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>6. Policy Assignment & Overrides</CardTitle>
              <Badge
                variant={
                  selectedScope === 'employee'
                    ? 'warning'
                    : selectedScope === 'department'
                      ? 'info'
                      : 'neutral'
                }
                size="sm"
              >
                {selectedScope === 'employee'
                  ? 'Employee Override'
                  : selectedScope === 'department'
                    ? 'Department Override'
                    : 'Company Baseline'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('assignment')}>
              {expandedSections.assignment ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.assignment && (
          <Stack gap="md">
            <Inline justify="between" align="center">
              <span className="bezent-text-secondary">Regularization</span>
              {renderSectionSource('regularization', 'allowRegularization')}
            </Inline>
            <fieldset
              className="bezent-settings-inherited-fields"
              disabled={inheritsSection('regularization')}
            >
              <Stack gap="xs">
                <SettingsRow
                  label="Regularization Allowed"
                  tooltip="Allow employees to submit punch correction requests."
                  control={
                    <Select
                      value={allowRegularization ? 'yes' : 'no'}
                      onChange={(e) => {
                        setAllowRegularization(e.target.value === 'yes');
                        handleFieldChange();
                      }}
                      options={[
                        { value: 'yes', label: 'Yes — Allow Correction Requests' },
                        { value: 'no', label: 'No — Disallow Corrections' },
                      ]}
                    />
                  }
                />
                <Divider spacing="sm" />

                <SettingsRow
                  label="Submission Cutoff Window (Days)"
                  tooltip="Days allowed post-occurrence to submit regularization."
                  control={
                    <Input
                      type="number"
                      min="1"
                      max="30"
                      value={String(regularizationCutoffDays)}
                      onChange={(e) => {
                        setRegularizationCutoffDays(Number(e.target.value));
                        handleFieldChange();
                      }}
                    />
                  }
                />
                <Divider spacing="sm" />

                <SettingsRow
                  label="Approval Routing"
                  tooltip="Workflow routing for regularization requests."
                  control={
                    <Select
                      value={requiresApproval ? 'approval_required' : 'direct'}
                      onChange={(e) => {
                        setRequiresApproval(e.target.value === 'approval_required');
                        handleFieldChange();
                      }}
                      options={[
                        { value: 'approval_required', label: 'Manager / HR Approval Required' },
                        { value: 'direct', label: 'Direct Auto-Finalization' },
                      ]}
                    />
                  }
                />
              </Stack>
            </fieldset>

            <Divider spacing="sm" />

            {/* Version Snapshots Table */}
            <Stack gap="xs">
              <span className="bezent-text-secondary">Published Policy Versions & Snapshots:</span>
              <Table hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Version</TableHeaderCell>
                    <TableHeaderCell>Policy Name</TableHeaderCell>
                    <TableHeaderCell>Scope</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Effective Date</TableHeaderCell>
                    <TableHeaderCell>Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {policies.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>v{p.version}</TableCell>
                      <TableCell>
                        <strong>{p.policyName}</strong>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.scope === 'employee'
                              ? 'warning'
                              : p.scope === 'department'
                                ? 'info'
                                : 'neutral'
                          }
                          size="sm"
                        >
                          {p.scope === 'employee'
                            ? `Employee: ${p.scopeId}`
                            : p.scope === 'department'
                              ? `Department: ${p.scopeId}`
                              : 'Company'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={p.status === 'published' ? 'success' : 'warning'} size="sm">
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{p.effectiveFrom}</TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={saving || p.id === activePolicyId}
                          onClick={() => handleRollback(p)}
                        >
                          Restore
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Stack>
          </Stack>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 7 — On-Duty (OD) Policy
      ───────────────────────────────────────────────────────────── */}
      <Card variant="flat">
        <CardHeader>
          <Inline justify="between" align="center">
            <Inline gap="sm" align="center">
              <CardTitle>7. On-Duty (OD) Policy</CardTitle>
              {renderSectionSource('onDuty', 'odRules')}
              <Badge variant={odEnabled ? 'success' : 'neutral'} size="sm">
                {odEnabled ? `${odTypes.length} Types Configured` : 'Disabled'}
              </Badge>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => toggleSection('onDuty')}>
              {expandedSections.onDuty ? '▲' : '▼'}
            </Button>
          </Inline>
        </CardHeader>

        {expandedSections.onDuty && (
          <fieldset
            className="bezent-settings-inherited-fields"
            disabled={inheritsSection('onDuty')}
          >
            <Stack gap="xs">
              <SettingsRow
                label="Enable On-Duty (OD) Tracking"
                tooltip="Authorize official off-site or external duties to be credited towards attendance."
                control={
                  <Switch
                    checked={odEnabled}
                    onChange={(e) => {
                      setOdEnabled(e.target.checked);
                      handleFieldChange();
                    }}
                  />
                }
              />

              {odEnabled && (
                <>
                  <Divider spacing="sm" />
                  <SettingsRow
                    label="Authorized On-Duty Types"
                    tooltip="Duty categories permitted for employee applications."
                    control={
                      <Stack gap="xs">
                        <Inline gap="xs" align="center">
                          {odTypes.map((type) => (
                            <Badge key={type} variant="info" size="sm">
                              {type}{' '}
                              <button
                                type="button"
                                className="bezent-chip-close"
                                aria-label={`Remove ${type}`}
                                onClick={() => handleRemoveOdType(type)}
                              >
                                &times;
                              </button>
                            </Badge>
                          ))}
                        </Inline>
                        <Inline gap="xs" align="center">
                          <Input
                            value={newOdTypeInput}
                            onChange={(e) => setNewOdTypeInput(e.target.value)}
                            placeholder="New OD type..."
                          />
                          <Button variant="outline" size="sm" onClick={handleAddOdType}>
                            Add
                          </Button>
                        </Inline>
                      </Stack>
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Allowed OD Durations"
                    tooltip="Permitted duration units for on-duty applications."
                    control={
                      <Inline gap="md" align="center">
                        <Checkbox
                          label="Full Day"
                          checked={odAllowFullDay}
                          onChange={(e) => {
                            setOdAllowFullDay(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                        <Checkbox
                          label="Half Day"
                          checked={odAllowHalfDay}
                          onChange={(e) => {
                            setOdAllowHalfDay(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                        <Checkbox
                          label="Hourly"
                          checked={odAllowHourly}
                          onChange={(e) => {
                            setOdAllowHourly(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                        <Checkbox
                          label="Multi-Day"
                          checked={odAllowMultiDay}
                          onChange={(e) => {
                            setOdAllowMultiDay(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                      </Inline>
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Punch Exemption & Verification"
                    tooltip="Punch requirements and geofence exemption for OD duty."
                    control={
                      <Stack gap="xs">
                        <Select
                          value={odPunchRule}
                          onChange={(e) => {
                            setOdPunchRule(e.target.value as 'exempt' | 'required_at_location');
                            handleFieldChange();
                          }}
                          options={[
                            { value: 'exempt', label: 'Exempt from Biometric & Web Punches' },
                            {
                              value: 'required_at_location',
                              label: 'Punches Required at OD Location',
                            },
                          ]}
                        />
                        <Checkbox
                          label="Exempt approved OD from office geofence"
                          checked={odExemptGeofence}
                          onChange={(e) => {
                            setOdExemptGeofence(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                      </Stack>
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Advance Submission Window (Days)"
                    tooltip="Maximum days in advance employees can apply for OD."
                    control={
                      <Input
                        type="number"
                        min="0"
                        max="30"
                        value={String(odAdvanceDays)}
                        onChange={(e) => {
                          setOdAdvanceDays(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Backdated Allowed Window (Days)"
                    tooltip="Days post-duty employee may submit retrospective request."
                    control={
                      <Input
                        type="number"
                        min="0"
                        max="14"
                        value={String(odBackdatedDays)}
                        onChange={(e) => {
                          setOdBackdatedDays(Number(e.target.value));
                          handleFieldChange();
                        }}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Credit Evaluation"
                    tooltip="Credit treatment on attendance records upon OD approval."
                    control={
                      <Select
                        value={odCreditTreatment}
                        onChange={(e) => {
                          setOdCreditTreatment(
                            e.target.value as 'count_as_present' | 'verified_hours',
                          );
                          handleFieldChange();
                        }}
                        options={[
                          {
                            value: 'count_as_present',
                            label: 'Count as Present (Full Workday Credit)',
                          },
                          { value: 'verified_hours', label: 'Verified Hours Only' },
                        ]}
                      />
                    }
                  />
                  <Divider spacing="sm" />

                  <SettingsRow
                    label="Approval & Justification"
                    tooltip="Mandatory approval and documentation controls."
                    control={
                      <Inline gap="md" align="center">
                        <Checkbox
                          label="Approval Required"
                          checked={odRequiresApproval}
                          onChange={(e) => {
                            setOdRequiresApproval(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                        <Checkbox
                          label="Reason Required"
                          checked={odRequiresReason}
                          onChange={(e) => {
                            setOdRequiresReason(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                        <Checkbox
                          label="Evidence Required"
                          checked={odRequiresEvidence}
                          onChange={(e) => {
                            setOdRequiresEvidence(e.target.checked);
                            handleFieldChange();
                          }}
                        />
                      </Inline>
                    }
                  />
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Card>

      {/* ─────────────────────────────────────────────────────────────
          DELETE DRAFT OVERRIDE MODAL
      ───────────────────────────────────────────────────────────── */}
      {isDeleteModalOpen && (
        <Modal
          isOpen={isDeleteModalOpen}
          onClose={() => setIsDeleteModalOpen(false)}
          title="Delete Draft Override Policy"
          size="md"
          footer={
            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button variant="danger" onClick={handleDeleteDraft} disabled={saving}>
                {saving ? 'Deleting...' : 'Delete Draft'}
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            <Alert variant="warning">
              This will permanently remove the draft override policy <strong>{policyName}</strong>.
              Employees and departments in this scope will continue inheriting from the effective
              parent policy.
            </Alert>
          </Stack>
        </Modal>
      )}

      {/* ─────────────────────────────────────────────────────────────
          REVIEW & PUBLISH MODAL
      ───────────────────────────────────────────────────────────── */}
      {isPublishModalOpen && (
        <Modal
          isOpen={isPublishModalOpen}
          onClose={() => setIsPublishModalOpen(false)}
          title="Review & Publish Attendance Policy"
          size="lg"
        >
          <Stack gap="md">
            <span className="bezent-text-secondary">
              Publishing will create a new immutable version snapshot and activate this
              configuration across the designated scope from the effective date.
            </span>

            <Alert variant="info">
              <strong>Publication Scope:</strong>{' '}
              {selectedScope === 'employee'
                ? `Employee Override: ${employees.find((e) => e.id === selectedScopeId)?.fullName || selectedScopeId || 'Assigned'}`
                : selectedScope === 'department'
                  ? `Department Override: ${departments.find((d) => d.id === selectedScopeId)?.name || selectedScopeId || 'Assigned'}`
                  : 'Company Default Policy'}
            </Alert>

            {/* Validation Checklist */}
            <Card variant="flat">
              <Stack gap="xs">
                <strong>Policy Validation Checks:</strong>
                <Inline gap="xs" align="center">
                  <Badge variant="success" size="sm">
                    ✓ Valid
                  </Badge>
                  <span>
                    Working Hours: {fullDayHours}h Full / {halfDayHours}h Half threshold ordering
                    verified.
                  </span>
                </Inline>
                <Inline gap="xs" align="center">
                  <Badge variant="success" size="sm">
                    ✓ Valid
                  </Badge>
                  <span>
                    Grace Periods: {gracePeriodMinutes}m late grace and {earlyExitGraceMinutes}m
                    early exit grace.
                  </span>
                </Inline>
                <Inline gap="xs" align="center">
                  <Badge variant="success" size="sm">
                    ✓ Valid
                  </Badge>
                  <span>
                    Late Penalties: {lateMarksThreshold} late marks = {penaltyUnit} ({penaltyPeriod}
                    ).
                  </span>
                </Inline>
                <Inline gap="xs" align="center">
                  <Badge variant="success" size="sm">
                    ✓ Valid
                  </Badge>
                  <span>
                    On-Duty Rules: {odTypes.length} configured types with approval requirements.
                  </span>
                </Inline>
              </Stack>
            </Card>

            {/* Change Reason & Effective Date */}
            <Grid columns={2} gap="md">
              <div>
                <label className="bezent-label">Effective From Date</label>
                <LocaleDatePicker
                  value={publishEffectiveDate}
                  onChange={(d) => setPublishEffectiveDate(d)}
                />
              </div>

              <div>
                <label className="bezent-label">
                  Audit Change Reason <span className="bezent-required-indicator">*</span>
                </label>
                <Input
                  value={publishReason}
                  onChange={(e) => setPublishReason(e.target.value)}
                  placeholder="e.g. Q4 Updated Working Hours and Late Grace Extension"
                  required
                />
              </div>
            </Grid>

            {publishImpact?.lockedPeriod ? (
              <Alert variant="error">
                Payroll period {publishImpact.lockedPeriod.startDate} to{' '}
                {publishImpact.lockedPeriod.endDate} is locked. Choose an effective date after{' '}
                {publishImpact.lockedPeriod.endDate}.
              </Alert>
            ) : publishImpact?.isBackDated ? (
              <Alert variant="warning">
                This date is in the past. {publishImpact.recordedDays} recorded days from{' '}
                {publishImpact.effectiveFrom} keep their current result until you recalculate them
                after publishing
                {publishImpact.correctedDays > 0
                  ? ` (${publishImpact.correctedDays} hand-corrected days are never changed)`
                  : ''}
                .
              </Alert>
            ) : publishImpact ? (
              <span className="bezent-text-hint">
                Applies to days from {publishImpact.effectiveFrom} for up to{' '}
                {publishImpact.employeeCount} employees in this scope. Locked payroll periods are
                never changed.
              </span>
            ) : null}

            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => setIsPublishModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={saving || !publishReason.trim() || Boolean(publishImpact?.lockedPeriod)}
                onClick={handleConfirmPublish}
              >
                {saving ? 'Publishing...' : 'Confirm & Publish Policy'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {recalcOffer && (
        <Modal
          isOpen={Boolean(recalcOffer)}
          onClose={() => (recalculating ? undefined : setRecalcOffer(null))}
          title="Recalculate recorded days?"
          size="md"
        >
          <Stack gap="md">
            <span className="bezent-text-secondary">
              {recalcOffer.recalculableDays} recorded days from {recalcOffer.effectiveFrom} still
              show the result of the previous policy. Recalculate them with the new version now?
              Their check-in and check-out times stay as recorded; hand-corrected days and locked
              payroll periods are not changed.
            </span>
            {recalcProgress && <span className="bezent-text-hint">{recalcProgress}</span>}
            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={recalculating}
                onClick={() => setRecalcOffer(null)}
              >
                Not now
              </Button>
              <Button
                variant="primary"
                disabled={recalculating}
                onClick={() => handleRecalculateFromDate(recalcOffer)}
              >
                {recalculating
                  ? 'Recalculating...'
                  : `Recalculate from ${recalcOffer.effectiveFrom}`}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
