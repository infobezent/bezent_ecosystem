import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import { WorkingDaysEditor } from '../../shifts/components/WorkingDaysEditor';
import { WeeklyOffConfigSection } from '../../shifts/components/WeeklyOffConfigSection';
import {
  parseWeeklyOffConfigFromWorkingDays,
  syncWorkingDaysWithWeeklyOff,
  type WeeklyOffConfig,
} from '../../shifts/utils/weeklyOff';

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
  const [weeklyOffConfig, setWeeklyOffConfig] = useState<WeeklyOffConfig>({
    saturdayRule: 'all_off',
    customSaturdayOffWeeks: [],
    sundayRule: 'every_off',
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchShiftRosterSettings();
      const loadedShifts = data.shifts ?? [];
      setShifts(loadedShifts);
      const defaultShift = loadedShifts[0];
      const resolvedDays = defaultShift?.workingDays?.length
        ? defaultShift.workingDays
        : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
      setWorkingDays(resolvedDays);
      const cfg = (
        defaultShift as (CompanyShiftTemplate & { weeklyOffConfig?: WeeklyOffConfig }) | undefined
      )?.weeklyOffConfig;
      setWeeklyOffConfig(parseWeeklyOffConfigFromWorkingDays(resolvedDays, cfg ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load working days settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleWorkingDaysChange = (nextDays: string[]) => {
    setWorkingDays(nextDays);
    setWeeklyOffConfig(parseWeeklyOffConfigFromWorkingDays(nextDays));
  };

  const handleWeeklyOffConfigChange = (nextConfig: WeeklyOffConfig) => {
    setWeeklyOffConfig(nextConfig);
    setWorkingDays((prev) => syncWorkingDaysWithWeeklyOff(prev, nextConfig));
  };

  const handleSave = async () => {
    if (workingDays.length === 0) {
      setError('Select at least one working day.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updatedShifts =
        shifts.length > 0
          ? shifts.map((s, idx) => (idx === 0 ? { ...s, workingDays, weeklyOffConfig } : s))
          : undefined;
      await updateShiftRosterSettings({
        ...(updatedShifts ? { shifts: updatedShifts } : {}),
      });
      toast.success('Company working days and weekly off rules updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update working days');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading working days..." />;
  }

  const saturdayExcluded = !workingDays.some((d) => d.split(':')[0] === 'Saturday');

  return (
    <Card variant="default" padding="lg">
      <Stack gap="lg">
        <div>
          <h3>Company Working Days &amp; Week Offs</h3>
          <p>
            Configure active working days and weekly off rules across Attendance, Leave, and ESS
            calendars.
          </p>
        </div>

        {error && (
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        )}

        <WorkingDaysEditor value={workingDays} onChange={handleWorkingDaysChange} />

        <WeeklyOffConfigSection
          value={weeklyOffConfig}
          onChange={handleWeeklyOffConfigChange}
          saturdayExcluded={saturdayExcluded}
        />

        <Inline justify="end">
          <Button variant="primary" onClick={handleSave} loading={saving}>
            Save Working Days
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
