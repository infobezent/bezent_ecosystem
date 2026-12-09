import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { OnboardingHandoffItem } from '../types/handoff';

export interface HandoffMetricsProps {
  handoffs: OnboardingHandoffItem[];
}

export function HandoffMetrics({ handoffs }: HandoffMetricsProps) {
  const readyCount = handoffs.filter((h) => h.status === 'ready_for_handoff').length;
  const inProgressCount = handoffs.filter(
    (h) => h.status === 'handoff_in_progress' || h.status === 'on_hold',
  ).length;
  const completedCount = handoffs.filter((h) => h.status === 'handoff_completed').length;
  const duplicateAlerts = handoffs.filter((h) => h.duplicateCheck.hasDuplicate).length;

  return (
    <RequestStatStrip
      ariaLabel="Onboarding handoff key metrics"
      stats={[
        {
          label: 'Ready for Handoff',
          value: readyCount,
          tone: 'info',
          hint: 'Awaiting case initialization',
        },
        {
          label: 'Pending Verification',
          value: inProgressCount,
          tone: 'warning',
          hint: 'BGV / signature pending',
        },
        {
          label: 'Handoffs Completed',
          value: completedCount,
          tone: 'success',
          hint: 'Onboarding cases active',
        },
        {
          label: 'Duplicate Check Alerts',
          value: duplicateAlerts,
          tone: duplicateAlerts > 0 ? 'danger' : 'neutral',
          hint: duplicateAlerts > 0 ? 'Re-hire / match detected' : 'Clean isolation',
        },
      ]}
    />
  );
}
