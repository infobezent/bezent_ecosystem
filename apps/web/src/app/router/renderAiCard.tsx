import type { AiLeaveRequestCard } from '../../platform/ai';
import { LeaveRequestChatCard } from '../../applications/hrms/ess/components/leave/LeaveRequestChatCard';

/** Joins a BEZENT AI card to the application component that completes it (ADR-030). */
export function renderAiCard(card: AiLeaveRequestCard, onNavigate: (path: string) => void) {
  if (card.type !== 'leave_request') return null;
  return (
    <LeaveRequestChatCard
      from={card.from}
      to={card.to}
      typeHint={card.leaveType}
      session={card.session}
      onNavigate={onNavigate}
    />
  );
}
