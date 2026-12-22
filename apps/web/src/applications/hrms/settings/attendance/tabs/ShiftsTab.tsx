import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Badge,
  LoadingState,
  Divider,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import { SettingsRow } from '../components/SettingsRow';
import {
  fetchShiftRosterSettings,
  updateShiftRosterSettings,
} from '../../../attendance/api/attendanceApi';
import type {
  CompanyShiftTemplate,
  ShiftRosterSettings,
} from '../../../attendance/types/attendance.types';
import { useToast } from '../../../../../platform/toast';
const MATCHING_WINDOW_OPTIONS = [
  { value: '15', label: '± 15 Minutes' },
  { value: '30', label: '± 30 Minutes' },
  { value: '45', label: '± 45 Minutes' },
  { value: '60', label: '± 60 Minutes (Standard)' },
  { value: '90', label: '± 90 Minutes' },
  { value: '120', label: '± 120 Minutes' },
];

/** Where shift templates and assignments are managed. */
export const SHIFTS_PAGE_PATH = '/hrms/shifts';

export function ShiftsTab() {
  const toast = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shift Settings State
  const [shifts, setShifts] = useState<CompanyShiftTemplate[]>([]);
  const [autoAllocationEnabled, setAutoAllocationEnabled] = useState(true);
  const [matchingWindowMinutes, setMatchingWindowMinutes] = useState(60);
  const [fallbackShiftId, setFallbackShiftId] = useState('shift_gen_std');
  const [allowOvernightSpanning, setAllowOvernightSpanning] = useState(true);

  // Shift Swap Rules
  const [allowSwapRequests, setAllowSwapRequests] = useState(true);
  const [swapCutoffHours, setSwapCutoffHours] = useState(24);
  const [requireManagerApproval, setRequireManagerApproval] = useState(true);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data: ShiftRosterSettings = await fetchShiftRosterSettings();
      setShifts(data.shifts ?? []);
      setAutoAllocationEnabled(data.autoShiftAllocation?.enabled ?? true);
      setMatchingWindowMinutes(data.autoShiftAllocation?.matchingWindowMinutes ?? 60);
      setFallbackShiftId(data.autoShiftAllocation?.fallbackShiftId ?? 'shift_gen_std');
      setAllowOvernightSpanning(data.autoShiftAllocation?.allowOvernightSpanning ?? true);

      setAllowSwapRequests(data.shiftSwapRules?.allowEmployeeRequests ?? true);
      setSwapCutoffHours(data.shiftSwapRules?.cutoffHours ?? 24);
      setRequireManagerApproval(data.shiftSwapRules?.requireManagerApproval ?? true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load shift settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveGlobalRosterRules = async () => {
    setSaving(true);
    setError(null);
    try {
      // Shift templates are saved on the Shifts page; only the rules are saved here.
      await updateShiftRosterSettings({
        autoShiftAllocation: {
          enabled: autoAllocationEnabled,
          matchingWindowMinutes: Number(matchingWindowMinutes),
          fallbackShiftId,
          allowOvernightSpanning,
        },
        shiftSwapRules: {
          allowEmployeeRequests: allowSwapRequests,
          cutoffHours: Number(swapCutoffHours),
          requireManagerApproval,
        },
      });
      toast.success('Shift allocation and roster rules updated successfully');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save roster rules');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading company shift templates & roster settings..." />;
  }

  const activeCount = shifts.filter((s) => s.isActive).length;
  const overnightCount = shifts.filter((s) => s.isOvernight).length;
  const totalAssignedWorkforce = shifts.reduce(
    (acc, curr) => acc + (curr.assignedEmployeesCount ?? 0),
    0,
  );

  return (
    <Stack gap="lg">
      {/* Alert Banners */}
      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Header & Quick Action */}
      <Card>
        <Inline justify="between" align="center">
          <Stack gap="xs">
            <h2 className="bezent-heading-md">Company Shifts & Rosters</h2>
            <p className="bezent-text-secondary">
              Configure auto-shift allocation and shift swap rules for attendance.
            </p>
          </Stack>
          <Button variant="primary" onClick={() => navigate(SHIFTS_PAGE_PATH)}>
            <Inline gap="xs" align="center">
              <BezentIcon name="shifts" size={14} />
              <span>Manage Shifts</span>
            </Inline>
          </Button>
        </Inline>
      </Card>

      <Alert variant="info" title="Shift templates and assignments live on the Shifts page">
        <Stack gap="sm">
          <span>
            Create, edit and switch shift templates on and off (timings, break and lunch, grace,
            working days and alternate Saturdays), and assign them to employees, departments or work
            locations, on the Shifts page.
          </span>
          <Inline>
            <Button variant="secondary" size="sm" onClick={() => navigate(SHIFTS_PAGE_PATH)}>
              Open Shifts page
            </Button>
          </Inline>
        </Stack>
      </Alert>

      {/* Metrics Row */}
      <Grid columns={4} gap="md">
        <Card>
          <Stack gap="xs">
            <span className="bezent-text-secondary">Total Defined Shifts</span>
            <span className="bezent-heading-lg">{shifts.length}</span>
            <Badge variant="neutral">Shift Templates</Badge>
          </Stack>
        </Card>
        <Card>
          <Stack gap="xs">
            <span className="bezent-text-secondary">Active Shifts</span>
            <span className="bezent-heading-lg">{activeCount}</span>
            <Badge variant="success">Operational</Badge>
          </Stack>
        </Card>
        <Card>
          <Stack gap="xs">
            <span className="bezent-text-secondary">Auto-Assignment</span>
            <span className="bezent-heading-lg">{autoAllocationEnabled ? 'Active' : 'Manual'}</span>
            <Badge variant={autoAllocationEnabled ? 'info' : 'warning'}>
              {autoAllocationEnabled
                ? `±${matchingWindowMinutes}m window`
                : 'Fixed assignments only'}
            </Badge>
          </Stack>
        </Card>
        <Card>
          <Stack gap="xs">
            <span className="bezent-text-secondary">Assigned Workforce</span>
            <span className="bezent-heading-lg">{totalAssignedWorkforce}</span>
            <Badge variant="neutral">
              {overnightCount} {overnightCount === 1 ? 'Overnight Shift' : 'Overnight Shifts'}
            </Badge>
          </Stack>
        </Card>
      </Grid>

      {/* Auto-Shift Allocation Rules */}
      <Card>
        <CardHeader>
          <CardTitle>Auto-Shift Assignment & Allocation Rules</CardTitle>
        </CardHeader>
        <Stack gap="md">
          <SettingsRow
            label="Enable Dynamic Auto-Shift Allocation"
            info="Automatically matches punches against company shifts based on punch-in timestamp without requiring static manual scheduling."
            control={
              <Switch
                checked={autoAllocationEnabled}
                onChange={(e) => setAutoAllocationEnabled(e.target.checked)}
              />
            }
          />
          <Divider />

          <SettingsRow
            label="Punch-In Matching Window"
            info="How close an employee's check-in punch must be to a shift's scheduled start time to be auto-assigned."
            control={
              <Select
                value={String(matchingWindowMinutes)}
                onChange={(e) => setMatchingWindowMinutes(Number(e.target.value))}
                options={MATCHING_WINDOW_OPTIONS}
              />
            }
          />
          <Divider />

          <SettingsRow
            label="Default Fallback Shift"
            info="The baseline shift assigned when an employee's punch does not match any shift window."
            control={
              <Select
                value={fallbackShiftId}
                onChange={(e) => setFallbackShiftId(e.target.value)}
                options={shifts
                  .filter((s) => s.isActive || s.id === fallbackShiftId)
                  .map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
              />
            }
          />
          <Divider />

          <SettingsRow
            label="Allow Overnight Spanning Shifts"
            info="Permit shifts that begin in the evening and cross midnight into the subsequent day boundary."
            control={
              <Switch
                checked={allowOvernightSpanning}
                onChange={(e) => setAllowOvernightSpanning(e.target.checked)}
              />
            }
          />
        </Stack>
      </Card>

      {/* Shift Swap & Request Rules */}
      <Card>
        <CardHeader>
          <CardTitle>Shift Swap & Roster Change Policy</CardTitle>
        </CardHeader>
        <Stack gap="md">
          <SettingsRow
            label="Allow Employee Shift Swap Requests"
            info="Permits employees to request swapping shifts with a colleague or requesting a shift reassignment via Self-Service."
            control={
              <Switch
                checked={allowSwapRequests}
                onChange={(e) => setAllowSwapRequests(e.target.checked)}
              />
            }
          />
          <Divider />

          <SettingsRow
            label="Advance Notice Cutoff (Hours)"
            info="Minimum number of hours prior to shift commencement that a swap request must be submitted."
            control={
              <Input
                type="number"
                min={1}
                max={168}
                value={String(swapCutoffHours)}
                onChange={(e) => setSwapCutoffHours(Number(e.target.value))}
              />
            }
          />
          <Divider />

          <SettingsRow
            label="Require Manager Approval"
            info="Whether the reporting manager must approve the swap request before roster changes become active."
            control={
              <Switch
                checked={requireManagerApproval}
                onChange={(e) => setRequireManagerApproval(e.target.checked)}
              />
            }
          />
        </Stack>
      </Card>

      {/* Global Save Button */}
      <Inline justify="end">
        <Button variant="primary" onClick={handleSaveGlobalRosterRules} loading={saving}>
          <Inline gap="xs" align="center">
            <BezentIcon name="check" size={16} />
            <span>Save Shift & Roster Settings</span>
          </Inline>
        </Button>
      </Inline>
    </Stack>
  );
}
