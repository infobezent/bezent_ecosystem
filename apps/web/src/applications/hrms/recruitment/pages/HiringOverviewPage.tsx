import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Divider,
  Grid,
  Inline,
  LocaleDatePicker,
  Page,
  PageHeader,
  ProgressBar,
  Select,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { AttendanceGenericKpiCard } from '../../attendance/components/AttendanceKpiCards';
import { WorkforceInfoPopover } from '../../overview/components/WorkforceInfoPopover';
import {
  fetchHiringOverview,
  fetchInterviews,
  peekHiringOverview,
  peekInterviews,
  adaptInterviewToSchedule,
  type HiringOverviewData,
} from '../api';
import type { JobOpening } from '../types/jobOpening';
import type { InterviewSchedule } from '../types/interview';
import { TodayInterviewsWidget } from '../components/TodayInterviewsWidget';

export interface HiringOverviewPageProps {
  initialOverview?: HiringOverviewData;
  initialJobs?: JobOpening[];
  initialInterviews?: InterviewSchedule[];
}

type DatePreset = 'this_week' | 'this_month' | 'custom';

function getDateRange(preset: DatePreset, customFrom: string, customTo: string) {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === 'this_week') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { from: start.toISOString().slice(0, 10), to };
  }
  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: start.toISOString().slice(0, 10), to };
  }
  return { from: customFrom || to, to: customTo || to };
}

export function HiringOverviewPage({
  initialOverview,
  initialJobs,
  initialInterviews,
}: HiringOverviewPageProps = {}) {
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);
  const initialRange = useMemo(() => getDateRange('this_month', '', ''), []);
  const cachedInitialOverview = useMemo(
    () =>
      initialOverview || initialJobs
        ? null
        : peekHiringOverview({ from: initialRange.from, to: initialRange.to }),
    [initialOverview, initialJobs, initialRange.from, initialRange.to],
  );
  const cachedInitialInterviews = useMemo(
    () =>
      initialOverview || initialJobs ? null : peekInterviews({ scheduledDate: today, limit: 25 }),
    [initialOverview, initialJobs, today],
  );

  const [overview, setOverview] = useState<HiringOverviewData | null>(
    initialOverview ?? cachedInitialOverview ?? null,
  );
  const [jobs] = useState<JobOpening[]>(initialJobs ?? []);
  const [interviews, setInterviews] = useState<InterviewSchedule[]>(
    initialInterviews ??
      cachedInitialInterviews?.items.map((i) => adaptInterviewToSchedule(i)) ??
      [],
  );
  const [departmentId, setDepartmentId] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [loading, setLoading] = useState(
    !initialOverview && !initialJobs && !cachedInitialOverview,
  );
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(
    () => getDateRange(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo],
  );

  const loadOverview = useCallback(async () => {
    const ovParams = {
      departmentId: departmentId || undefined,
      from: range.from,
      to: range.to,
    };
    const ivParams = { scheduledDate: today, limit: 25 };
    const hasCached = Boolean(peekHiringOverview(ovParams));
    if (!hasCached) {
      setLoading(true);
    }
    setError(null);
    try {
      const [ov, ivs] = await Promise.all([
        fetchHiringOverview(ovParams),
        fetchInterviews(ivParams),
      ]);
      setOverview(ov);
      setInterviews(ivs.items.map((i) => adaptInterviewToSchedule(i)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load hiring overview');
    } finally {
      setLoading(false);
    }
  }, [departmentId, range.from, range.to, today]);

  useEffect(() => {
    if (!initialOverview && !initialJobs) {
      void loadOverview();
    }
  }, [initialOverview, initialJobs, loadOverview]);

  const openJobsCount =
    overview?.kpis.openRequisitions ?? jobs.filter((j) => j.status === 'open').length;
  const totalVacancies =
    overview?.kpis.totalOpenings ??
    jobs.filter((j) => j.status === 'open').reduce((acc, j) => acc + j.positionsCount, 0);
  const activeCandidatesCount = overview?.kpis.activeCandidates ?? 0;
  const interviewsTodayCount =
    overview?.kpis.interviewsToday ??
    interviews.filter((i) => i.scheduledDate === today && i.status !== 'cancelled').length;
  const pendingOffersCount = overview?.kpis.pendingOffers ?? 0;
  const handoffsReadyCount = overview?.kpis.readyForHandoff ?? 0;

  const alerts = overview?.healthAlerts ?? {
    overduePositions: 0,
    feedbackOverdue: 0,
    pendingOfferApprovals: 0,
    staleCandidates: 0,
  };

  const healthItems = [
    {
      label: `${alerts.overduePositions} overdue roles`,
      action: 'Review',
      path: '/hrms/recruitment/job-openings',
      variant: 'danger' as const,
      count: alerts.overduePositions,
    },
    {
      label: `${alerts.feedbackOverdue} feedback overdue`,
      action: 'Follow up',
      path: '/hrms/recruitment/interviews',
      variant: 'warning' as const,
      count: alerts.feedbackOverdue,
    },
    {
      label: `${alerts.pendingOfferApprovals} offer approvals`,
      action: 'Approve',
      path: '/hrms/recruitment/offers',
      variant: 'warning' as const,
      count: alerts.pendingOfferApprovals,
    },
    {
      label: `${alerts.staleCandidates} inactive 7d+`,
      action: 'Engage',
      path: '/hrms/recruitment/pipeline',
      variant: 'info' as const,
      count: alerts.staleCandidates,
    },
  ];

  const spotlightRows = useMemo(() => {
    if (overview?.activeJobs?.length) {
      return overview.activeJobs;
    }
    return jobs
      .filter((j) => j.status === 'open')
      .slice(0, 6)
      .map((j) => ({
        id: j.id,
        jobCode: j.jobCode,
        title: j.title,
        department: j.department,
        location: j.location,
        openings: j.positionsCount,
        filledCount: j.filledCount,
        applicants: j.totalApplicants,
        daysOpen: 0,
        recruiterName: 'TA Team',
        healthStatus: 'on_track' as const,
        priority: 'medium',
      }));
  }, [overview?.activeJobs, jobs]);

  const moduleShortcuts = [
    { label: 'Job Openings', path: '/hrms/recruitment/job-openings', icon: 'jobOpenings' as const },
    { label: 'Candidates', path: '/hrms/recruitment/candidates', icon: 'candidates' as const },
    { label: 'Pipeline', path: '/hrms/recruitment/pipeline', icon: 'pipeline' as const },
    { label: 'Interviews', path: '/hrms/recruitment/interviews', icon: 'interviews' as const },
    { label: 'Assessments', path: '/hrms/recruitment/assessments', icon: 'tasks' as const },
    { label: 'Offers', path: '/hrms/recruitment/offers', icon: 'offers' as const },
    { label: 'Handoff', path: '/hrms/recruitment/onboarding-handoff', icon: 'onboarding' as const },
    { label: 'Talent Pool', path: '/hrms/recruitment/talent-pool', icon: 'candidates' as const },
    { label: 'Analytics', path: '/hrms/recruitment/reports', icon: 'reports' as const },
  ];

  const deptOptions = [
    { value: '', label: 'All Departments' },
    ...(overview?.departments?.map((d) => ({ value: d.id, label: d.name })) ?? []),
  ];

  return (
    <Page maxWidth="full" gap="md">
      <div className="bezent-att-overview-wrapper">
        {/* A. Header */}
        <PageHeader
          title={
            <div className="bezent-att-title-row">
              <h1 className="bezent-page-header__title">Hiring Overview</h1>
              <WorkforceInfoPopover
                label="Hiring Overview"
                tooltip="Live recruitment command center across open requisitions, pipeline funnel, interviews, offers, and handoffs."
              />
              <div className="bezent-att-sync-status-pill">
                <span className="bezent-att-sync-dot" />
                <span>ATS Live</span>
              </div>
              <Badge variant="neutral" size="sm">
                {openJobsCount} Open Reqs
              </Badge>
            </div>
          }
          actions={
            <div className="bezent-att-header-controls">
              <div className="bezent-att-filter-pill">
                <BezentIcon name="schedule" size={14} className="bezent-att-filter-icon" />
                <Select
                  size="sm"
                  width="auto"
                  aria-label="Date range"
                  value={datePreset}
                  options={[
                    { value: 'this_week', label: 'This week' },
                    { value: 'this_month', label: 'This month' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                  onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                />
              </div>

              {datePreset === 'custom' && (
                <div className="bezent-att-custom-dates">
                  <LocaleDatePicker
                    ariaLabel="Start Date"
                    value={customFrom}
                    onChange={(val) => setCustomFrom(val)}
                  />
                  <span className="bezent-att-filter-separator">to</span>
                  <LocaleDatePicker
                    ariaLabel="End Date"
                    value={customTo}
                    onChange={(val) => setCustomTo(val)}
                  />
                </div>
              )}

              <div className="bezent-att-filter-pill">
                <BezentIcon name="organization" size={14} className="bezent-att-filter-icon" />
                <Select
                  size="sm"
                  width="auto"
                  aria-label="Department"
                  value={departmentId}
                  options={deptOptions}
                  onChange={(e) => setDepartmentId(e.target.value)}
                />
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/hrms/recruitment/pipeline')}
              >
                <Inline align="center" gap="xs">
                  <BezentIcon name="pipeline" size="action" />
                  <span>View Kanban Pipeline</span>
                </Inline>
              </Button>

              <Button
                variant="dark"
                size="sm"
                onClick={() => navigate('/hrms/recruitment/job-openings')}
              >
                <Inline align="center" gap="xs">
                  <BezentIcon name="add" size="action" />
                  <span>Post Job Opening</span>
                </Inline>
              </Button>
            </div>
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

          {/* B. 4 Executive KPI Cards (4 distinct built-in graph styles) */}
          <Grid columns={4} gap="md">
            <AttendanceGenericKpiCard
              heading="Open Positions"
              ariaLabel="Open Positions"
              value={openJobsCount}
              subPillText={`${totalVacancies} total vacancies`}
              subPillVariant="blue"
              badgeText={`${overview?.kpis.filledPositions ?? 0} filled`}
              badgeVariant="info"
              defaultIcon="jobOpenings"
              colorScheme="blue"
              graphType="bar"
              graphTag="7D OPENINGS"
              points={overview?.trends?.openings}
              loading={loading}
              onClick={() => navigate('/hrms/recruitment/job-openings')}
            />
            <AttendanceGenericKpiCard
              heading="Active Candidates"
              ariaLabel="Active Candidates"
              value={activeCandidatesCount}
              subPillText="Across active reqs"
              subPillVariant="active"
              badgeText={`${overview?.kpis.pendingAssessments ?? 0} in review`}
              badgeVariant="info"
              defaultIcon="candidates"
              colorScheme="employees"
              graphType="area"
              graphTag="7D INFLOW"
              points={overview?.trends?.candidates}
              loading={loading}
              onClick={() => navigate('/hrms/recruitment/candidates')}
            />
            <AttendanceGenericKpiCard
              heading="Interviews Today"
              ariaLabel="Interviews Today"
              value={interviewsTodayCount}
              subPillText="Scheduled rounds"
              subPillVariant="amber"
              badgeText={`${alerts.feedbackOverdue} feedback due`}
              badgeVariant={alerts.feedbackOverdue > 0 ? 'warning' : 'success'}
              defaultIcon="interviews"
              colorScheme="amber"
              graphType="square"
              graphTag="7D ROUNDS"
              points={overview?.trends?.interviews}
              loading={loading}
              onClick={() => navigate('/hrms/recruitment/interviews')}
            />
            <AttendanceGenericKpiCard
              heading="Offers & Handoffs"
              ariaLabel="Offers and Handoffs"
              value={pendingOffersCount + handoffsReadyCount}
              subPillText={`${pendingOffersCount} offers · ${handoffsReadyCount} handoff`}
              subPillVariant="purple"
              badgeText={`${overview?.kpis.offerAcceptanceRate ?? 0}% accepted`}
              badgeVariant="success"
              defaultIcon="offers"
              colorScheme="purple"
              graphType="telemetry"
              graphTag="7D PIPELINE"
              points={overview?.trends?.offersHandoffs}
              loading={loading}
              onClick={() => navigate('/hrms/recruitment/offers')}
            />
          </Grid>

          {/* C. Hiring Health & Attention Strip (4 clean equal tiles) */}
          <Grid columns={4} gap="md">
            {healthItems.map((h) => (
              <Button key={h.label} variant="outline" size="md" onClick={() => navigate(h.path)}>
                <Inline justify="between" align="center" className="w-full" gap="xs">
                  <Inline align="center" gap="xs">
                    <BezentIcon
                      name={h.count > 0 ? 'approvals' : 'check'}
                      size={14}
                      color={h.count > 0 ? '#d97706' : '#10b981'}
                    />
                    <span className="bezent-font-semibold bezent-text-xs">{h.label}</span>
                  </Inline>
                  <span className="bezent-text-xs bezent-text-secondary">{h.action} →</span>
                </Inline>
              </Button>
            ))}
          </Grid>

          {/* D. Visual Analytics: Pipeline Funnel + Action Center */}
          <Grid columns={2} gap="lg">
            {/* Left: Pipeline Stage Funnel */}
            <Card variant="flat" padding="lg" className="bezent-att-trends-card">
              <CardHeader className="bezent-att-trends-header">
                <div className="bezent-att-trends-header-left">
                  <div className="bezent-att-trends-title-group">
                    <div className="bezent-att-trends-icon">
                      <BezentIcon name="pipeline" size={16} />
                    </div>
                    <CardTitle className="bezent-att-trends-title">Pipeline Stage Funnel</CardTitle>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/hrms/recruitment/pipeline')}
                >
                  View Pipeline →
                </Button>
              </CardHeader>
              <CardBody>
                <Stack gap="md">
                  {(() => {
                    const funnelStages = overview?.funnel ?? [];
                    const maxCount = Math.max(1, ...funnelStages.map((s) => s.count));
                    if (funnelStages.length === 0) {
                      return (
                        <span className="bezent-text-xs bezent-text-secondary">
                          No pipeline stages configured yet.
                        </span>
                      );
                    }
                    return funnelStages.map((st) => {
                      const barVariant =
                        st.stageType === 'terminal_success'
                          ? 'success'
                          : st.stageType === 'terminal_rejection' ||
                              st.stageType === 'terminal_withdrawal'
                            ? 'danger'
                            : 'primary';
                      return (
                        <Grid key={st.stageId} columns={3} gap="sm">
                          <Inline align="center" gap="xs">
                            <span className="bezent-font-medium bezent-text-sm">{st.name}</span>
                          </Inline>
                          <Inline align="center">
                            <ProgressBar
                              value={st.count}
                              max={maxCount}
                              variant={barVariant}
                              size="sm"
                              aria-label={`${st.name} count ${st.count}`}
                            />
                          </Inline>
                          <Inline justify="end" align="center" gap="xs">
                            <span className="bezent-font-semibold bezent-text-sm">{st.count}</span>
                            <span className="bezent-text-xs bezent-text-secondary">
                              · {st.conversionPct ?? 0}% · {st.avgDays ?? 0}d
                            </span>
                          </Inline>
                        </Grid>
                      );
                    });
                  })()}
                </Stack>
              </CardBody>
            </Card>

            {/* Right: Hiring Action Center + Today's Interviews */}
            <Stack gap="lg">
              <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                <CardHeader className="bezent-att-trends-header">
                  <div className="bezent-att-trends-header-left">
                    <div className="bezent-att-trends-title-group">
                      <div className="bezent-att-trends-icon">
                        <BezentIcon name="tasks" size={16} />
                      </div>
                      <CardTitle className="bezent-att-trends-title">
                        Hiring Action Center
                      </CardTitle>
                    </div>
                  </div>
                  <Badge variant="neutral" size="sm">
                    {(overview?.kpis.pendingAssessments ?? 0) +
                      alerts.pendingOfferApprovals +
                      handoffsReadyCount +
                      alerts.feedbackOverdue}{' '}
                    Pending
                  </Badge>
                </CardHeader>
                <CardBody>
                  <Grid columns={2} gap="sm">
                    {[
                      {
                        label: 'Pending Assessments',
                        count: overview?.kpis.pendingAssessments ?? 0,
                        path: '/hrms/recruitment/assessments',
                        icon: 'tasks' as const,
                      },
                      {
                        label: 'Offer Approvals',
                        count: alerts.pendingOfferApprovals,
                        path: '/hrms/recruitment/offers',
                        icon: 'offers' as const,
                      },
                      {
                        label: 'Handoffs Ready',
                        count: handoffsReadyCount,
                        path: '/hrms/recruitment/onboarding-handoff',
                        icon: 'onboarding' as const,
                      },
                      {
                        label: 'Feedback Overdue',
                        count: alerts.feedbackOverdue,
                        path: '/hrms/recruitment/interviews',
                        icon: 'interviews' as const,
                      },
                    ].map((act) => (
                      <Button
                        key={act.label}
                        variant="outline"
                        size="md"
                        onClick={() => navigate(act.path)}
                      >
                        <Inline justify="between" align="center" className="w-full" gap="xs">
                          <Inline align="center" gap="xs">
                            <BezentIcon name={act.icon} size={14} />
                            <span className="bezent-font-medium bezent-text-xs">{act.label}</span>
                          </Inline>
                          <Inline align="center" gap="xs">
                            <Badge variant={act.count > 0 ? 'warning' : 'neutral'} size="sm">
                              {act.count}
                            </Badge>
                            <span className="bezent-text-xs bezent-text-secondary">→</span>
                          </Inline>
                        </Inline>
                      </Button>
                    ))}
                  </Grid>
                </CardBody>
              </Card>

              <TodayInterviewsWidget interviews={interviews} todayDate={today} />

              <Card variant="flat" padding="md">
                <CardBody>
                  <Stack gap="sm">
                    <Inline justify="between" align="center">
                      <span className="bezent-font-semibold bezent-text-sm">
                        Talent Acquisition Modules
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate('/hrms/recruitment/reports')}
                      >
                        Hiring Analytics →
                      </Button>
                    </Inline>
                    <Inline gap="xs" wrap>
                      {moduleShortcuts.map((m) => (
                        <Button
                          key={m.path}
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(m.path)}
                        >
                          <Inline align="center" gap="xs">
                            <BezentIcon name={m.icon} size={14} />
                            <span>{m.label}</span>
                          </Inline>
                        </Button>
                      ))}
                    </Inline>
                  </Stack>
                </CardBody>
              </Card>
            </Stack>
          </Grid>

          {/* E. Operational Row: Option 1 Clean Spotlight + Live Activity */}
          <Grid columns={2} gap="lg">
            {/* Left: Active Requisitions Spotlight */}
            <Card variant="flat" padding="lg" className="bezent-att-trends-card">
              <CardHeader className="bezent-att-trends-header">
                <div className="bezent-att-trends-header-left">
                  <div className="bezent-att-trends-title-group">
                    <div className="bezent-att-trends-icon">
                      <BezentIcon name="jobOpenings" size={16} />
                    </div>
                    <CardTitle className="bezent-att-trends-title">
                      Active Requisitions Spotlight
                    </CardTitle>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/hrms/recruitment/job-openings')}
                >
                  All Jobs →
                </Button>
              </CardHeader>
              <CardBody>
                <Stack gap="xs">
                  {spotlightRows.length === 0 ? (
                    <span className="bezent-text-xs bezent-text-secondary">
                      No open requisitions.
                    </span>
                  ) : (
                    spotlightRows.slice(0, 5).map((row, idx) => (
                      <div key={row.id}>
                        {idx > 0 && <Divider />}
                        <div
                          onClick={() => navigate('/hrms/recruitment/job-openings')}
                          className="bezent-hiring-clickable py-2"
                        >
                          <Inline justify="between" align="center" gap="md">
                            <Stack gap="none">
                              <span className="bezent-table-meta-title">{row.title}</span>
                              <span className="bezent-text-xs bezent-text-secondary">
                                {row.department} · {row.recruiterName}
                              </span>
                            </Stack>
                            <Inline align="center" gap="sm">
                              <span className="bezent-text-xs bezent-font-medium">
                                {row.applicants}
                                {'\u00A0'}apps
                              </span>
                              <span className="bezent-text-xs bezent-text-secondary">
                                {row.daysOpen ?? 0}d
                              </span>
                              <Badge
                                variant={row.healthStatus === 'at_risk' ? 'warning' : 'success'}
                                size="sm"
                                showDot
                              >
                                {row.healthStatus === 'at_risk' ? 'At Risk' : 'On Track'}
                              </Badge>
                            </Inline>
                          </Inline>
                        </div>
                      </div>
                    ))
                  )}
                </Stack>
              </CardBody>
            </Card>

            {/* Right: Recent Hiring Activity (Live) */}
            <Card variant="flat" padding="lg" className="bezent-att-trends-card">
              <CardHeader className="bezent-att-trends-header">
                <div className="bezent-att-trends-header-left">
                  <div className="bezent-att-trends-title-group">
                    <div className="bezent-att-trends-icon">
                      <BezentIcon name="approvals" size={16} />
                    </div>
                    <CardTitle className="bezent-att-trends-title">
                      Recent Hiring Activity
                    </CardTitle>
                  </div>
                </div>
                <Badge variant="success" size="sm" showDot>
                  Live
                </Badge>
              </CardHeader>
              <CardBody>
                <Stack gap="xs">
                  {(overview?.recentActivities ?? []).length === 0 ? (
                    <span className="bezent-text-xs bezent-text-secondary">
                      No recent hiring events recorded yet.
                    </span>
                  ) : (
                    (overview?.recentActivities ?? []).slice(0, 5).map((act, idx) => (
                      <div key={act.id}>
                        {idx > 0 && <Divider />}
                        <div className="py-2">
                          <Inline justify="between" align="center" gap="sm">
                            <Stack gap="none">
                              <span className="bezent-font-medium bezent-text-sm">
                                {act.summary}
                              </span>
                              <span className="bezent-text-xs bezent-text-secondary">
                                {act.candidateName} · {act.actorName} ·{' '}
                                {String(act.createdAt).slice(0, 10)}
                              </span>
                            </Stack>
                            <Badge variant="neutral" size="sm">
                              {act.type.replace(/_/g, ' ')}
                            </Badge>
                          </Inline>
                        </div>
                      </div>
                    ))
                  )}
                </Stack>
              </CardBody>
            </Card>
          </Grid>
        </Stack>
      </div>
    </Page>
  );
}

export default HiringOverviewPage;
