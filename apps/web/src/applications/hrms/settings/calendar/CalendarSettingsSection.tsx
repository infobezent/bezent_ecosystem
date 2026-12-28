import { useEffect, useState } from 'react';
import { Alert, Stack, Tabs, type TabItem } from '../../../../design-system/components';
import { HolidaysTab } from '../leave/HolidaysTab';
import { WorkingDaysTab } from './WorkingDaysTab';

type CalendarSettingsTabId = 'holidays' | 'working-days';

const CALENDAR_SETTINGS_TABS: Array<TabItem & { id: CalendarSettingsTabId }> = [
  { id: 'holidays', label: 'Public Holidays' },
  { id: 'working-days', label: 'Working Days & Week Offs' },
];

function getInitialTab(): CalendarSettingsTabId {
  if (typeof window === 'undefined') return 'holidays';
  const param = new URLSearchParams(window.location.search).get('tab');
  return param === 'working-days' ? 'working-days' : 'holidays';
}

/**
 * Unified Working Calendar & Holidays workspace in HRMS Settings.
 * Centralizes shared holiday calendars and working-day/week-off schedules
 * consumed across Attendance, Leave, and ESS calendars.
 */
export function CalendarSettingsSection() {
  const [activeTab, setActiveTab] = useState<CalendarSettingsTabId>(getInitialTab);

  const handleTabChange = (nextId: string) => {
    const next = nextId === 'working-days' ? 'working-days' : 'holidays';
    setActiveTab(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', next);
      window.history.replaceState(window.history.state, '', url);
    }
  };

  useEffect(() => {
    setActiveTab(getInitialTab());
  }, []);

  return (
    <Stack gap="md">
      <Alert variant="info" title="Shared Calendar Source">
        Public holidays and working days configured here apply across Attendance, Leave, and ESS
        calendars.
      </Alert>

      <Tabs
        items={CALENDAR_SETTINGS_TABS}
        activeId={activeTab}
        onChange={handleTabChange}
        variant="underline"
      />

      {activeTab === 'holidays' && <HolidaysTab />}
      {activeTab === 'working-days' && <WorkingDaysTab />}
    </Stack>
  );
}
