import { Badge } from '../../../../design-system/components';
import type { TeamMemberOnLeave } from '../types/leaveOperations.types';

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const describeMember = (m: TeamMemberOnLeave) => {
  const range =
    m.startDate === m.endDate ? day(m.startDate) : `${day(m.startDate)} – ${day(m.endDate)}`;
  return `${m.employeeName}, ${range}${m.approved ? '' : ' (pending)'}`;
};

/** Tells an approver who else on the team is off during the requested dates. */
export function TeamClashNote({ members }: { members?: TeamMemberOnLeave[] }) {
  if (!members || members.length === 0) return null;
  const summary = members.map(describeMember).join('; ');
  return (
    <div title={summary}>
      <Badge variant="warning">
        {members.length === 1 ? '1 teammate off' : `${members.length} teammates off`}
      </Badge>
      <div>{summary}</div>
    </div>
  );
}
