import { useNavigate } from 'react-router-dom';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';

export interface OverviewMetricsProps {
  openJobsCount: number;
  totalVacancies: number;
  activeCandidatesCount: number;
  interviewsTodayCount: number;
  offersPendingCount: number;
  handoffsReadyCount: number;
}

export function OverviewMetrics({
  openJobsCount,
  totalVacancies,
  activeCandidatesCount,
  interviewsTodayCount,
  offersPendingCount,
  handoffsReadyCount,
}: OverviewMetricsProps) {
  const navigate = useNavigate();

  return (
    <RequestStatStrip
      ariaLabel="Recruitment overview key metrics"
      stats={[
        {
          label: 'Open Positions',
          value: openJobsCount,
          tone: 'neutral',
          hint: `${totalVacancies} vacancies — view all job requisitions`,
          onClick: () => navigate('/hrms/recruitment/job-openings'),
        },
        {
          label: 'Active Candidates',
          value: activeCandidatesCount,
          tone: 'info',
          hint: 'In active review — explore candidate directory',
          onClick: () => navigate('/hrms/recruitment/candidates'),
        },
        {
          label: 'Interviews Today',
          value: interviewsTodayCount,
          tone: 'warning',
          hint: "Scheduled panels — review today's schedule & scorecards",
          onClick: () => navigate('/hrms/recruitment/interviews'),
        },
        {
          label: 'Offers & Handoff',
          value: offersPendingCount,
          tone: 'success',
          hint: `${handoffsReadyCount} ready for onboarding — manage offers & handoff passport`,
          onClick: () => navigate('/hrms/recruitment/offers'),
        },
      ]}
    />
  );
}
