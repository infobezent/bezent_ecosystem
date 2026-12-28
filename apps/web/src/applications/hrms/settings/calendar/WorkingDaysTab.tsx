import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { WorkingDaysEditor, getOffWeeksFromToken } from '../../shifts/components/WorkingDaysEditor';
import { parseWeeklyOffConfigFromWorkingDays } from '../../shifts/utils/weeklyOff';

const PRESETS: Array<{ id: string; label: string; days: string[] }> = [
  {
    id: 'mon-fri',
    label: 'Mon–Fri (5-Day)',
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  },
  {
    id: 'mon-sat',
    label: 'Mon–Sat (6-Day)',
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  },
  {
    id: '2nd-4th-sat',
    label: '2nd & 4th Sat Off',
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday:off:2,4'],
  },
  {
    id: '1st-3rd-sat',
    label: '1st & 3rd Sat Off',
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday:off:1,3'],
  },
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

function computeMonthPreview(workingDays: string[]) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const monthLabel = now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

  const tokenByDay = new Map<string, string>();
  for (const token of workingDays) {
    const day = token.split(':')[0]?.trim();
    if (day) tokenByDay.set(day, token);
  }

  let workingCount = 0;
  let weekOffCount = 0;

  for (let d = 1; d <= totalDays; d++) {
    const date = new Date(year, month, d);
    const dayName = WEEKDAY_NAMES[date.getDay()]!;
    const token = tokenByDay.get(dayName);
    if (!token) {
      weekOffCount++;
      continue;
    }
    const offWeeks = getOffWeeksFromToken(token);
    if (offWeeks.length === 0) {
      workingCount++;
      continue;
    }
    const nth = Math.floor((d - 1) / 7) + 1;
    const isLast = d + 7 > totalDays;
    const isOff = offWeeks.includes(String(nth)) || (isLast && offWeeks.includes('last'));
    if (isOff) {
      weekOffCount++;
    } else {
      workingCount++;
    }
  }

  return { monthLabel, totalDays, workingCount, weekOffCount };
}

/**
 * Configures the company-wide default working days and weekly off rules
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

  const monthPreview = useMemo(() => computeMonthPreview(workingDays), [workingDays]);

  const handleSave = async () => {
    if (workingDays.length === 0) {
      setError('Select at least one working day.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const weeklyOffConfig = parseWeeklyOffConfigFromWorkingDays(workingDays);
      const updatedShifts =
        shifts.length > 0
          ? shifts.map((s, idx) => (idx === 0 ? { ...s, workingDays, weeklyOffConfig } : s))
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

  return (
    <Card variant="default" padding="lg">
      <Stack gap="lg">
        <div>
          <h3>Company Working Days &amp; Week Offs</h3>
          <p>Configure active working days across Attendance, Leave, and ESS calendars.</p>
        </div>

        {error && (
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        )}

        <Inline gap="sm" align="center" wrap>
          <span>Quick Presets:</span>
          {PRESETS.map((preset) => {
            const isActive =
              preset.days.length === workingDays.length &&
              preset.days.every((d, i) => workingDays[i] === d);
            return (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={isActive ? 'primary' : 'secondary'}
                onClick={() => setWorkingDays(preset.days)}
              >
                {preset.label}
              </Button>
            );
          })}
        </Inline>

        <WorkingDaysEditor value={workingDays} onChange={setWorkingDays} />

        <Card variant="flat" padding="md">
          <Inline justify="between" align="center" wrap>
            <Inline gap="sm" align="center" wrap>
              <strong>{monthPreview.monthLabel} Preview:</strong>
              <Badge variant="success">{monthPreview.workingCount} Working Days</Badge>
              <Badge variant="neutral">{monthPreview.weekOffCount} Week Offs</Badge>
            </Inline>
            <span>{monthPreview.totalDays} calendar days total</span>
          </Inline>
        </Card>

        <Inline justify="end">
          <Button variant="primary" onClick={handleSave} loading={saving}>
            Save Working Days
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
