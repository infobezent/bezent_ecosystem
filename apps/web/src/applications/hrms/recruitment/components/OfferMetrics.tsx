import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { JobOffer } from '../types/offer';

export interface OfferMetricsProps {
  offers: JobOffer[];
}

export function OfferMetrics({ offers }: OfferMetricsProps) {
  const total = offers.length;
  const pendingApprovals = offers.filter(
    (o) => o.status === 'pending_approval' || o.status === 'draft',
  ).length;
  const awaitingAcceptance = offers.filter((o) => o.status === 'sent').length;
  const accepted = offers.filter((o) => o.status === 'accepted').length;
  const acceptanceRate =
    total > 0
      ? Math.round(
          (accepted / (accepted + offers.filter((o) => o.status === 'declined').length || 1)) * 100,
        )
      : 0;

  return (
    <RequestStatStrip
      ariaLabel="Offers key metrics"
      stats={[
        { label: 'Total Offers', value: total, tone: 'neutral', hint: 'Offers generated' },
        {
          label: 'Pending Sign-Off',
          value: pendingApprovals,
          tone: 'warning',
          hint: 'Internal review',
        },
        {
          label: 'Awaiting Candidate',
          value: awaitingAcceptance,
          tone: 'info',
          hint: 'Offers dispatched',
        },
        {
          label: 'Accepted & Joined',
          value: accepted,
          tone: 'success',
          hint: `${acceptanceRate}% acceptance rate`,
        },
      ]}
    />
  );
}
