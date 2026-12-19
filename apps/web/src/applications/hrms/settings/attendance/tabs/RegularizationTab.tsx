import { useState, useEffect, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  Grid,
  Input,
  Switch,
  Checkbox,
  Stack,
  Button,
  Alert,
  LoadingState,
  Divider,
  Actions,
} from '../../../../../design-system/components';
import {
  SettingsFieldset,
  SettingsSelect,
  type AttendanceSettingsTabProps,
} from '../components/SettingsFieldset';
import { SettingsRow } from '../components/SettingsRow';
import {
  fetchRegularizationSettings,
  updateRegularizationSettings,
} from '../../../attendance/api/attendanceApi';
import type { AttendanceRegularizationSettings } from '../../../attendance/types/attendance.types';
import { useSettingsChanges } from '../components/SettingsChanges';
import { useToast } from '../../../../../platform/toast';

const CORRECTION_OPTIONS = [
  { id: 'missed_check_in', label: 'Missed Check-In Punch' },
  { id: 'missed_check_out', label: 'Missed Check-Out Punch' },
  { id: 'both_punches', label: 'Missing Both Punches' },
  { id: 'late_arrival', label: 'Late Arrival Justification' },
  { id: 'early_exit', label: 'Early Exit Justification' },
  { id: 'shift_timing_mismatch', label: 'Shift Schedule Mismatch' },
];

export function RegularizationTab({ readOnly = false }: AttendanceSettingsTabProps) {
  const toast = useToast();
  const { markSaved } = useSettingsChanges();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isEnabled, setIsEnabled] = useState(true);
  const [allowedCorrectionTypes, setAllowedCorrectionTypes] = useState<string[]>([
    'missed_check_in',
    'missed_check_out',
    'both_punches',
    'late_arrival',
  ]);
  const [submissionWindowDaysInput, setSubmissionWindowDaysInput] = useState('7');
  const [maxRequestsPerMonthInput, setMaxRequestsPerMonthInput] = useState('3');
  const [requireReason, setRequireReason] = useState(true);
  const [requireEvidence, setRequireEvidence] = useState(false);
  const [approvalHierarchy, setApprovalHierarchy] = useState<
    'manager_only' | 'hr_only' | 'manager_then_hr' | 'auto_approve'
  >('manager_then_hr');
  const [autoApproveGraceMinutesInput, setAutoApproveGraceMinutesInput] = useState('0');
  const [blockOnPayrollLock, setBlockOnPayrollLock] = useState(true);
  const [allowWithdrawal, setAllowWithdrawal] = useState(true);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data: AttendanceRegularizationSettings = await fetchRegularizationSettings();
      setIsEnabled(Boolean(data.isEnabled));
      if (Array.isArray(data.allowedCorrectionTypes)) {
        setAllowedCorrectionTypes(data.allowedCorrectionTypes);
      }
      setSubmissionWindowDaysInput(String(data.submissionWindowDays ?? 7));
      setMaxRequestsPerMonthInput(String(data.maxRequestsPerMonth ?? 3));
      setRequireReason(Boolean(data.requireReason));
      setRequireEvidence(Boolean(data.requireEvidence));
      setApprovalHierarchy(data.approvalHierarchy || 'manager_then_hr');
      setAutoApproveGraceMinutesInput(String(data.autoApproveGraceMinutes ?? 0));
      setBlockOnPayrollLock(Boolean(data.blockOnPayrollLock));
      setAllowWithdrawal(Boolean(data.allowWithdrawal));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load regularization settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const toggleCorrectionType = (id: string) => {
    setAllowedCorrectionTypes((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSave = async () => {
    const parsedWindow = Number(submissionWindowDaysInput);
    const parsedQuota = Number(maxRequestsPerMonthInput);
    const parsedGrace = Number(autoApproveGraceMinutesInput);

    if (
      !submissionWindowDaysInput.trim() ||
      Number.isNaN(parsedWindow) ||
      parsedWindow < 1 ||
      parsedWindow > 365
    ) {
      setError('Submission window must be between 1 and 365 days.');
      return;
    }
    if (
      !maxRequestsPerMonthInput.trim() ||
      Number.isNaN(parsedQuota) ||
      parsedQuota < 1 ||
      parsedQuota > 31
    ) {
      setError('Monthly request quota must be between 1 and 31.');
      return;
    }
    if (
      !autoApproveGraceMinutesInput.trim() ||
      Number.isNaN(parsedGrace) ||
      parsedGrace < 0 ||
      parsedGrace > 1440
    ) {
      setError('Auto-approve grace window must be between 0 and 1440 minutes.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateRegularizationSettings({
        isEnabled,
        allowedCorrectionTypes,
        submissionWindowDays: parsedWindow,
        maxRequestsPerMonth: parsedQuota,
        requireReason,
        requireEvidence,
        approvalHierarchy,
        autoApproveGraceMinutes: parsedGrace,
        blockOnPayrollLock,
        allowWithdrawal,
      });
      toast.success('Regularization policies successfully saved.');
      markSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save regularization settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading Attendance Regularization Settings..." />;
  }

  return (
    <SettingsFieldset disabled={readOnly}>
      <Stack gap="lg">
        {error && <Alert variant="error">{error}</Alert>}

        <Card variant="flat" padding="lg">
          <CardHeader>
            <div>
              <CardTitle>Regularization Workflow &amp; Eligibility</CardTitle>
              <CardDescription>
                Configure correction categories, submission windows, monthly quotas, and approval
                routing.
              </CardDescription>
            </div>
          </CardHeader>
          <Divider spacing="md" />
          <Stack gap="md">
            {/* Master Enable */}
            <SettingsRow
              label="Enable Regularization Workflow"
              icon="checklist"
              info="Permits employees to submit post-facto corrections for missing punches, late arrivals, or discrepancies."
            >
              <Switch
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                aria-label="Enable Regularization Workflow"
              />
            </SettingsRow>

            {isEnabled && (
              <>
                <Divider spacing="sm" />

                {/* Allowed Correction Categories */}
                <SettingsRow
                  label="Allowed Correction Categories"
                  icon="tune"
                  info="Select the discrepancy categories employees are permitted to raise regularizations for."
                  align="start"
                >
                  <Grid columns={2} gap="xs">
                    {CORRECTION_OPTIONS.map((opt) => (
                      <Checkbox
                        key={opt.id}
                        label={opt.label}
                        checked={allowedCorrectionTypes.includes(opt.id)}
                        onChange={() => toggleCorrectionType(opt.id)}
                      />
                    ))}
                  </Grid>
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Submission Window */}
                <SettingsRow
                  label="Submission Window (Days)"
                  icon="calendar"
                  info="Maximum days elapsed since discrepancy before submission is blocked."
                >
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={submissionWindowDaysInput}
                    onChange={(e) => setSubmissionWindowDaysInput(e.target.value)}
                    aria-label="Submission Window (Days)"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Max Requests Per Month */}
                <SettingsRow
                  label="Monthly Request Quota"
                  icon="operations"
                  info="Maximum allowed regularization requests per employee per calendar month."
                >
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={maxRequestsPerMonthInput}
                    onChange={(e) => setMaxRequestsPerMonthInput(e.target.value)}
                    aria-label="Monthly Request Quota"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Auto-Approve Grace Window */}
                <SettingsRow
                  label="Auto-Approve Grace Window (Minutes)"
                  icon="schedule"
                  info="Automatically approves discrepancy if variance is within this window (0 = disabled)."
                >
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={autoApproveGraceMinutesInput}
                    onChange={(e) => setAutoApproveGraceMinutesInput(e.target.value)}
                    aria-label="Auto-Approve Grace Window (Minutes)"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Approval Hierarchy */}
                <SettingsRow
                  label="Approval Route"
                  icon="task_alt"
                  info="Multi-level approval hierarchy for reviewing submitted regularizations."
                >
                  <SettingsSelect
                    value={approvalHierarchy}
                    onChange={(e) =>
                      setApprovalHierarchy(
                        e.target.value as
                          'manager_only' | 'hr_only' | 'manager_then_hr' | 'auto_approve',
                      )
                    }
                    aria-label="Approval Route"
                    options={[
                      { value: 'manager_then_hr', label: 'Two-Level: Manager then HR' },
                      { value: 'manager_only', label: 'Single-Level: Reporting Manager Only' },
                      { value: 'hr_only', label: 'Single-Level: HR Operations Only' },
                      { value: 'auto_approve', label: 'Zero-Touch: Auto-Approve' },
                    ]}
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Require Reason */}
                <SettingsRow
                  label="Require Justification Reason"
                  icon="description"
                  info="Mandates explanatory text from the employee for every submitted regularization."
                >
                  <Switch
                    checked={requireReason}
                    onChange={(e) => setRequireReason(e.target.checked)}
                    aria-label="Require Justification Reason"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Require Evidence */}
                <SettingsRow
                  label="Require Supporting Evidence"
                  icon="folder"
                  info="Requires document attachment (gate pass, medical certificate, travel voucher)."
                >
                  <Switch
                    checked={requireEvidence}
                    onChange={(e) => setRequireEvidence(e.target.checked)}
                    aria-label="Require Supporting Evidence"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Block on Payroll Lock */}
                <SettingsRow
                  label="Block on Payroll Lock"
                  icon="lock"
                  info="Strictly rejects regularization submissions for periods that are locked for payroll."
                >
                  <Switch
                    checked={blockOnPayrollLock}
                    onChange={(e) => setBlockOnPayrollLock(e.target.checked)}
                    aria-label="Block on Payroll Lock"
                  />
                </SettingsRow>

                <Divider spacing="sm" />

                {/* Allow Withdrawal */}
                <SettingsRow
                  label="Allow Employee Withdrawal"
                  icon="undo"
                  info="Permits employees to withdraw pending requests before reviewer decision."
                >
                  <Switch
                    checked={allowWithdrawal}
                    onChange={(e) => setAllowWithdrawal(e.target.checked)}
                    aria-label="Allow Employee Withdrawal"
                  />
                </SettingsRow>
              </>
            )}
          </Stack>
        </Card>

        {/* Save Action */}
        <Actions align="end">
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </Actions>
      </Stack>
    </SettingsFieldset>
  );
}

export default RegularizationTab;
