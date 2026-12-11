import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { AssessmentAssignment } from '../types/assessment';

export interface AssessmentMetricsProps {
  assessments: AssessmentAssignment[];
}

export function AssessmentMetrics({ assessments }: AssessmentMetricsProps) {
  const total = assessments.length;
  const inProgress = assessments.filter(
    (a) => a.status === 'assigned' || a.status === 'in_progress',
  ).length;
  const underReview = assessments.filter(
    (a) => a.status === 'submitted' || a.status === 'under_review',
  ).length;
  const passed = assessments.filter(
    (a) => a.status === 'evaluated' && a.decision === 'passed',
  ).length;

  return (
    <RequestStatStrip
      ariaLabel="Assessment key metrics"
      stats={[
        { label: 'Total Assigned', value: total, tone: 'neutral', hint: 'Practical tests' },
        {
          label: 'In Progress',
          value: inProgress,
          tone: 'info',
          hint: 'Active candidates',
        },
        {
          label: 'Under Review',
          value: underReview,
          tone: 'warning',
          hint: 'Awaiting grading',
        },
        {
          label: 'Passed & Cleared',
          value: passed,
          tone: 'success',
          hint: 'Ready for offer',
        },
      ]}
    />
  );
}
