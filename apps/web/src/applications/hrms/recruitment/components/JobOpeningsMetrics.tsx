import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { JobOpening } from '../types/jobOpening';

export interface JobOpeningsMetricsProps {
  jobs: JobOpening[];
}

export function JobOpeningsMetrics({ jobs }: JobOpeningsMetricsProps) {
  const totalJobs = jobs.length;
  const openJobs = jobs.filter((j) => j.status === 'open');
  const openPositions = openJobs.reduce((acc, j) => acc + (j.positionsCount - j.filledCount), 0);
  const totalInPipeline = openJobs.reduce((acc, j) => acc + j.totalApplicants, 0);
  const draftJobsCount = jobs.filter((j) => j.status === 'draft').length;
  const closedOrHoldCount = jobs.filter(
    (j) => j.status === 'closed' || j.status === 'on_hold',
  ).length;

  return (
    <RequestStatStrip
      ariaLabel="Job openings key metrics"
      stats={[
        {
          label: 'Total Requisitions',
          value: totalJobs,
          tone: 'neutral',
          hint: 'All created job postings',
        },
        {
          label: 'Open Positions',
          value: openPositions,
          tone: 'success',
          hint: 'Vacancies to fulfill',
        },
        {
          label: 'Active Candidates',
          value: totalInPipeline,
          tone: 'info',
          hint: 'Applicants across all open pipelines',
        },
        {
          label: 'Drafts & On Hold',
          value: draftJobsCount + closedOrHoldCount,
          tone: 'warning',
          hint: 'Inactive or paused requisitions',
        },
      ]}
    />
  );
}
