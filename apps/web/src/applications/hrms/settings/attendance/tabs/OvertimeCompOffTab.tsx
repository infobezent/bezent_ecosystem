import { useState, useEffect, useCallback } from 'react';
import { useAuthorization } from '../../../../../platform/auth';
import {
  Card,
  CardHeader,
  CardTitle,
  Grid,
  Input,
  Select,
  Switch,
  Stack,
  Inline,
  Button,
  Alert,
  LoadingState,
  Badge,
  Divider,
} from '../../../../../design-system/components';
import { SettingsRow } from '../components/SettingsRow';
import {
  fetchOvertimePolicies,
  createOvertimePolicy,
  updateOvertimePolicy,
  type OvertimePolicyItem,
} from '../../../attendance/api/attendanceOvertimeApi';
import {
  fetchCompOffPolicies,
  createCompOffPolicy,
  updateCompOffPolicy,
  triggerCompOffAutoLapse,
  type CompOffPolicyItem,
} from '../../../attendance/api/attendanceCompOffApi';
import { useSettingsChanges } from '../components/SettingsChanges';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import { JobStatusBadge, describeJobInterval } from '../components/JobStatusBadge';
import { fetchAttendanceJobStatus } from '../../../attendance/api/attendanceApi';
import type { BackgroundJobStatus } from '../../../attendance/types/attendance.types';
import { useToast } from '../../../../../platform/toast';

export function OvertimeCompOffTab() {
  const toast = useToast();
  const { markSaved } = useSettingsChanges();
  const { can } = useAuthorization();
  const canManagePolicy = can('hrms.attendance.policy_manage');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lapsing, setLapsing] = useState(false);
  const [confirmLapse, setConfirmLapse] = useState(false);
  const [expiryStatus, setExpiryStatus] = useState<BackgroundJobStatus | null | undefined>();

  // The scheduled expiry sweep's real state, not a fixed badge (audit ATT-40).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const jobs = await fetchAttendanceJobStatus();
        if (active) setExpiryStatus(jobs.compOffExpiry);
      } catch {
        if (active) setExpiryStatus(null);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);

  // Overtime Policy State
  const [otPolicyId, setOtPolicyId] = useState<string | null>(null);
  const [otEnabled, setOtEnabled] = useState(true);
  const [otPolicyName, setOtPolicyName] = useState('Standard Company Overtime Policy');
  const [otMinMinutes, setOtMinMinutes] = useState(30);
  const [otDailyCapHours, setOtDailyCapHours] = useState('4.00');
  const [otWeeklyCapHours, setOtWeeklyCapHours] = useState('12.00');
  const [otMonthlyCapHours, setOtMonthlyCapHours] = useState('40.00');
  const [otRoundingRule, setOtRoundingRule] = useState<string>('round_down_15');
  const [otPreApproval, setOtPreApproval] = useState(false);
  const [otAllowPayable, setOtAllowPayable] = useState(true);
  const [otAllowCompOff, setOtAllowCompOff] = useState(true);
  const [otSettlementPreference, setOtSettlementPreference] = useState<'payable' | 'comp_off'>(
    'payable',
  );
  const [otSubmissionWindowDays, setOtSubmissionWindowDays] = useState(14);
  const [otRegularWorkday, setOtRegularWorkday] = useState(true);
  const [otWeeklyOff, setOtWeeklyOff] = useState(true);
  const [otHoliday, setOtHoliday] = useState(true);
  const [otRegularMultiplier, setOtRegularMultiplier] = useState('1.5');
  const [otWeeklyOffMultiplier, setOtWeeklyOffMultiplier] = useState('2.0');
  const [otHolidayMultiplier, setOtHolidayMultiplier] = useState('2.0');
  const [otStatutoryRulesRaw, setOtStatutoryRulesRaw] = useState<Record<string, unknown>>({});
  const [otEffectiveFrom, setOtEffectiveFrom] = useState<string>('2026-01-01');

  // Comp-Off Policy State
  const [coPolicyId, setCoPolicyId] = useState<string | null>(null);
  const [coEffectiveFrom, setCoEffectiveFrom] = useState<string>('2026-01-01');
  const [coEnabled, setCoEnabled] = useState(true);
  const [coPolicyName, setCoPolicyName] = useState('Standard Compensatory Off Policy');
  const [coMinMinutes, setCoMinMinutes] = useState(240);
  const [coHalfDayHours, setCoHalfDayHours] = useState('4.00');
  const [coFullDayHours, setCoFullDayHours] = useState('8.00');
  const [coValidityDays, setCoValidityDays] = useState(60);
  const [coMaxMonthlyDays, setCoMaxMonthlyDays] = useState('2.00');
  const [coAllowCarryForward, setCoAllowCarryForward] = useState(false);
  const [coAllowOtConversion, setCoAllowOtConversion] = useState(true);
  const [coWeeklyOff, setCoWeeklyOff] = useState(true);
  const [coHoliday, setCoHoliday] = useState(true);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Load Overtime Policies
      const otList = await fetchOvertimePolicies();
      if (otList && otList.length > 0) {
        const primary = otList[0];
        if (primary) {
          setOtPolicyId(primary.id);
          setOtPolicyName(primary.policyName);
          setOtEnabled(Boolean(primary.isEnabled));
          setOtMinMinutes(primary.minimumQualifyingMinutes || 30);
          setOtDailyCapHours((primary.dailyCapMinutes / 60).toFixed(2));
          setOtWeeklyCapHours((primary.weeklyCapMinutes / 60).toFixed(2));
          setOtMonthlyCapHours((primary.monthlyCapMinutes / 60).toFixed(2));
          setOtRoundingRule(primary.roundingRule || 'round_down_15');
          setOtPreApproval(Boolean(primary.requiresPreApproval));
          setOtAllowPayable(Boolean(primary.allowPayable));
          setOtAllowCompOff(Boolean(primary.allowCompOff));
          setOtSettlementPreference(primary.defaultSettlementPreference || 'payable');
          setOtSubmissionWindowDays(primary.submissionWindowDays || 14);
          setOtRegularWorkday(primary.workdayEligibility?.regularWorkday ?? true);
          setOtWeeklyOff(primary.workdayEligibility?.weeklyOff ?? true);
          setOtHoliday(primary.workdayEligibility?.holiday ?? true);
          const sr = (primary.statutoryRules ?? {}) as Record<string, unknown>;
          setOtStatutoryRulesRaw(sr);
          setOtRegularMultiplier(String(sr.regularMultiplier ?? '1.5'));
          setOtWeeklyOffMultiplier(String(sr.weeklyOffMultiplier ?? '2.0'));
          setOtHolidayMultiplier(String(sr.holidayMultiplier ?? '2.0'));
          if (primary.effectiveFrom) setOtEffectiveFrom(primary.effectiveFrom);
        }
      }

      // 2. Load Comp-Off Policies
      const coList = await fetchCompOffPolicies();
      if (coList && coList.length > 0) {
        const primaryCo = coList[0];
        if (primaryCo) {
          setCoPolicyId(primaryCo.id);
          setCoPolicyName(primaryCo.policyName);
          setCoEnabled(Boolean(primaryCo.isEnabled));
          setCoMinMinutes(primaryCo.minimumQualifyingMinutes || 240);
          setCoHalfDayHours(((primaryCo.halfDayThresholdMinutes || 240) / 60).toFixed(2));
          setCoFullDayHours(((primaryCo.fullDayThresholdMinutes || 480) / 60).toFixed(2));
          setCoValidityDays(primaryCo.validityDays || 60);
          setCoMaxMonthlyDays(String(primaryCo.maxEarningLimitPerMonthDays || '2.00'));
          setCoAllowCarryForward(Boolean(primaryCo.allowCarryForward));
          if (primaryCo.eligibleWorkdayScenarios) {
            setCoWeeklyOff(Boolean(primaryCo.eligibleWorkdayScenarios.weeklyOff));
            setCoHoliday(Boolean(primaryCo.eligibleWorkdayScenarios.holiday));
          }
          if (primaryCo.effectiveFrom) setCoEffectiveFrom(primaryCo.effectiveFrom);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load policy configurations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setError(null);

    if (!otPolicyName.trim()) {
      setError('Overtime policy display name is required.');
      return;
    }
    if (!coPolicyName.trim()) {
      setError('Comp-Off policy display name is required.');
      return;
    }

    const dailyCap = parseFloat(otDailyCapHours);
    const weeklyCap = parseFloat(otWeeklyCapHours);
    const monthlyCap = parseFloat(otMonthlyCapHours);
    if (
      !otDailyCapHours.trim() ||
      Number.isNaN(dailyCap) ||
      dailyCap < 0 ||
      !otWeeklyCapHours.trim() ||
      Number.isNaN(weeklyCap) ||
      weeklyCap < 0 ||
      !otMonthlyCapHours.trim() ||
      Number.isNaN(monthlyCap) ||
      monthlyCap < 0
    ) {
      setError('Overtime max cap hours cannot be negative.');
      return;
    }

    const regMult = parseFloat(otRegularMultiplier);
    const weekMult = parseFloat(otWeeklyOffMultiplier);
    const holMult = parseFloat(otHolidayMultiplier);
    for (const [val, label] of [
      [regMult, 'Regular day rate multiplier'],
      [weekMult, 'Weekly off rate multiplier'],
      [holMult, 'Public holiday rate multiplier'],
    ] as const) {
      if (Number.isNaN(val) || val < 1 || val > 5) {
        setError(`${label} must be between 1 and 5.`);
        return;
      }
    }

    const halfHours = parseFloat(coHalfDayHours);
    const fullHours = parseFloat(coFullDayHours);
    if (Number.isNaN(halfHours) || halfHours <= 0) {
      setError('Comp-Off half-day threshold hours must be greater than 0.');
      return;
    }
    if (Number.isNaN(fullHours) || fullHours <= halfHours) {
      setError('Comp-Off full-day threshold hours must be greater than half-day threshold hours.');
      return;
    }

    setSaving(true);

    try {
      // 1. Save Overtime Policy
      const otPayload: Partial<OvertimePolicyItem> = {
        policyName: otPolicyName,
        isEnabled: otEnabled,
        minimumQualifyingMinutes: Number(otMinMinutes) || 30,
        dailyCapMinutes: Math.round(parseFloat(otDailyCapHours || '4') * 60),
        weeklyCapMinutes: Math.round(parseFloat(otWeeklyCapHours || '12') * 60),
        monthlyCapMinutes: Math.round(parseFloat(otMonthlyCapHours || '40') * 60),
        roundingRule: otRoundingRule as OvertimePolicyItem['roundingRule'],
        requiresPreApproval: otPreApproval,
        allowPayable: otAllowPayable,
        allowCompOff: otAllowCompOff,
        defaultSettlementPreference: otSettlementPreference,
        submissionWindowDays: Number(otSubmissionWindowDays) || 14,
        workdayEligibility: {
          regularWorkday: otRegularWorkday,
          weeklyOff: otWeeklyOff,
          holiday: otHoliday,
        },
        statutoryRules: {
          ...otStatutoryRulesRaw,
          regularMultiplier: parseFloat(otRegularMultiplier) || 1.5,
          weeklyOffMultiplier: parseFloat(otWeeklyOffMultiplier) || 2.0,
          holidayMultiplier: parseFloat(otHolidayMultiplier) || 2.0,
        },
        effectiveFrom: otPolicyId ? otEffectiveFrom : new Date().toISOString().slice(0, 10),
      };

      if (otPolicyId) {
        await updateOvertimePolicy(otPolicyId, otPayload);
      } else {
        const created = await createOvertimePolicy(otPayload);
        setOtPolicyId(created.id);
      }

      // 2. Save Comp-Off Policy
      const coPayload: Partial<CompOffPolicyItem> = {
        policyName: coPolicyName,
        isEnabled: coEnabled,
        minimumQualifyingMinutes: Number(coMinMinutes) || 240,
        halfDayThresholdMinutes: Math.round(parseFloat(coHalfDayHours || '4') * 60),
        fullDayThresholdMinutes: Math.round(parseFloat(coFullDayHours || '8') * 60),
        validityDays: Number(coValidityDays) || 60,
        maxEarningLimitPerMonthDays: coMaxMonthlyDays,
        allowCarryForward: coAllowCarryForward,
        eligibleWorkdayScenarios: {
          weeklyOff: coWeeklyOff,
          holiday: coHoliday,
          approvedExtraWork: coAllowOtConversion,
        },
        effectiveFrom: coPolicyId ? coEffectiveFrom : new Date().toISOString().slice(0, 10),
      };

      if (coPolicyId) {
        await updateCompOffPolicy(coPolicyId, coPayload);
      } else {
        const createdCo = await createCompOffPolicy(coPayload);
        setCoPolicyId(createdCo.id);
      }

      toast.success('Overtime and Comp-Off policies have been successfully saved.');
      markSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save policies');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAutoLapse = async () => {
    setConfirmLapse(false);
    setLapsing(true);
    setError(null);
    try {
      const res = await triggerCompOffAutoLapse();
      toast.success(
        res.lapsedCount > 0
          ? `Comp-Off auto-lapse sweep completed: ${res.lapsedCount} expired entitlement(s) successfully lapsed.`
          : 'Comp-Off auto-lapse sweep completed: No expired entitlements found to lapse.',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to execute comp-off auto-lapse sweep');
    } finally {
      setLapsing(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading Overtime & Comp-Off policies..." />;
  }

  return (
    <Stack gap="lg">
      {error && <Alert variant="error">{error}</Alert>}

      {/* ── CARD 1: OVERTIME (OT) POLICY ── */}
      <Card>
        <CardHeader>
          <Inline justify="between" align="center">
            <div>
              <CardTitle>Overtime (OT) Policy Configuration</CardTitle>
              <span className="bezent-text-secondary">
                Control overtime qualifying thresholds, statutory hour caps, rounding, and payout
                modes.
              </span>
            </div>
            <Badge variant={otEnabled ? 'success' : 'neutral'}>
              {otEnabled ? 'OT Enabled' : 'OT Disabled'}
            </Badge>
          </Inline>
        </CardHeader>

        <Stack gap="md">
          <SettingsRow
            label="Enable Overtime Tracking"
            description="When enabled, employee attendance beyond scheduled shift hours calculates as overtime."
          >
            <Switch
              checked={otEnabled}
              onChange={(e) => setOtEnabled(e.target.checked)}
              label={otEnabled ? 'Enabled' : 'Disabled'}
            />
          </SettingsRow>

          <Divider />

          <SettingsRow
            label="Policy Display Name"
            description="Human-readable title displayed on claim submission screens and payslips."
          >
            <Input
              value={otPolicyName}
              onChange={(e) => setOtPolicyName(e.target.value)}
              placeholder="e.g. Standard Corporate Overtime Policy"
              aria-label="Overtime Policy Display Name"
            />
          </SettingsRow>

          <SettingsRow
            label="Minimum Qualifying Extra Minutes"
            description="Extra minutes an employee must work after shift end before OT calculation begins."
            tooltip="Example: 30 minutes threshold means working 25 extra minutes counts as 0 OT, but 35 minutes qualifies."
          >
            <Select
              value={String(otMinMinutes)}
              onChange={(e) => setOtMinMinutes(Number(e.target.value))}
              aria-label="Minimum Qualifying Extra Minutes"
              options={[
                { value: '15', label: '15 Minutes' },
                { value: '30', label: '30 Minutes (Recommended)' },
                { value: '45', label: '45 Minutes' },
                { value: '60', label: '60 Minutes (1 Hour)' },
                { value: '120', label: '120 Minutes (2 Hours)' },
              ]}
            />
          </SettingsRow>

          <SettingsRow
            label="Rounding Rule"
            description="Mathematical rounding applied to extra worked duration."
          >
            <Select
              value={otRoundingRule}
              onChange={(e) => setOtRoundingRule(e.target.value)}
              aria-label="Overtime Rounding Rule"
              options={[
                { value: 'exact', label: 'Exact (No Rounding)' },
                { value: 'round_down_15', label: 'Round Down to 15 Mins' },
                { value: 'round_nearest_15', label: 'Round Nearest 15 Mins' },
                { value: 'round_down_30', label: 'Round Down to 30 Mins' },
                { value: 'round_nearest_30', label: 'Round Nearest 30 Mins' },
              ]}
            />
          </SettingsRow>

          <Grid columns={3} gap="md">
            <div>
              <span className="bezent-label">Daily Max Cap (Hours)</span>
              <Input
                type="number"
                value={otDailyCapHours}
                onChange={(e) => setOtDailyCapHours(e.target.value)}
                placeholder="4.00"
                aria-label="Daily Max Cap (Hours)"
              />
            </div>
            <div>
              <span className="bezent-label">Weekly Max Cap (Hours)</span>
              <Input
                type="number"
                value={otWeeklyCapHours}
                onChange={(e) => setOtWeeklyCapHours(e.target.value)}
                placeholder="12.00"
                aria-label="Weekly Max Cap (Hours)"
              />
            </div>
            <div>
              <span className="bezent-label">Monthly Max Cap (Hours)</span>
              <Input
                type="number"
                value={otMonthlyCapHours}
                onChange={(e) => setOtMonthlyCapHours(e.target.value)}
                placeholder="40.00"
                aria-label="Monthly Max Cap (Hours)"
              />
            </div>
          </Grid>

          <Divider />

          <SettingsRow
            label="Eligible Workday Scenarios (Overtime)"
            description="Select which day types qualify for overtime calculation and claims."
          >
            <Stack gap="sm">
              <Switch
                checked={otRegularWorkday}
                onChange={(e) => setOtRegularWorkday(e.target.checked)}
                label="Regular Workday (Extra hours beyond shift)"
              />
              <Switch
                checked={otWeeklyOff}
                onChange={(e) => setOtWeeklyOff(e.target.checked)}
                label="Weekly Off (Weekend)"
              />
              <Switch
                checked={otHoliday}
                onChange={(e) => setOtHoliday(e.target.checked)}
                label="Public Holiday"
              />
            </Stack>
          </SettingsRow>

          <Grid columns={3} gap="md">
            <div>
              <span className="bezent-label">Regular Day Rate Multiplier (x)</span>
              <Input
                type="number"
                step="0.25"
                min={1}
                max={5}
                value={otRegularMultiplier}
                onChange={(e) => setOtRegularMultiplier(e.target.value)}
                aria-label="Regular Day Rate Multiplier"
                placeholder="1.5"
              />
            </div>
            <div>
              <span className="bezent-label">Weekly Off Rate Multiplier (x)</span>
              <Input
                type="number"
                step="0.25"
                min={1}
                max={5}
                value={otWeeklyOffMultiplier}
                onChange={(e) => setOtWeeklyOffMultiplier(e.target.value)}
                aria-label="Weekly Off Rate Multiplier"
                placeholder="2.0"
              />
            </div>
            <div>
              <span className="bezent-label">Public Holiday Rate Multiplier (x)</span>
              <Input
                type="number"
                step="0.25"
                min={1}
                max={5}
                value={otHolidayMultiplier}
                onChange={(e) => setOtHolidayMultiplier(e.target.value)}
                aria-label="Public Holiday Rate Multiplier"
                placeholder="2.0"
              />
            </div>
          </Grid>

          <Divider />

          <SettingsRow
            label="Require Pre-Approval"
            description="If enabled, employee must submit an advance overtime plan before working extra hours."
          >
            <Switch
              checked={otPreApproval}
              onChange={(e) => setOtPreApproval(e.target.checked)}
              label={otPreApproval ? 'Yes, Required' : 'No (Post-Punch Claim Allowed)'}
            />
          </SettingsRow>

          <SettingsRow
            label="Claim Submission Window (Days)"
            description="Number of calendar days after work date an employee can submit an OT claim."
          >
            <Select
              value={String(otSubmissionWindowDays)}
              onChange={(e) => setOtSubmissionWindowDays(Number(e.target.value))}
              aria-label="Claim Submission Window (Days)"
              options={[
                { value: '7', label: '7 Days' },
                { value: '14', label: '14 Days (Default)' },
                { value: '30', label: '30 Days' },
                { value: '60', label: '60 Days' },
              ]}
            />
          </SettingsRow>

          <SettingsRow
            label="Default Settlement Mode"
            description="Whether approved OT defaults to financial payout or Comp-Off credit."
          >
            <Select
              value={otSettlementPreference}
              onChange={(e) => setOtSettlementPreference(e.target.value as 'payable' | 'comp_off')}
              aria-label="Default Settlement Mode"
              options={[
                { value: 'payable', label: 'Payable Overtime (Disbursed in Payroll)' },
                { value: 'comp_off', label: 'Convert to Comp-Off Credit (Leave Balance)' },
              ]}
            />
          </SettingsRow>
        </Stack>
      </Card>

      {/* ── CARD 2: COMPENSATORY OFF (COMP-OFF) POLICY ── */}
      <Card>
        <CardHeader>
          <Inline justify="between" align="center">
            <div>
              <CardTitle>Compensatory Off (Comp-Off) Policy Configuration</CardTitle>
              <span className="bezent-text-secondary">
                Configure credit generation rules, validity expiration, and holiday work thresholds.
              </span>
            </div>
            <Badge variant={coEnabled ? 'success' : 'neutral'}>
              {coEnabled ? 'Comp-Off Enabled' : 'Comp-Off Disabled'}
            </Badge>
          </Inline>
        </CardHeader>

        <Stack gap="md">
          <SettingsRow
            label="Enable Compensatory Off"
            description="Permits employees working on weekly offs or declared holidays to earn leave credits."
          >
            <Switch
              checked={coEnabled}
              onChange={(e) => setCoEnabled(e.target.checked)}
              label={coEnabled ? 'Enabled' : 'Disabled'}
            />
          </SettingsRow>

          <Divider />

          <SettingsRow
            label="Policy Display Name"
            description="Title displayed on ESS Comp-Off requests and leave ledgers."
          >
            <Input
              value={coPolicyName}
              onChange={(e) => setCoPolicyName(e.target.value)}
              placeholder="e.g. Standard Compensatory Off Policy"
              aria-label="Comp-Off Policy Display Name"
            />
          </SettingsRow>

          <Grid columns={2} gap="md">
            <div>
              <span className="bezent-label">Half-Day Credit Threshold (Hours)</span>
              <Input
                type="number"
                value={coHalfDayHours}
                onChange={(e) => setCoHalfDayHours(e.target.value)}
                placeholder="4.00"
                aria-label="Half-Day Credit Threshold (Hours)"
              />
              <span className="bezent-text-hint">Minimum work hours to earn 0.5 Comp-Off day</span>
            </div>
            <div>
              <span className="bezent-label">Full-Day Credit Threshold (Hours)</span>
              <Input
                type="number"
                value={coFullDayHours}
                onChange={(e) => setCoFullDayHours(e.target.value)}
                placeholder="8.00"
                aria-label="Full-Day Credit Threshold (Hours)"
              />
              <span className="bezent-text-hint">Minimum work hours to earn 1.0 Comp-Off day</span>
            </div>
          </Grid>

          <SettingsRow
            label="Comp-Off Validity (Expiration Days)"
            description="Number of days from earning date before unutilized comp-off credit expires."
            tooltip="Enterprise best practice is 60 or 90 days. Expired credits will auto-lapse."
          >
            <Select
              value={String(coValidityDays)}
              onChange={(e) => setCoValidityDays(Number(e.target.value))}
              aria-label="Comp-Off Validity (Expiration Days)"
              options={[
                { value: '30', label: '30 Days (1 Month)' },
                { value: '60', label: '60 Days (2 Months - Recommended)' },
                { value: '90', label: '90 Days (Quarterly)' },
                { value: '180', label: '180 Days (Half Year)' },
                { value: '365', label: '365 Days (1 Year)' },
              ]}
            />
          </SettingsRow>

          <SettingsRow
            label="Max Earning Limit Per Month (Days)"
            description="Maximum number of comp-off days an employee can accrue in a single calendar month."
          >
            <Input
              type="number"
              value={coMaxMonthlyDays}
              onChange={(e) => setCoMaxMonthlyDays(e.target.value)}
              placeholder="2.00"
              aria-label="Max Earning Limit Per Month (Days)"
            />
          </SettingsRow>

          <SettingsRow
            label="Eligible Workday Scenarios"
            description="Select which non-working days qualify for Comp-Off earning."
          >
            <Stack gap="xs">
              <Inline gap="md">
                <Switch
                  checked={coWeeklyOff}
                  onChange={(e) => setCoWeeklyOff(e.target.checked)}
                  label="Work on Weekly Off (Weekend)"
                />
                <Switch
                  checked={coHoliday}
                  onChange={(e) => setCoHoliday(e.target.checked)}
                  label="Work on Public Holidays"
                />
              </Inline>
            </Stack>
          </SettingsRow>

          <Divider />

          <SettingsRow
            label="Allow Overtime Conversion"
            description="Allows approved overtime settlements to be converted into Comp-Off leave credits instead of cash payout."
          >
            <Switch
              checked={coAllowOtConversion}
              onChange={(e) => setCoAllowOtConversion(e.target.checked)}
              label={coAllowOtConversion ? 'Enabled' : 'Disabled'}
            />
          </SettingsRow>

          <SettingsRow
            label="Double Benefit Prevention"
            description="Guarantees that work hours claimed for Overtime payment cannot also generate Comp-Off."
          >
            <Badge variant="info">Enforced by System Rules</Badge>
          </SettingsRow>

          <Divider />

          <SettingsRow
            label="Automated Expiry Sweeper"
            description={`Runs ${describeJobInterval(expiryStatus) || 'on a schedule'} to expire comp-off credits past their validity date, with an audit trail.`}
          >
            <Inline gap="sm" align="center">
              <JobStatusBadge status={expiryStatus} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmLapse(true)}
                disabled={lapsing}
              >
                {lapsing ? 'Sweeping...' : 'Run Sweep Now'}
              </Button>
            </Inline>
          </SettingsRow>
        </Stack>
      </Card>

      <Inline justify="end" gap="sm">
        <Button
          variant="secondary"
          onClick={() => {
            void loadSettings();
            markSaved();
          }}
          disabled={saving}
        >
          Reset Changes
        </Button>
        <Button variant="primary" onClick={handleSave} disabled={saving || !canManagePolicy}>
          {saving ? 'Saving Policies...' : 'Save Overtime & Comp-Off Settings'}
        </Button>
      </Inline>

      <ConfirmActionModal
        isOpen={confirmLapse}
        title="Run the comp-off expiry sweep now?"
        confirmLabel="Run Sweep"
        busy={lapsing}
        onConfirm={() => void handleRunAutoLapse()}
        onCancel={() => setConfirmLapse(false)}
      >
        Comp-off credits past their validity date are marked expired and can no longer be used.
      </ConfirmActionModal>
    </Stack>
  );
}

export default OvertimeCompOffTab;
