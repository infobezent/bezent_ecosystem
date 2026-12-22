import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Grid,
  Stack,
  Inline,
  Button,
  Alert,
  Badge,
  LoadingState,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type { AttendanceSettingsTabProps } from '../components/SettingsFieldset';
import {
  fetchShiftRosterSettings,
  updateShiftRosterSettings,
} from '../../../attendance/api/attendanceApi';
import type {
  CompanyShiftTemplate,
  ShiftRosterSettings,
} from '../../../attendance/types/attendance.types';
import { useToast } from '../../../../../platform/toast';

/** Where shift templates and assignments are managed. */
export const SHIFTS_PAGE_PATH = '/hrms/shifts';

export function ShiftsTab({ readOnly = false }: AttendanceSettingsTabProps) {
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
              An overview of the company&apos;s shift templates and who works on them.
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
            <span className="bezent-text-secondary">Shift Assignment</span>
            <span className="bezent-heading-lg">Roster</span>
            <Badge variant="neutral">Assigned per employee</Badge>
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

      <Alert variant="info">
        Shifts come from roster assignments. Automatic shift allocation by punch time and employee
        shift swap requests are not available yet.
      </Alert>

      {/* Global Save Button */}
      <Inline justify="end">
        {/* View-only users can still open the Shifts page; only saving is disabled (audit ATT-42). */}
        <Button
          variant="primary"
          onClick={handleSaveGlobalRosterRules}
          loading={saving}
          disabled={readOnly}
        >
          <Inline gap="xs" align="center">
            <BezentIcon name="check" size={16} />
            <span>Save Shift & Roster Settings</span>
          </Inline>
        </Button>
      </Inline>
    </Stack>
  );
}
