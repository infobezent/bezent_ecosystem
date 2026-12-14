import type { ComponentProps } from 'react';
import { BezentIcon } from '../../../../../design-system/icons';

type IconName = ComponentProps<typeof BezentIcon>['name'];

export interface LeaveKpiStripProps {
  availableBalance: number | string;
  leaveTaken: number;
  pendingRequests: number;
  approvedLeaves: number;
}

/**
 * Four compact KPI cards matching the Attendance summary card style.
 */
export function LeaveKpiStrip({
  availableBalance,
  leaveTaken,
  pendingRequests,
  approvedLeaves,
}: LeaveKpiStripProps) {
  const items: Array<{
    key: string;
    modifier: string;
    label: string;
    value: number | string;
    sub: string;
    icon: IconName;
  }> = [
    {
      key: 'available',
      modifier: 'ess-leave-kpi-card--available',
      label: 'Available Balance',
      value: availableBalance,
      sub: 'Days remaining',
      icon: 'leave',
    },
    {
      key: 'taken',
      modifier: 'ess-leave-kpi-card--taken',
      label: 'Leave Taken',
      value: leaveTaken,
      sub: 'This financial year',
      icon: 'calendar',
    },
    {
      key: 'pending',
      modifier: 'ess-leave-kpi-card--pending',
      label: 'Pending Requests',
      value: pendingRequests,
      sub: 'Awaiting approval',
      icon: 'clock',
    },
    {
      key: 'approved',
      modifier: 'ess-leave-kpi-card--approved',
      label: 'Approved Leaves',
      value: approvedLeaves,
      sub: 'This financial year',
      icon: 'checkCircle',
    },
  ];

  return (
    <div className="ess-leave-kpi-strip" role="region" aria-label="Leave summary metrics">
      {items.map((item) => (
        <div key={item.key} className={`ess-leave-kpi-card ${item.modifier}`}>
          <div className="ess-att-kpi-top">
            <span className="ess-att-kpi-value">{item.value}</span>
            <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
              <BezentIcon name={item.icon} size={15} color="currentColor" />
            </span>
          </div>
          <span className="ess-att-kpi-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
