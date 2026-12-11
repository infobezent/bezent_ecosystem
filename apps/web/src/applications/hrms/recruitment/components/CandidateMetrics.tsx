import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import type { Candidate } from '../types/candidate';

export interface CandidateMetricsProps {
  candidates: Candidate[];
}

export function CandidateMetrics({ candidates }: CandidateMetricsProps) {
  const total = candidates.length;
  const inPipeline = candidates.filter(
    (c) =>
      c.currentStage === 'screening' ||
      c.currentStage === 'shortlisted' ||
      c.currentStage === 'interview' ||
      c.currentStage === 'assessment',
  ).length;

  const inInterview = candidates.filter((c) => c.currentStage === 'interview').length;
  const offersAndHired = candidates.filter(
    (c) => c.currentStage === 'offer' || c.currentStage === 'hired',
  ).length;

  return (
    <RequestStatStrip
      ariaLabel="Candidate directory key metrics"
      stats={[
        {
          label: 'Total Candidates',
          value: total,
          tone: 'neutral',
          hint: 'Total active applicant pool',
        },
        {
          label: 'In Pipeline',
          value: inPipeline,
          tone: 'info',
          hint: 'Screening to assessment stages',
        },
        {
          label: 'Completed & Hired',
          value: offersAndHired,
          tone: 'success',
          hint: 'Offers extended or joined',
        },
        {
          label: 'In Process',
          value: inInterview,
          tone: 'warning',
          hint: 'Active in interview rounds',
        },
      ]}
    />
  );
}

export default CandidateMetrics;
