import { useLocation, useNavigate } from 'react-router-dom';
import { Tabs, type TabItem } from '../../../../design-system/components';

export type LeaveSectionGroup = 'requests' | 'balances' | 'calendar';

export interface LeaveSectionTab extends TabItem {
  path: string;
}

export const LEAVE_REQUESTS_TABS: LeaveSectionTab[] = [
  { id: 'requests', label: 'Requests', path: '/hrms/leave/requests' },
  { id: 'approvals', label: 'Approvals', path: '/hrms/leave/approvals' },
];

export const LEAVE_BALANCES_TABS: LeaveSectionTab[] = [
  { id: 'balances', label: 'Leave Balances', path: '/hrms/leave/balances' },
  { id: 'year-end', label: 'Year-End & Encashment', path: '/hrms/leave/year-end' },
];

export const LEAVE_CALENDAR_TABS: LeaveSectionTab[] = [
  { id: 'calendar', label: 'Team Calendar', path: '/hrms/leave/calendar' },
  { id: 'holidays', label: 'Holiday Calendar', path: '/hrms/leave/holidays' },
];

export const LEAVE_TABS_BY_GROUP: Record<LeaveSectionGroup, LeaveSectionTab[]> = {
  requests: LEAVE_REQUESTS_TABS,
  balances: LEAVE_BALANCES_TABS,
  calendar: LEAVE_CALENDAR_TABS,
};

export interface LeaveSectionTabsProps {
  group: LeaveSectionGroup;
}

/**
 * Tab strip for the grouped Leave sub-nav hubs (Requests, Balances, Calendar).
 * The URL is the only tab state so deep links, bookmarks, and back/forward work natively.
 */
export function LeaveSectionTabs({ group }: LeaveSectionTabsProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const tabs = LEAVE_TABS_BY_GROUP[group];
  const normalizedPath = location.pathname.replace(/\/+$/, '');
  const activeTab = tabs.find((tab) => tab.path === normalizedPath) ?? tabs[0];

  return (
    <Tabs
      items={tabs}
      activeId={activeTab?.id}
      onChange={(id) => {
        const tab = tabs.find((t) => t.id === id);
        if (tab) navigate(`${tab.path}${location.search}`);
      }}
    />
  );
}

export default LeaveSectionTabs;
