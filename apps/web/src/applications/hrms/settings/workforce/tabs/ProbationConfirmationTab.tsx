import React, { useState } from 'react';
import {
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
import type { WorkforceProbationPolicy } from '../types/workforceSettings.types';
import { updateProbationPolicy } from '../api/workforceSettingsApi';

export interface ProbationConfirmationTabProps {
  initialPolicy: WorkforceProbationPolicy;
  onReload: () => void;
}

export function ProbationConfirmationTab({
  initialPolicy,
  onReload,
}: ProbationConfirmationTabProps) {
  const [defaultProbationDays, setDefaultProbationDays] = useState(
    initialPolicy.defaultProbationDays,
  );
  const [confirmationMode, setConfirmationMode] = useState<'manager_review' | 'auto_confirm'>(
    initialPolicy.confirmationMode,
  );
  const [reminderLeadDays, setReminderLeadDays] = useState(initialPolicy.reminderLeadDays);
  const [maxExtensionDays, setMaxExtensionDays] = useState(initialPolicy.maxExtensionDays);
  const [maxExtensionsAllowed, setMaxExtensionsAllowed] = useState(
    initialPolicy.maxExtensionsAllowed,
  );
  const [autoGenerateLetter, setAutoGenerateLetter] = useState(initialPolicy.autoGenerateLetter);

  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const handleReset = () => {
    setDefaultProbationDays(initialPolicy.defaultProbationDays);
    setConfirmationMode(initialPolicy.confirmationMode);
    setReminderLeadDays(initialPolicy.reminderLeadDays);
    setMaxExtensionDays(initialPolicy.maxExtensionDays);
    setMaxExtensionsAllowed(initialPolicy.maxExtensionsAllowed);
    setAutoGenerateLetter(initialPolicy.autoGenerateLetter);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await updateProbationPolicy({
        defaultProbationDays,
        confirmationMode,
        reminderLeadDays,
        maxExtensionDays,
        maxExtensionsAllowed,
        autoGenerateLetter,
      });
      toast.success('Probation & confirmation policy updated successfully.');
      onReload();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save probation policy');
    } finally {
      setSaving(false);
    }
  };

  const reminderDay = Math.max(0, defaultProbationDays - reminderLeadDays);
  const modeLabel =
    confirmationMode === 'manager_review' ? 'Manager Review Required' : 'Auto-Confirm on Due Date';

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center">
            <h2 className="bezent-att-trends-title">Probation &amp; Confirmation Policy</h2>
            <Badge variant="success">● Active</Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button variant="secondary" type="button" onClick={handleReset} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" type="button" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Probation Policy'}
            </Button>
          </Inline>
        }
      />

      <Grid columns={2} gap="lg">
        <Stack gap="lg">
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Standard Probation Rules</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Input
                  label="Default Probation Duration (Days)"
                  type="number"
                  min={0}
                  max={365}
                  value={defaultProbationDays}
                  onChange={(e) => setDefaultProbationDays(parseInt(e.target.value, 10) || 90)}
                  helperText="Standard probation period for new hires"
                />
                <Select
                  label="Confirmation Mode"
                  value={confirmationMode}
                  onChange={(e) =>
                    setConfirmationMode(e.target.value as 'manager_review' | 'auto_confirm')
                  }
                  options={[
                    { label: 'Manager Review Required', value: 'manager_review' },
                    { label: 'Auto-Confirm on Due Date', value: 'auto_confirm' },
                  ]}
                  helperText="Evaluations required prior to confirmation"
                />
                <Input
                  label="Review Reminder Lead Time (Days)"
                  type="number"
                  min={1}
                  max={90}
                  value={reminderLeadDays}
                  onChange={(e) => setReminderLeadDays(parseInt(e.target.value, 10) || 14)}
                  helperText="Days prior to end date to notify managers"
                />
              </FormGrid>
            </Stack>
          </Card>

          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Extension &amp; Letter Rules</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Input
                  label="Maximum Extension Duration (Days)"
                  type="number"
                  min={0}
                  max={365}
                  value={maxExtensionDays}
                  onChange={(e) => setMaxExtensionDays(parseInt(e.target.value, 10) || 90)}
                  helperText="Maximum days allowed per extension"
                />
                <Input
                  label="Maximum Extensions Allowed"
                  type="number"
                  min={0}
                  max={10}
                  value={maxExtensionsAllowed}
                  onChange={(e) => setMaxExtensionsAllowed(parseInt(e.target.value, 10) || 1)}
                  helperText="Total number of extensions permitted"
                />
              </FormGrid>
              <Switch
                label="Auto-generate Confirmation Letter"
                checked={autoGenerateLetter}
                onChange={(e) => setAutoGenerateLetter(e.target.checked)}
              />
            </Stack>
          </Card>
        </Stack>

        <Card variant="flat" padding="lg">
          <Stack gap="md">
            <CardHeader>
              <CardTitle>Policy Timeline &amp; Summary</CardTitle>
            </CardHeader>

            <Stack gap="sm">
              <Card variant="flat" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <Badge variant="neutral">Day 0</Badge>
                    <Stack gap="none">
                      <strong>Joining</strong>
                      <CardDescription>Employee onboarding</CardDescription>
                    </Stack>
                  </Inline>
                  <BezentIcon name="user" size={15} />
                </Inline>
              </Card>

              <Card variant="tint-amber" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <Badge variant="warning">Day {reminderDay}</Badge>
                    <Stack gap="none">
                      <strong>Review Reminder</strong>
                      <CardDescription>
                        {reminderLeadDays} days prior notice sent to manager
                      </CardDescription>
                    </Stack>
                  </Inline>
                  <BezentIcon name="notifications" size={15} />
                </Inline>
              </Card>

              <Card variant="tint-blue" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <Badge variant="info">Day {defaultProbationDays}</Badge>
                    <Stack gap="none">
                      <strong>Evaluation &amp; Confirmation</strong>
                      <CardDescription>
                        {confirmationMode === 'manager_review'
                          ? `Manager confirmation or max ${maxExtensionsAllowed}x extension (+${maxExtensionDays}d)`
                          : 'Automatic confirmation on due date'}
                      </CardDescription>
                    </Stack>
                  </Inline>
                  <BezentIcon name="checkCircle" size={15} />
                </Inline>
              </Card>
            </Stack>

            <Divider />

            <Stack gap="sm">
              <Inline justify="between" align="center">
                <CardDescription>Default Duration</CardDescription>
                <strong>{defaultProbationDays} Days</strong>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Evaluation Mode</CardDescription>
                <Badge variant="info">{modeLabel}</Badge>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Reminder Lead</CardDescription>
                <strong>{reminderLeadDays} Days Prior</strong>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Auto Letter</CardDescription>
                <Badge variant={autoGenerateLetter ? 'success' : 'neutral'}>
                  {autoGenerateLetter ? 'Enabled' : 'Disabled'}
                </Badge>
              </Inline>
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export default ProbationConfirmationTab;
