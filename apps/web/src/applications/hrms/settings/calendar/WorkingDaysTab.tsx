import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Inline,
  LoadingState,
  Stack,
} from '../../../../design-system/components';
import { useToast } from '../../../../platform/toast';
import {
  fetchShiftRosterSettings,
  updateShiftRosterSettings,
} from '../../attendance/api/attendanceApi';
import type { CompanyShiftTemplate } from '../../attendance/types/attendance.types';

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/**
 * Configures the company-wide default working days and weekly offs
 * consumed by Leave, Attendance, and ESS calendars.
 */
export function WorkingDaysTab() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shifts, setShifts] = useState<CompanyShiftTemplate[]>([]);
  const [workingDays, setWorkingDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
  ]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchShiftRosterSettings();
      const loadedShifts = data.shifts ?? [];
      setShifts(loadedShifts);
      const defaultShift = loadedShifts[0];
      if (defaultShift?.workingDays?.length) {
        setWorkingDays(defaultShift.workingDays);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load working days settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const toggleDay = (day: string) => {
    setWorkingDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const handleSave = async () => {
    if (workingDays.length === 0) {
      setError('Select at least one working day.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const orderedDays = WEEKDAYS.filter((d) => workingDays.includes(d));
      const updatedShifts =
        shifts.length > 0
          ? shifts.map((s, idx) => (idx === 0 ? { ...s, workingDays: orderedDays } : s))
          : undefined;
      await updateShiftRosterSettings({
        ...(updatedShifts ? { shifts: updatedShifts } : {}),
      });
      toast.success('Company working days and week offs updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update working days');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading working days..." />;
  }

  const weekOffDays = WEEKDAYS.filter((d) => !workingDays.includes(d));

  return (
    <Card variant="default" padding="lg">
      <Stack gap="lg">
        <div>
          <h3>Company Working Days &amp; Week Offs</h3>
          <p>
            Select the active working days for your organization. Unselected days are marked as Week
            Off across Attendance, Leave, and ESS calendars.
          </p>
        </div>

        {error && (
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        )}

        <Inline gap="sm" wrap>
          {WEEKDAYS.map((day) => {
            const isSelected = workingDays.includes(day);
            return (
              <Button
                key={day}
                type="button"
                variant={isSelected ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => toggleDay(day)}
                aria-pressed={isSelected}
              >
                {day.slice(0, 3)}
              </Button>
            );
          })}
        </Inline>

        <Inline gap="sm" align="center" wrap>
          <span>Week Off:</span>
          {weekOffDays.length === 0 ? (
            <Badge variant="neutral">None</Badge>
          ) : (
            weekOffDays.map((day) => (
              <Badge key={day} variant="neutral">
                {day}
              </Badge>
            ))
          )}
        </Inline>

        <Inline justify="end">
          <Button variant="primary" onClick={handleSave} loading={saving}>
            Save Working Days
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
