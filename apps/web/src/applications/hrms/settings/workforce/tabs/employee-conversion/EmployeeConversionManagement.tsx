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
  fetchConversionConfig,
  updateConversionConfig,
  resetConversionConfig,
} from '../../../api/employeeConversionApi';
import type {
  ConversionMode,
  DefaultConversionMode,
  DefaultEmploymentStatus,
  EffectiveDateType,
  EmployeeConversionConfig,
  FieldMappingItem,
} from '../../../types/employeeConversion.types';
import { FieldMappingModal } from './FieldMappingModal';

interface EmployeeConversionManagementProps {
  isEmbedded?: boolean;
}

export const DEFAULT_CONVERSION_CONFIG: EmployeeConversionConfig = {
  tenantId: 'default',
  companyId: 'default',
  settings: {
    conversionMode: 'both',
    defaultMode: 'manual',
    conversionTriggerStage: 'completed',
    defaultEmploymentStatus: 'probation',
    effectiveDateType: 'joining_date',
    allowHrOverride: true,
  },
  fieldMappings: [
    {
      id: 'map_name',
      sourceField: 'fullName',
      destinationField: 'displayName',
      sourceLabel: 'Full Name',
      destinationLabel: 'Employee Name',
      isActive: true,
      isSystem: true,
    },
    {
      id: 'map_email',
      sourceField: 'email',
      destinationField: 'email',
      sourceLabel: 'Email',
      destinationLabel: 'Work Email',
      isActive: true,
      isSystem: true,
    },
    {
      id: 'map_phone',
      sourceField: 'phone',
      destinationField: 'phone',
      sourceLabel: 'Phone',
      destinationLabel: 'Mobile Number',
      isActive: true,
      isSystem: true,
    },
    {
      id: 'map_dept',
      sourceField: 'departmentId',
      destinationField: 'departmentId',
      sourceLabel: 'Department',
      destinationLabel: 'Department',
      isActive: true,
      isSystem: true,
    },
    {
      id: 'map_desig',
      sourceField: 'designationId',
      destinationField: 'designationId',
      sourceLabel: 'Designation',
      destinationLabel: 'Designation',
      isActive: true,
      isSystem: true,
    },
    {
      id: 'map_joining_date',
      sourceField: 'joiningDate',
      destinationField: 'joiningDate',
      sourceLabel: 'Joining Date',
      destinationLabel: 'Date of Joining',
      isActive: true,
      isSystem: true,
    },
  ],
  requiredInformation: [
    {
      id: 'req_name',
      fieldKey: 'fullName',
      fieldName: 'Full Name',
      group: 'personal',
      isRequired: true,
      isSystemMandatory: true,
    },
    {
      id: 'req_email',
      fieldKey: 'email',
      fieldName: 'Work Email',
      group: 'additional',
      isRequired: true,
      isSystemMandatory: true,
    },
    {
      id: 'req_dept',
      fieldKey: 'departmentId',
      fieldName: 'Department',
      group: 'employment',
      isRequired: true,
      isSystemMandatory: true,
    },
    {
      id: 'req_desig',
      fieldKey: 'designationId',
      fieldName: 'Designation',
      group: 'employment',
      isRequired: true,
      isSystemMandatory: true,
    },
    {
      id: 'req_joining_date',
      fieldKey: 'joiningDate',
      fieldName: 'Joining Date',
      group: 'employment',
      isRequired: true,
      isSystemMandatory: true,
    },
  ],
  postConversionActions: {
    createEmployeeProfile: true,
    applyChecklistTemplates: true,
    applyRequiredDocuments: true,
    enableEssAccess: true,
    sendNotifications: true,
  },
  conversionRules: {
    preventDuplicateEmployee: true,
    validateRequiredFields: true,
    preserveCandidateHistory: true,
    allowRetryFailedConversion: true,
    restrictedRoles: ['super_admin', 'company_admin', 'hr_manager', 'hr_executive'],
    recordAuditHistory: true,
  },
  updatedAt: 'Recently',
  updatedBy: 'system',
};

const CONVERSION_MODE_OPTIONS: SelectOption[] = [
  { value: 'both', label: 'Both (Auto & Manual)' },
  { value: 'auto', label: 'Automatic Only' },
  { value: 'manual', label: 'Manual HR Trigger Only' },
];

const DEFAULT_MODE_OPTIONS: SelectOption[] = [
  { value: 'manual', label: 'Manual' },
  { value: 'auto', label: 'Automatic' },
];

const TRIGGER_STAGE_OPTIONS: SelectOption[] = [
  { value: 'completed', label: 'Onboarding Completed' },
  { value: 'approved', label: 'HR Approved' },
  { value: 'ready_for_joining', label: 'Ready for Joining' },
];

const EMPLOYMENT_STATUS_OPTIONS: SelectOption[] = [
  { value: 'probation', label: 'Probation' },
  { value: 'active', label: 'Active' },
  { value: 'confirmed', label: 'Confirmed' },
];

const EFFECTIVE_DATE_OPTIONS: SelectOption[] = [
  { value: 'joining_date', label: 'Joining Date' },
  { value: 'conversion_date', label: 'Conversion Date' },
  { value: 'custom', label: 'Custom Date' },
];

export function EmployeeConversionManagement({
  isEmbedded = false,
}: EmployeeConversionManagementProps) {
  const toast = useToast();
  const [config, setConfig] = useState<EmployeeConversionConfig>(DEFAULT_CONVERSION_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldMappingModalOpen, setFieldMappingModalOpen] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchConversionConfig();
      if (data) {
        setConfig(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversion configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSaveAll = async () => {
    try {
      setSaving(true);
      setError(null);
      const updated = await updateConversionConfig({
        settings: config.settings,
        requiredInformation: config.requiredInformation,
        postConversionActions: config.postConversionActions,
        conversionRules: config.conversionRules,
      });
      setConfig(updated);
      toast.success('Employee conversion settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save conversion settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMappings = async (fieldMappings: FieldMappingItem[]) => {
    const updated = await updateConversionConfig({ fieldMappings });
    setConfig(updated);
    toast.success('Field mappings saved successfully.');
  };

  const handleResetToDefaults = async () => {
    if (
      !window.confirm('Are you sure you want to reset all conversion settings to system defaults?')
    ) {
      return;
    }
    try {
      setLoading(true);
      const reset = await resetConversionConfig();
      setConfig(reset);
      toast.success('Conversion settings reset to defaults successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset conversion settings');
    } finally {
      setLoading(false);
    }
  };

  const activeMappingsCount = config.fieldMappings.filter((m) => m.isActive).length;

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center" className={isEmbedded ? 'bezent-sr-only' : undefined}>
            <h2 className="bezent-att-trends-title">Employee Conversion</h2>
            <Badge variant="info">{config.settings.conversionMode.toUpperCase()}</Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => setFieldMappingModalOpen(true)}
              disabled={loading || saving}
            >
              Field Mapping ({activeMappingsCount})
            </Button>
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
          {/* 1. Conversion Settings */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Conversion Settings</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Select
                  label="Conversion Mode"
                  value={config.settings.conversionMode}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        conversionMode: e.target.value as ConversionMode,
                      },
                    }))
                  }
                  options={CONVERSION_MODE_OPTIONS}
                />
                <Select
                  label="Default Mode"
                  value={config.settings.defaultMode}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        defaultMode: e.target.value as DefaultConversionMode,
                      },
                    }))
                  }
                  options={DEFAULT_MODE_OPTIONS}
                />
                <Select
                  label="Conversion Trigger Stage"
                  value={config.settings.conversionTriggerStage}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        conversionTriggerStage: e.target.value,
                      },
                    }))
                  }
                  options={TRIGGER_STAGE_OPTIONS}
                />
                <Select
                  label="Initial Employee Status"
                  value={config.settings.defaultEmploymentStatus}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        defaultEmploymentStatus: e.target.value as DefaultEmploymentStatus,
                      },
                    }))
                  }
                  options={EMPLOYMENT_STATUS_OPTIONS}
                />
                <Select
                  label="Effective Joining Date"
                  value={config.settings.effectiveDateType}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        effectiveDateType: e.target.value as EffectiveDateType,
                      },
                    }))
                  }
                  options={EFFECTIVE_DATE_OPTIONS}
                />
              </FormGrid>
              <Switch
                label="Allow HR Override"
                checked={config.settings.allowHrOverride}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, allowHrOverride: e.target.checked },
                  }))
                }
              />
            </Stack>
          </Card>

          {/* 2. Post-Conversion Actions */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Post-Conversion Actions</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Switch
                  label="Create Employee Profile"
                  checked={config.postConversionActions.createEmployeeProfile}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      postConversionActions: {
                        ...prev.postConversionActions,
                        createEmployeeProfile: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Apply Checklist Templates"
                  checked={config.postConversionActions.applyChecklistTemplates}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      postConversionActions: {
                        ...prev.postConversionActions,
                        applyChecklistTemplates: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Apply Required Documents"
                  checked={config.postConversionActions.applyRequiredDocuments}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      postConversionActions: {
                        ...prev.postConversionActions,
                        applyRequiredDocuments: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Enable ESS Access"
                  checked={config.postConversionActions.enableEssAccess}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      postConversionActions: {
                        ...prev.postConversionActions,
                        enableEssAccess: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Send Notifications"
                  checked={config.postConversionActions.sendNotifications}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      postConversionActions: {
                        ...prev.postConversionActions,
                        sendNotifications: e.target.checked,
                      },
                    }))
                  }
                />
              </FormGrid>
            </Stack>
          </Card>

          {/* 3. Conversion Rules & Safeguards */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Conversion Rules &amp; Safeguards</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Switch
                  label="Prevent Duplicate Employee"
                  checked={config.conversionRules.preventDuplicateEmployee}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      conversionRules: {
                        ...prev.conversionRules,
                        preventDuplicateEmployee: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Validate Required Fields"
                  checked={config.conversionRules.validateRequiredFields}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      conversionRules: {
                        ...prev.conversionRules,
                        validateRequiredFields: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Preserve Candidate History"
                  checked={config.conversionRules.preserveCandidateHistory}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      conversionRules: {
                        ...prev.conversionRules,
                        preserveCandidateHistory: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Allow Retry Failed Conversion"
                  checked={config.conversionRules.allowRetryFailedConversion}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      conversionRules: {
                        ...prev.conversionRules,
                        allowRetryFailedConversion: e.target.checked,
                      },
                    }))
                  }
                />
                <Switch
                  label="Record Audit History"
                  checked={config.conversionRules.recordAuditHistory}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      conversionRules: {
                        ...prev.conversionRules,
                        recordAuditHistory: e.target.checked,
                      },
                    }))
                  }
                />
              </FormGrid>
            </Stack>
          </Card>

          {/* 4. Required Information */}
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Required Information</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                {config.requiredInformation.map((item) => (
                  <Switch
                    key={item.id}
                    label={item.fieldName}
                    checked={item.isRequired}
                    disabled={item.isSystemMandatory}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        requiredInformation: prev.requiredInformation.map((r) =>
                          r.id === item.id ? { ...r, isRequired: e.target.checked } : r,
                        ),
                      }))
                    }
                  />
                ))}
              </FormGrid>
            </Stack>
          </Card>
        </Grid>
      )}

      {fieldMappingModalOpen && (
        <FieldMappingModal
          isOpen={fieldMappingModalOpen}
          onClose={() => setFieldMappingModalOpen(false)}
          initialMappings={config.fieldMappings}
          onSave={handleSaveMappings}
        />
      )}
    </Stack>
  );
}

export default EmployeeConversionManagement;
