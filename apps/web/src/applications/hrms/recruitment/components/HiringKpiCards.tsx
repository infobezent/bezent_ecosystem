import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { HiringKpiSummary } from '../types/report';

export interface HiringKpiCardsProps {
  kpis: HiringKpiSummary;
}

export function HiringKpiCards({ kpis }: HiringKpiCardsProps) {
  return (
    <RequestStatStrip
      ariaLabel="Hiring reports key metrics"
      stats={[
        {
          label: 'Time to Hire',
          value: `${kpis.avgTimeToHireDays}d`,
          tone: 'neutral',
          hint: 'Avg days — 4 days faster than industry median',
        },
        {
          label: 'Time to Fill',
          value: `${kpis.avgTimeToFillDays}d`,
          tone: 'warning',
          hint: 'Requisition approval to signed offer',
        },
        {
          label: 'Offer Acceptance Rate',
          value: `${kpis.offerAcceptanceRate}%`,
          tone: 'success',
          hint: `${kpis.totalHiresThisQuarter} hires closed this quarter`,
        },
        {
          label: 'Quality of Hire',
          value: `${kpis.qualityOfHireScore}%`,
          tone: 'info',
          hint: '90-day manager satisfaction index',
        },
      ]}
    />
  );
}
