import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Grid,
  Inline,
  Page,
  PageHeader,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  fetchHiringOverview,
  fetchJobRequisitions,
  fetchInterviews,
  adaptRequisitionToJobOpening,
  adaptInterviewToSchedule,
  type HiringOverviewData,
} from '../api';
import type { JobOpening } from '../types/jobOpening';
import type { InterviewSchedule } from '../types/interview';
import { OverviewMetrics } from '../components/OverviewMetrics';
import { ActiveJobsSpotlight } from '../components/ActiveJobsSpotlight';
import { TodayInterviewsWidget } from '../components/TodayInterviewsWidget';
import { RecentActivityWidget } from '../components/RecentActivityWidget';

export interface HiringOverviewPageProps {
  initialOverview?: HiringOverviewData;
  initialJobs?: JobOpening[];
  initialInterviews?: InterviewSchedule[];
}

export function HiringOverviewPage({
  initialOverview,
  initialJobs,
  initialInterviews,
}: HiringOverviewPageProps = {}) {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<HiringOverviewData | null>(initialOverview ?? null);
  const [jobs, setJobs] = useState<JobOpening[]>(initialJobs ?? []);
  const [interviews, setInterviews] = useState<InterviewSchedule[]>(initialInterviews ?? []);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const [ov, reqs, ivs] = await Promise.all([
        fetchHiringOverview(),
        fetchJobRequisitions({ limit: 50 }),
        fetchInterviews({ limit: 50 }),
      ]);
      setOverview(ov);
      setJobs(reqs.items.map((r) => adaptRequisitionToJobOpening(r)));
      setInterviews(ivs.items.map((i) => adaptInterviewToSchedule(i)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load hiring overview');
    }
  }, []);

  useEffect(() => {
    if (!initialOverview) {
      void loadOverview();
    }
  }, [initialOverview, loadOverview]);

  const today = new Date().toISOString().slice(0, 10);
  const openJobs = jobs.filter((j) => j.status === 'open');
  const totalVacancies =
    overview?.kpis.totalOpenings ?? openJobs.reduce((acc, j) => acc + j.positionsCount, 0);
  const activeCandidatesCount = overview?.kpis.activeCandidates ?? 0;
  const interviewsTodayCount =
    overview?.kpis.interviewsToday ??
    interviews.filter((i) => i.scheduledDate === today && i.status !== 'cancelled').length;
  const offersPendingCount = overview?.kpis.pendingOffers ?? 0;
  const handoffsReadyCount = overview?.kpis.readyForHandoff ?? 0;

  const navigationShortcuts = [
    {
      title: 'Job Openings',
      desc: 'Requisitions, vacancies & teams',
      path: '/hrms/recruitment/job-openings',
      icon: 'jobOpenings' as const,
    },
    {
      title: 'Candidate Directory',
      desc: 'Applicants, resumes & skills',
      path: '/hrms/recruitment/candidates',
      icon: 'candidates' as const,
    },
    {
      title: 'Hiring Pipeline',
      desc: 'Visual Kanban board',
      path: '/hrms/recruitment/pipeline',
      icon: 'pipeline' as const,
    },
    {
      title: 'Interviews & Panels',
      desc: 'Calendar slots & scorecards',
      path: '/hrms/recruitment/interviews',
      icon: 'interviews' as const,
    },
    {
      title: 'Technical Assessments',
      desc: 'Coding tests & design projects',
      path: '/hrms/recruitment/assessments',
      icon: 'tasks' as const,
    },
    {
      title: 'Job Offers & Approvals',
      desc: 'Compensation bands & sign-offs',
      path: '/hrms/recruitment/offers',
      icon: 'offers' as const,
    },
    {
      title: 'Onboarding Handoff',
      desc: 'Bridge to workforce onboarding',
      path: '/hrms/recruitment/onboarding-handoff',
      icon: 'onboarding' as const,
    },
    {
      title: 'Talent Pool & Network',
      desc: 'Silver medalists & consent',
      path: '/hrms/recruitment/talent-pool',
      icon: 'candidates' as const,
    },
    {
      title: 'Hiring Reports & Analytics',
      desc: 'Time to hire & channel ROI',
      path: '/hrms/recruitment/reports',
      icon: 'reports' as const,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Hiring Overview"
        actions={
          <Inline gap="sm">
            <Button variant="secondary" onClick={() => navigate('/hrms/recruitment/pipeline')}>
              <Inline align="center" gap="xs">
                <BezentIcon name="pipeline" size="action" />
                <span>View Kanban Pipeline</span>
              </Inline>
            </Button>

            <Button variant="dark" onClick={() => navigate('/hrms/recruitment/job-openings')}>
              <Inline align="center" gap="xs">
                <BezentIcon name="add" size="action" />
                <span>Post Job Opening</span>
              </Inline>
            </Button>
          </Inline>
        }
      />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadOverview()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Top Metrics */}
        <OverviewMetrics
          openJobsCount={overview?.kpis.openRequisitions ?? openJobs.length}
          totalVacancies={totalVacancies}
          activeCandidatesCount={activeCandidatesCount}
          interviewsTodayCount={interviewsTodayCount}
          offersPendingCount={offersPendingCount}
          handoffsReadyCount={handoffsReadyCount}
        />

        {/* 2. Main Two-Column Layout */}
        <Grid columns={2} gap="lg">
          {/* Left Column: Spotlight + Shortcuts */}
          <Stack gap="lg">
            <ActiveJobsSpotlight jobs={jobs} />

            {/* Quick Navigation Directory */}
            <Card variant="flat" padding="md">
              <CardBody>
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <span className="bezent-font-semibold bezent-text-base">
                      Talent Acquisition Modules
                    </span>
                    <span className="bezent-text-xs bezent-text-secondary">
                      10-Domain ATS Suite
                    </span>
                  </Inline>

                  <Grid columns={3} gap="sm">
                    {navigationShortcuts.map((s) => (
                      <div
                        key={s.path}
                        className="bezent-hiring-shortcut"
                        onClick={() => navigate(s.path)}
                      >
                        <Stack gap="xs">
                          <Inline align="center" gap="xs">
                            <BezentIcon name={s.icon} size="action" color="#0d9488" />
                            <span className="bezent-font-semibold bezent-text-xs">{s.title}</span>
                          </Inline>
                          <span className="bezent-text-xs bezent-text-secondary">{s.desc}</span>
                        </Stack>
                      </div>
                    ))}
                  </Grid>
                </Stack>
              </CardBody>
            </Card>
          </Stack>

          {/* Right Column: Today's Schedule + Live Activity */}
          <Stack gap="lg">
            <TodayInterviewsWidget interviews={interviews} todayDate={today} />

            <RecentActivityWidget />
          </Stack>
        </Grid>
      </Stack>
    </Page>
  );
}

export default HiringOverviewPage;
