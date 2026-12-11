import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { InterviewSchedule } from '../types/interview';

export interface InterviewMetricsProps {
  interviews: InterviewSchedule[];
  todayDate?: string;
}

export function InterviewMetrics({ interviews, todayDate = '2026-10-30' }: InterviewMetricsProps) {
  const todayCount = interviews.filter(
    (i) =>
      i.scheduledDate === todayDate && (i.status === 'scheduled' || i.status === 'in_progress'),
  ).length;

  const upcomingCount = interviews.filter(
    (i) => i.scheduledDate > todayDate && i.status === 'scheduled',
  ).length;

  const pendingFeedbackCount = interviews.filter(
    (i) => i.status === 'completed' && !i.scorecard,
  ).length;

  const completedWithScorecardCount = interviews.filter(
    (i) => i.status === 'completed' && Boolean(i.scorecard),
  ).length;

  return (
    <RequestStatStrip
      ariaLabel="Interviews schedule key metrics"
      stats={[
        {
          label: 'Interviews Today',
          value: todayCount,
          tone: 'neutral',
          hint: 'Active rounds scheduled for today',
        },
        {
          label: 'Upcoming Pipeline',
          value: upcomingCount,
          tone: 'info',
          hint: 'Scheduled rounds ahead',
        },
        {
          label: 'Completed & Evaluated',
          value: completedWithScorecardCount,
          tone: 'success',
          hint: 'Scorecards logged',
        },
        {
          label: 'Pending Feedback',
          value: pendingFeedbackCount,
          tone: 'warning',
          hint: 'Evaluations needed',
        },
      ]}
    />
  );
}
