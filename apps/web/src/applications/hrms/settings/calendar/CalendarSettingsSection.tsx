import { useState } from 'react';
import { Alert, Stack, Tabs, type TabItem } from '../../../../design-system/components';
import { HolidaysTab } from '../leave/HolidaysTab';
import { WorkingDaysTab } from './WorkingDaysTab';

type CalendarSettingsTabId = 'holidays' | 'working-days';

const CALENDAR_SETTINGS_TABS: Array<TabItem & { id: CalendarSettingsTabId }> = [
  { id: 'holidays', label: 'Public Holidays' },
  { id: 'working-days', label: 'Working Days & Week Offs' },
];

/**
 * Unified Working Calendar & Holidays workspace in HRMS Settings.
 * Centralizes shared holiday calendars and working-day/week-off schedules
 * consumed across Attendance, Leave, and ESS calendars.
 */
export function CalendarSettingsSection() {
  const [activeTab, setActiveTab] = useState<CalendarSettingsTabId>('holidays');

  return (
    <Stack gap="md">
      <Alert variant="info" title="Shared Calendar Source">
        Public holidays and working days configured here apply across Attendance, Leave, and ESS
        calendars.
      </Alert>

      <Tabs
        items={CALENDAR_SETTINGS_TABS}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as CalendarSettingsTabId)}
        variant="underline"
      />

      {activeTab === 'holidays' && <HolidaysTab />}
      {activeTab === 'working-days' && <WorkingDaysTab />}
    </Stack>
  );
}
