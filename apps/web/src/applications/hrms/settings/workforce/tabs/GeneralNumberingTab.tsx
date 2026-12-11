import React, { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Divider,
  FormGrid,
  Grid,
  Inline,
  Input,
  Select,
  Stack,
  Switch,
  Toolbar,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import { useToast } from '../../../../../platform/toast';
import type { WorkforceGeneralSettings } from '../types/workforceSettings.types';
import { updateGeneralSettings } from '../api/workforceSettingsApi';

export interface GeneralNumberingTabProps {
  initialSettings: WorkforceGeneralSettings;
  onReload: () => void;
}

/** Employee ID auto-numbering engine. */
export function GeneralNumberingTab({ initialSettings, onReload }: GeneralNumberingTabProps) {
  const [generationMode, setGenerationMode] = useState<'automatic' | 'manual'>(
    initialSettings.generationMode,
  );
  const [idPrefix, setIdPrefix] = useState(initialSettings.idPrefix);
  const [idSuffix, setIdSuffix] = useState(initialSettings.idSuffix || '');
  const [sequenceLength, setSequenceLength] = useState(initialSettings.sequenceLength);
  const [startingNumber, setStartingNumber] = useState(initialSettings.startingNumber);
  const [resetFrequency, setResetFrequency] = useState(initialSettings.resetFrequency);
  const [allowManualOverride, setAllowManualOverride] = useState(
    initialSettings.allowManualOverride,
  );
  const [preventIdReuse, setPreventIdReuse] = useState(initialSettings.preventIdReuse);
  const [autoProvisionUser, setAutoProvisionUser] = useState(initialSettings.autoProvisionUser);
  const [activationTiming, setActivationTiming] = useState(initialSettings.activationTiming);

  const toast = useToast();
  const [savingSettings, setSavingSettings] = useState(false);

  // Calculate live preview of next employee ID
  const previewNumber = Math.max(initialSettings.currentCounter + 1, startingNumber);
  const formattedPreviewNum = String(previewNumber).padStart(sequenceLength, '0');
  const livePreviewId = `${idPrefix}${formattedPreviewNum}${idSuffix ? idSuffix : ''}`;

  const handleSaveSettings = async () => {
    try {
      setSavingSettings(true);
      await updateGeneralSettings({
        generationMode,
        idPrefix,
        idSuffix: idSuffix.trim() ? idSuffix.trim() : null,
        sequenceLength,
        startingNumber,
        resetFrequency,
        allowManualOverride,
        preventIdReuse,
        autoProvisionUser,
        activationTiming,
      });
      toast.success('Workforce auto-numbering and general settings saved successfully.');
      onReload();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save general settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReset = () => {
    setGenerationMode(initialSettings.generationMode);
    setIdPrefix(initialSettings.idPrefix);
    setIdSuffix(initialSettings.idSuffix || '');
    setSequenceLength(initialSettings.sequenceLength);
    setStartingNumber(initialSettings.startingNumber);
    setResetFrequency(initialSettings.resetFrequency);
    setAllowManualOverride(initialSettings.allowManualOverride);
    setPreventIdReuse(initialSettings.preventIdReuse);
    setAutoProvisionUser(initialSettings.autoProvisionUser);
    setActivationTiming(initialSettings.activationTiming);
  };

  const formatPattern = `${idPrefix}{${'0'.repeat(Math.max(1, Math.min(10, sequenceLength)))}}${idSuffix ? idSuffix : ''}`;

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center">
            <h2 className="bezent-att-trends-title">Employee Auto-Numbering Engine</h2>
            <Badge variant="neutral">
              {generationMode === 'automatic' ? 'Auto-Numbering Mode' : 'Manual Entry Mode'}
            </Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button
              variant="secondary"
              type="button"
              onClick={handleReset}
              disabled={savingSettings}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings}
            >
              {savingSettings ? 'Saving...' : 'Save Changes'}
            </Button>
          </Inline>
        }
      />

      <Grid columns={2} gap="lg">
        <Stack gap="lg">
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Numbering Rules</CardTitle>
                <CardDescription>Configure how employee IDs are generated</CardDescription>
              </CardHeader>
              <FormGrid columns={2}>
                <Select
                  label="Generation Mode"
                  value={generationMode}
                  onChange={(e) => setGenerationMode(e.target.value as 'automatic' | 'manual')}
                  options={[
                    {
                      label: 'Automatic (System sequence)',
                      triggerLabel: 'Automatic',
                      description: 'System-generated sequential employee ID numbers',
                      value: 'automatic',
                    },
                    {
                      label: 'Manual (User assigned)',
                      triggerLabel: 'Manual',
                      description: 'HR enters ID numbers manually upon registration',
                      value: 'manual',
                    },
                  ]}
                />
                <Input
                  label="ID Prefix"
                  value={idPrefix}
                  onChange={(e) => setIdPrefix(e.target.value)}
                  placeholder="e.g. EMP-, BEZ-"
                  helperText="Appears at the start of every ID"
                />
                <Input
                  label="Sequence Length"
                  type="number"
                  min={3}
                  max={10}
                  value={sequenceLength}
                  onChange={(e) => setSequenceLength(parseInt(e.target.value, 10) || 4)}
                  helperText="Minimum digits (e.g. 0001, 1001)"
                />
                <Input
                  label="Starting Number"
                  type="number"
                  min={1}
                  value={startingNumber}
                  onChange={(e) => setStartingNumber(parseInt(e.target.value, 10) || 1001)}
                  helperText="Next generated number"
                />
                <Input
                  label="ID Suffix (Optional)"
                  value={idSuffix}
                  onChange={(e) => setIdSuffix(e.target.value)}
                  placeholder="e.g. -HQ, /2026"
                />
                <Select
                  label="Reset Frequency"
                  value={resetFrequency}
                  align="right"
                  onChange={(e) =>
                    setResetFrequency(
                      e.target.value as 'never' | 'calendar_year' | 'financial_year',
                    )
                  }
                  options={[
                    {
                      label: 'Never (Continuous)',
                      triggerLabel: 'Never (Continuous)',
                      description: 'Continuous sequence without annual reset',
                      value: 'never',
                    },
                    {
                      label: 'Calendar Year',
                      triggerLabel: 'Calendar Year',
                      description: 'Resets counter to start number every Jan 1',
                      value: 'calendar_year',
                    },
                    {
                      label: 'Financial Year',
                      triggerLabel: 'Financial Year',
                      description: 'Resets counter to start number every Apr 1',
                      value: 'financial_year',
                    },
                  ]}
                />
              </FormGrid>
            </Stack>
          </Card>

          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Controls &amp; Security</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Switch
                  label="Allow Manual Override"
                  checked={allowManualOverride}
                  onChange={(e) => setAllowManualOverride(e.target.checked)}
                />
                <Switch
                  label="Prevent ID Reuse"
                  checked={preventIdReuse}
                  onChange={(e) => setPreventIdReuse(e.target.checked)}
                />
                <Switch
                  label="Auto-provision User Account"
                  checked={autoProvisionUser}
                  onChange={(e) => setAutoProvisionUser(e.target.checked)}
                />
                <Select
                  label="Activation Timing"
                  value={activationTiming}
                  align="right"
                  onChange={(e) =>
                    setActivationTiming(e.target.value as 'instant' | 'joining_date' | 'manual')
                  }
                  options={[
                    {
                      label: 'Instant (Immediately on hire)',
                      triggerLabel: 'Instant (on ID assignment)',
                      description: 'Platform identity created immediately upon hire',
                      value: 'instant',
                    },
                    {
                      label: 'On Joining Date (Scheduled)',
                      triggerLabel: 'On Joining Date',
                      description: 'Account created automatically on employee joining date',
                      value: 'joining_date',
                    },
                    {
                      label: 'Manual Activation (HR triggers invite)',
                      triggerLabel: 'Manual Activation',
                      description: 'HR sends manual invitation link when ready',
                      value: 'manual',
                    },
                  ]}
                />
              </FormGrid>
            </Stack>
          </Card>
        </Stack>

        <Stack gap="lg">
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Live Preview</CardTitle>
                <CardDescription>How employee IDs will appear</CardDescription>
              </CardHeader>
              <Card variant="tint-blue" padding="md">
                <Stack gap="md" align="center">
                  <Inline gap="sm" align="center">
                    <Avatar initials="KR" size="sm" />
                    <Stack gap="none">
                      <strong>Kaviarasu Rao · Live Preview</strong>
                      <CardDescription>Product Manager · Engineering</CardDescription>
                    </Stack>
                  </Inline>
                  <Badge variant="success">
                    <span className="bezent-sr-only">Next ID Preview: </span>
                    {livePreviewId}
                  </Badge>
                </Stack>
              </Card>
              <Stack gap="sm">
                <Inline justify="between" align="center">
                  <CardDescription>Prefix</CardDescription>
                  <strong>{idPrefix || '—'}</strong>
                </Inline>
                <Divider />
                <Inline justify="between" align="center">
                  <CardDescription>Number</CardDescription>
                  <span>
                    Sequence #{previewNumber} from {startingNumber}
                  </span>
                </Inline>
                <Divider />
                <Inline justify="between" align="center">
                  <CardDescription>Format</CardDescription>
                  <strong>{formatPattern}</strong>
                </Inline>
              </Stack>
            </Stack>
          </Card>

          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Configuration Guide</CardTitle>
              </CardHeader>
              <Card variant="flat" padding="md">
                <Stack gap="xs">
                  <Inline gap="xs" align="center">
                    <BezentIcon name="helpCircle" size={14} />
                    <strong>Rule Summary</strong>
                  </Inline>
                  <CardDescription>• Next available ID: {livePreviewId}</CardDescription>
                  <CardDescription>
                    • Sequence length: {sequenceLength} digits (starts at {startingNumber})
                  </CardDescription>
                  <CardDescription>
                    • Manual override {allowManualOverride ? 'enabled' : 'disabled'} for admins
                  </CardDescription>
                  <CardDescription>
                    • ID reuse protection {preventIdReuse ? 'enabled' : 'disabled'}
                  </CardDescription>
                </Stack>
              </Card>
            </Stack>
          </Card>
        </Stack>
      </Grid>
    </Stack>
  );
}

export default GeneralNumberingTab;
