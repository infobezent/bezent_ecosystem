import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { TalentProfile } from '../types/talentPool';

export interface TalentMetricsProps {
  talent: TalentProfile[];
}

export function TalentMetrics({ talent }: TalentMetricsProps) {
  const total = talent.length;
  const silverMedalists = talent.filter((t) => t.source === 'silver_medalist').length;
  const availableNow = talent.filter((t) => t.status === 'available').length;
  const expiringConsent = talent.filter(
    (t) => t.consentStatus === 'consent_expiring_soon' || t.consentStatus === 'consent_expired',
  ).length;

  return (
    <RequestStatStrip
      ariaLabel="Talent pool key metrics"
      stats={[
        {
          label: 'Total Talent Network',
          value: total,
          tone: 'neutral',
          hint: 'Retained profiles',
        },
        {
          label: 'Silver Medalists',
          value: silverMedalists,
          tone: 'info',
          hint: 'High-priority runner-ups',
        },
        {
          label: 'Ready to Re-Engage',
          value: availableNow,
          tone: 'success',
          hint: 'Actively open candidates',
        },
        {
          label: 'Consent Action Due',
          value: expiringConsent,
          tone: expiringConsent > 0 ? 'warning' : 'neutral',
          hint: expiringConsent > 0 ? 'Renewal required soon' : 'All compliant',
        },
      ]}
    />
  );
}
