import React, { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Divider,
  Grid,
  Inline,
  Select,
  Stack,
  Switch,
  Toolbar,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import { useToast } from '../../../../../platform/toast';
import type { WorkforceLifecyclePolicy } from '../types/workforceSettings.types';
import { updateLifecyclePolicy } from '../api/workforceSettingsApi';

export interface TransfersLifecycleTabProps {
  initialPolicy: WorkforceLifecyclePolicy;
  onReload: () => void;
}

export function TransfersLifecycleTab({ initialPolicy, onReload }: TransfersLifecycleTabProps) {
  const [requireReleasingManagerApproval, setRequireReleasingManagerApproval] = useState(
    initialPolicy.requireReleasingManagerApproval,
  );
  const [effectiveDateAlignment, setEffectiveDateAlignment] = useState<
    'immediate' | 'next_payroll_month' | 'custom'
  >(initialPolicy.effectiveDateAlignment);
  const [autoReassignShifts, setAutoReassignShifts] = useState(initialPolicy.autoReassignShifts);
  const [autoReassignLeaveApprover, setAutoReassignLeaveApprover] = useState(
    initialPolicy.autoReassignLeaveApprover,
  );

  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const handleReset = () => {
    setRequireReleasingManagerApproval(initialPolicy.requireReleasingManagerApproval);
    setEffectiveDateAlignment(initialPolicy.effectiveDateAlignment);
    setAutoReassignShifts(initialPolicy.autoReassignShifts);
    setAutoReassignLeaveApprover(initialPolicy.autoReassignLeaveApprover);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await updateLifecyclePolicy({
        requireReleasingManagerApproval,
        effectiveDateAlignment,
        autoReassignShifts,
        autoReassignLeaveApprover,
      });
      toast.success('Workforce lifecycle & transfer policy saved successfully.');
      onReload();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save lifecycle policy');
    } finally {
      setSaving(false);
    }
  };

  const effectiveDateLabel =
    effectiveDateAlignment === 'next_payroll_month'
      ? 'Next Payroll Month'
      : effectiveDateAlignment === 'immediate'
        ? 'Immediate on Approval'
        : 'Custom Date';

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center">
            <h2 className="bezent-att-trends-title">
              Internal Transfers &amp; Lifecycle Governance
            </h2>
            <Badge variant="success">● Active</Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button variant="secondary" type="button" onClick={handleReset} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" type="button" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Lifecycle Policy'}
            </Button>
          </Inline>
        }
      />

      <Grid columns={2} gap="lg">
        <Stack gap="lg">
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Approval &amp; Timing Policies</CardTitle>
              </CardHeader>
              <Select
                label="Effective Date Alignment"
                value={effectiveDateAlignment}
                onChange={(e) =>
                  setEffectiveDateAlignment(
                    e.target.value as 'immediate' | 'next_payroll_month' | 'custom',
                  )
                }
                options={[
                  { label: 'Next Payroll Cycle / Month Boundary', value: 'next_payroll_month' },
                  { label: 'Immediate on Approval', value: 'immediate' },
                  { label: 'Custom Chosen Effective Date', value: 'custom' },
                ]}
                helperText="Transfers take effect at the selected boundary to avoid mid-cycle conflicts"
              />
              <Divider />
              <Switch
                label="Require Dual-Manager Approval"
                checked={requireReleasingManagerApproval}
                onChange={(e) => setRequireReleasingManagerApproval(e.target.checked)}
              />
            </Stack>
          </Card>

          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Automated Cross-Module Reassignments</CardTitle>
              </CardHeader>
              <Switch
                label="Auto-Reassign Attendance Shifts"
                checked={autoReassignShifts}
                onChange={(e) => setAutoReassignShifts(e.target.checked)}
              />
              <Divider />
              <Switch
                label="Auto-Reassign Leave Approver"
                checked={autoReassignLeaveApprover}
                onChange={(e) => setAutoReassignLeaveApprover(e.target.checked)}
              />
            </Stack>
          </Card>
        </Stack>

        <Card variant="flat" padding="lg">
          <Stack gap="md">
            <CardHeader>
              <CardTitle>Transfer Workflow &amp; Summary</CardTitle>
            </CardHeader>

            <Stack gap="sm">
              <Card variant="flat" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <BezentIcon name="userCheck" size={16} />
                    <Stack gap="none">
                      <strong>Current Manager Approval</strong>
                      <CardDescription>
                        {requireReleasingManagerApproval
                          ? 'Dual-sign-off required before transfer'
                          : 'Optional for releasing manager'}
                      </CardDescription>
                    </Stack>
                  </Inline>
                  <Badge variant={requireReleasingManagerApproval ? 'info' : 'neutral'}>
                    {requireReleasingManagerApproval ? 'Required' : 'Skipped'}
                  </Badge>
                </Inline>
              </Card>

              <Card variant="tint-blue" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <BezentIcon name="users" size={16} />
                    <Stack gap="none">
                      <strong>Receiving Manager Acceptance</strong>
                      <CardDescription>New manager accepts transfer request</CardDescription>
                    </Stack>
                  </Inline>
                  <Badge variant="info">Step 2</Badge>
                </Inline>
              </Card>

              <Card variant="tint-green" padding="sm">
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <BezentIcon name="calendar" size={16} />
                    <Stack gap="none">
                      <strong>Effective on {effectiveDateLabel}</strong>
                      <CardDescription>
                        {autoReassignShifts || autoReassignLeaveApprover
                          ? 'Auto-syncs operational assignments'
                          : 'Manual operational reassignment'}
                      </CardDescription>
                    </Stack>
                  </Inline>
                  <Badge variant="success">Active</Badge>
                </Inline>
              </Card>
            </Stack>

            <Divider />

            <Stack gap="sm">
              <Inline justify="between" align="center">
                <CardDescription>Dual-Manager Approval</CardDescription>
                <Badge variant={requireReleasingManagerApproval ? 'success' : 'neutral'}>
                  {requireReleasingManagerApproval ? 'Required' : 'Single Approver'}
                </Badge>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Effective Alignment</CardDescription>
                <strong>{effectiveDateLabel}</strong>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Shift Roster Sync</CardDescription>
                <Badge variant={autoReassignShifts ? 'success' : 'neutral'}>
                  {autoReassignShifts ? 'Enabled' : 'Disabled'}
                </Badge>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Leave Approver Sync</CardDescription>
                <Badge variant={autoReassignLeaveApprover ? 'success' : 'neutral'}>
                  {autoReassignLeaveApprover ? 'Enabled' : 'Disabled'}
                </Badge>
              </Inline>
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export default TransfersLifecycleTab;
