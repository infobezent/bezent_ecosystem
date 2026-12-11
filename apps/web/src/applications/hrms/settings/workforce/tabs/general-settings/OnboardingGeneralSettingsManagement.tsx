import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  FormGrid,
  Grid,
  Inline,
  Select,
  Skeleton,
  Stack,
  Switch,
  Toolbar,
  type SelectOption,
} from '../../../../../../design-system/components';
import { BezentIcon } from '../../../../../../design-system/icons';
import { useToast } from '../../../../../../platform/toast';
import {
  fetchGeneralConfig,
  updateGeneralConfig,
  resetGeneralConfig,
} from '../../../api/onboardingGeneralSettingsApi';
import { fetchPipelines } from '../../../api/pipelineSettingsApi';
import { fetchChecklistTemplates } from '../../../api/checklistSettingsApi';
import type {
  AssignedHrAccessScope,
  CandidateInitialStatus,
  DayCalculationMode,
  ManagerVisibilityScope,
  OnboardingGeneralSettingsConfig,
  SupportedDateFormat,
  TimeFormatMode,
} from '../../../types/onboardingGeneralSettings.types';

interface OnboardingGeneralSettingsManagementProps {
  isEmbedded?: boolean;
}

export const DEFAULT_GENERAL_CONFIG: OnboardingGeneralSettingsConfig = {
  tenantId: 'default',
  companyId: 'default',
  preferences: {
    defaultPipelineId: 'standard_onboarding',
    defaultChecklistTemplateId: 'standard_checklists',
    defaultCandidateStatus: 'invited',
    candidateSelfRegistrationEnabled: true,
    hrManualCreationEnabled: true,
    allowCandidateProfileEditingAfterSubmission: false,
    onboardingEnabled: true,
  },
  access: {
    candidatePortalAccess: true,
    hrOnboardingAccessRoles: [
      'super_admin',
      'company_admin',
      'hr_manager',
      'hr_executive',
      'hr_specialist',
    ],
    assignedHrAccessScope: 'all_hr',
    managerVisibilityScope: 'assigned_reports_only',
    documentAccessRoles: ['super_admin', 'company_admin', 'hr_manager', 'hr_executive'],
    roleBasedOnboardingActions: ['super_admin', 'company_admin', 'hr_manager'],
  },
  workflow: {
    allowCandidateStageSkipping: false,
    requireReasonForBackwardStageMovement: true,
    allowChecklistReassignment: true,
    allowOverdueTaskCompletion: true,
    requireApprovalForConfiguredActions: true,
    allowReopeningCompletedCases: false,
  },
  dateTime: {
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '12_hour',
    dayCalculation: 'business_days',
    workingDays: [1, 2, 3, 4, 5],
  },
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

const CANDIDATE_STATUS_OPTIONS: SelectOption[] = [
  { value: 'invited', label: 'Invited' },
  { value: 'draft', label: 'Draft' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
];

const HR_SCOPE_OPTIONS: SelectOption[] = [
  { value: 'all_hr', label: 'All HR Team Members' },
  { value: 'assigned_only', label: 'Assigned HR Coordinators Only' },
];

const MANAGER_SCOPE_OPTIONS: SelectOption[] = [
  { value: 'assigned_reports_only', label: 'Direct & Indirect Reports Only' },
  { value: 'department_wide', label: 'Department-Wide Candidates' },
  { value: 'all', label: 'All Candidates Organization-Wide' },
];

const TIMEZONE_OPTIONS: SelectOption[] = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+05:30)' },
  { value: 'UTC', label: 'UTC (UTC+00:00)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT)' },
];

const DATE_FORMAT_OPTIONS: SelectOption[] = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
];

const TIME_FORMAT_OPTIONS: SelectOption[] = [
  { value: '12_hour', label: '12-Hour (02:30 PM)' },
  { value: '24_hour', label: '24-Hour (14:30)' },
];

const DAY_CALCULATION_OPTIONS: SelectOption[] = [
  { value: 'business_days', label: 'Business Days' },
  { value: 'calendar_days', label: 'Calendar Days' },
];

const DAYS_OF_WEEK = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 7, label: 'Sun' },
];

export function OnboardingGeneralSettingsManagement({
  isEmbedded = false,
}: OnboardingGeneralSettingsManagementProps) {
  const toast = useToast();
  const [config, setConfig] = useState<OnboardingGeneralSettingsConfig>(DEFAULT_GENERAL_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pipelineOptions, setPipelineOptions] = useState<SelectOption[]>([
    { value: 'standard_onboarding', label: 'Standard Enterprise Onboarding Pipeline' },
  ]);
  const [templateOptions, setTemplateOptions] = useState<SelectOption[]>([
    { value: 'standard_checklists', label: 'Standard New Hire Checklist' },
  ]);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchGeneralConfig();
      if (data) {
        setConfig(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load general settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    fetchPipelines()
      .then((pipelines) => {
        if (Array.isArray(pipelines) && pipelines.length > 0) {
          const opts = pipelines
            .filter((p) => p.isActive)
            .map((p) => ({
              value: p.id,
              label: p.isDefault ? `${p.name} (Default)` : p.name,
            }));
          if (opts.length > 0) setPipelineOptions(opts);
        }
      })
      .catch(() => undefined);
    fetchChecklistTemplates()
      .then((templates) => {
        if (Array.isArray(templates) && templates.length > 0) {
          const opts = templates
            .filter((t) => t.isActive)
            .map((t) => ({ value: t.id, label: t.name }));
          if (opts.length > 0) setTemplateOptions(opts);
        }
      })
      .catch(() => undefined);
  }, [loadConfig]);

  const handleSaveAll = async () => {
    try {
      setSaving(true);
      setError(null);
      const updated = await updateGeneralConfig({
        preferences: config.preferences,
        access: config.access,
        workflow: config.workflow,
        dateTime: config.dateTime,
      });
      setConfig(updated);
      toast.success('Onboarding general settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save general settings');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefaults = async () => {
    if (
      !window.confirm('Are you sure you want to reset all general settings to system defaults?')
    ) {
      return;
    }
    try {
      setLoading(true);
      const reset = await resetGeneralConfig();
      setConfig(reset);
      toast.success('General settings reset to system defaults successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset general settings');
    } finally {
      setLoading(false);
    }
  };

  const toggleWorkingDay = (dayNumber: number) => {
    setConfig((prev) => {
      const exists = prev.dateTime.workingDays.includes(dayNumber);
      if (exists && prev.dateTime.workingDays.length === 1) return prev;
      const updated = exists
        ? prev.dateTime.workingDays.filter((d) => d !== dayNumber)
        : [...prev.dateTime.workingDays, dayNumber].sort((a, b) => a - b);
      return { ...prev, dateTime: { ...prev.dateTime, workingDays: updated } };
    });
  };

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center" className={isEmbedded ? 'bezent-sr-only' : undefined}>
            <h2 className="bezent-att-trends-title">General Settings</h2>
            <Badge variant={config.preferences.onboardingEnabled ? 'success' : 'neutral'}>
              {config.preferences.onboardingEnabled ? 'Module Active' : 'Paused'}
            </Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={handleResetToDefaults}
              leftIcon={<BezentIcon name="refresh" size={14} />}
              disabled={loading || saving}
            >
              Reset to Defaults
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="button"
              onClick={handleSaveAll}
              disabled={loading || saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </Inline>
        }
      />

      {error && (
        <Alert variant="danger" title="Error">
          {error}
        </Alert>
      )}

      {loading ? (
        <Grid columns={2} gap="lg">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} variant="flat" padding="lg">
              <Stack gap="md">
                <Skeleton width="45%" height="20px" />
                <Skeleton width="100%" height="38px" />
                <Skeleton width="100%" height="38px" />
              </Stack>
            </Card>
          ))}
        </Grid>
      ) : (
        <Grid columns={2} gap="lg">
          {/* 1. Onboarding Preferences */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Onboarding Preferences</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Select
                  label="Default Pipeline"
                  value={config.preferences.defaultPipelineId}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: { ...prev.preferences, defaultPipelineId: e.target.value },
                    }))
                  }
                  options={pipelineOptions}
                />
                <Select
                  label="Default Checklist"
                  value={config.preferences.defaultChecklistTemplateId}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: {
                        ...prev.preferences,
                        defaultChecklistTemplateId: e.target.value,
                      },
                    }))
                  }
                  options={templateOptions}
                />
                <Select
                  label="Initial Candidate Status"
                  value={config.preferences.defaultCandidateStatus}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: {
                        ...prev.preferences,
                        defaultCandidateStatus: e.target.value as CandidateInitialStatus,
                      },
                    }))
                  }
                  options={CANDIDATE_STATUS_OPTIONS}
                />
              </FormGrid>
              <FormGrid columns={2}>
                <Switch
                  label="Onboarding Module Active"
                  checked={config.preferences.onboardingEnabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: { ...prev.preferences, onboardingEnabled: e.target.checked },
                    }))
                  }
                />
                <Switch
                  label="Candidate Self-Registration"
                  checked={config.preferences.candidateSelfRegistrationEnabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: {
                        ...prev.preferences,
                        candidateSelfRegistrationEnabled: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="HR Manual Creation"
                  checked={config.preferences.hrManualCreationEnabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: {
                        ...prev.preferences,
                        hrManualCreationEnabled: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Edit After Submission"
                  checked={config.preferences.allowCandidateProfileEditingAfterSubmission}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      preferences: {
                        ...prev.preferences,
                        allowCandidateProfileEditingAfterSubmission: e.target.checked,
                      },
                    }))
                  }
                />
              </FormGrid>
            </Stack>
          </Card>

          {/* 2. Workflow Preferences */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Workflow Preferences</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Switch
                  label="Allow Stage Skipping"
                  checked={config.workflow.allowCandidateStageSkipping}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        allowCandidateStageSkipping: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Require Backward Reason"
                  checked={config.workflow.requireReasonForBackwardStageMovement}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        requireReasonForBackwardStageMovement: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Allow Checklist Reassignment"
                  checked={config.workflow.allowChecklistReassignment}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        allowChecklistReassignment: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Allow Overdue Completion"
                  checked={config.workflow.allowOverdueTaskCompletion}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        allowOverdueTaskCompletion: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Require Action Approval"
                  checked={config.workflow.requireApprovalForConfiguredActions}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        requireApprovalForConfiguredActions: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Allow Reopening Cases"
                  checked={config.workflow.allowReopeningCompletedCases}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      workflow: {
                        ...prev.workflow,
                        allowReopeningCompletedCases: e.target.checked,
                      },
                    }))
                  }
                />
              </FormGrid>
            </Stack>
          </Card>

          {/* 4. Date & Time Preferences */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Date &amp; Time Preferences</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Select
                  label="Timezone"
                  value={config.dateTime.timezone}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateTime: { ...prev.dateTime, timezone: e.target.value },
                    }))
                  }
                  options={TIMEZONE_OPTIONS}
                />
                <Select
                  label="Date Format"
                  value={config.dateTime.dateFormat}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateTime: {
                        ...prev.dateTime,
                        dateFormat: e.target.value as SupportedDateFormat,
                      },
                    }))
                  }
                  options={DATE_FORMAT_OPTIONS}
                />
                <Select
                  label="Time Format"
                  value={config.dateTime.timeFormat}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateTime: {
                        ...prev.dateTime,
                        timeFormat: e.target.value as TimeFormatMode,
                      },
                    }))
                  }
                  options={TIME_FORMAT_OPTIONS}
                />
                <Select
                  label="Day Calculation"
                  value={config.dateTime.dayCalculation}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateTime: {
                        ...prev.dateTime,
                        dayCalculation: e.target.value as DayCalculationMode,
                      },
                    }))
                  }
                  options={DAY_CALCULATION_OPTIONS}
                />
              </FormGrid>
              <Stack gap="xs">
                <strong>Working Days</strong>
                <Inline gap="xs" wrap>
                  {DAYS_OF_WEEK.map((d) => {
                    const active = config.dateTime.workingDays.includes(d.day);
                    return (
                      <Button
                        key={d.day}
                        variant={active ? 'primary' : 'secondary'}
                        size="sm"
                        type="button"
                        onClick={() => toggleWorkingDay(d.day)}
                      >
                        {d.label}
                      </Button>
                    );
                  })}
                </Inline>
              </Stack>
            </Stack>
          </Card>

          {/* 4. Access & Permissions */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Access &amp; Permissions</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Select
                  label="HR Access Scope"
                  value={config.access.assignedHrAccessScope}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      access: {
                        ...prev.access,
                        assignedHrAccessScope: e.target.value as AssignedHrAccessScope,
                      },
                    }))
                  }
                  options={HR_SCOPE_OPTIONS}
                />
                <Select
                  label="Manager Visibility"
                  value={config.access.managerVisibilityScope}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      access: {
                        ...prev.access,
                        managerVisibilityScope: e.target.value as ManagerVisibilityScope,
                      },
                    }))
                  }
                  options={MANAGER_SCOPE_OPTIONS}
                />
              </FormGrid>
              <Switch
                label="Candidate Portal Access"
                checked={config.access.candidatePortalAccess}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    access: { ...prev.access, candidatePortalAccess: e.target.checked },
                  }))
                }
              />
            </Stack>
          </Card>
        </Grid>
      )}
    </Stack>
  );
}

export default OnboardingGeneralSettingsManagement;
