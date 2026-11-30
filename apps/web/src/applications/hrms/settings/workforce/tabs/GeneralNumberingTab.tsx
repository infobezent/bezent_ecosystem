import React, { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  CardTitle,
  FormGrid,
  FormSection,
  Select,
  Stack,
  Switch,
  Input,
  Toolbar,
} from '../../../../../design-system/components';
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

  const [savingSettings, setSavingSettings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Calculate live preview of next employee ID
  const previewNumber = Math.max(initialSettings.currentCounter + 1, startingNumber);
  const formattedPreviewNum = String(previewNumber).padStart(sequenceLength, '0');
  const livePreviewId = `${idPrefix}${formattedPreviewNum}${idSuffix ? idSuffix : ''}`;

  const handleSaveSettings = async () => {
    try {
      setSavingSettings(true);
      setStatusMessage(null);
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
      setStatusMessage({
        type: 'success',
        text: 'Workforce auto-numbering and general settings saved successfully.',
      });
      onReload();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save general settings',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <Stack gap="md">
      {statusMessage && (
        <Alert variant={statusMessage.type === 'success' ? 'success' : 'error'}>
          {statusMessage.text}
        </Alert>
      )}

      <Card variant="default" padding="md">
        <Stack gap="sm">
          <CardHeader>
            <CardTitle>Employee Auto-Numbering Engine</CardTitle>
          </CardHeader>

          {/* Live ID Visualizer Badge Compact */}
          <div className="bezent-settings-live-badge-compact">
            <div className="bezent-settings-live-badge-compact__left">
              <div className="bezent-settings-live-badge-compact__avatar">KR</div>
              <div>
                <div className="bezent-settings-live-badge-compact__name">Kaviarasu Rao</div>
                <div className="bezent-settings-live-badge-compact__sub">Live Preview</div>
              </div>
            </div>
            <div className="bezent-settings-live-badge-compact__id">
              <span className="bezent-settings-live-badge-mockup__dot" aria-hidden="true" />
              <span className="bezent-sr-only">Next ID Preview: </span>
              {livePreviewId}
            </div>
          </div>

          <FormSection title="Numbering Rules">
            <FormGrid columns={3}>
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
              />
              <Input
                label="ID Suffix (Optional)"
                value={idSuffix}
                onChange={(e) => setIdSuffix(e.target.value)}
                placeholder="e.g. -HQ, /2026"
              />
              <Input
                label="Sequence Length"
                type="number"
                min={3}
                max={10}
                value={sequenceLength}
                onChange={(e) => setSequenceLength(parseInt(e.target.value, 10) || 4)}
              />
              <Input
                label="Starting Number"
                type="number"
                min={1}
                value={startingNumber}
                onChange={(e) => setStartingNumber(parseInt(e.target.value, 10) || 1001)}
              />
              <Select
                label="Reset Frequency"
                value={resetFrequency}
                align="right"
                onChange={(e) =>
                  setResetFrequency(e.target.value as 'never' | 'calendar_year' | 'financial_year')
                }
                options={[
                  {
                    label: 'Never (Continuous)',
                    triggerLabel: 'Never',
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
          </FormSection>

          <FormSection title="Controls & Identity">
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
                    triggerLabel: 'Instant',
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
          </FormSection>
        </Stack>

        <Toolbar
          className="bezent-settings-save-toolbar"
          right={
            <Button variant="primary" onClick={handleSaveSettings} disabled={savingSettings}>
              {savingSettings ? 'Saving...' : 'Save'}
            </Button>
          }
        />
      </Card>
    </Stack>
  );
}

export default GeneralNumberingTab;
