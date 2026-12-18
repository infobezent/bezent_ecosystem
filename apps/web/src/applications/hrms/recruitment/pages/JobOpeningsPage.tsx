import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Grid,
  Inline,
  LoadingState,
  Page,
  PageHeader,
  SearchInput,
  Select,
  Stack,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import type {
  JobLifecycleAction,
  JobOpening,
  JobStatus,
  JobStatusFilter,
  WorkplaceType,
} from '../types/jobOpening';
import { JobOpeningsMetrics } from '../components/JobOpeningsMetrics';
import { JobOpeningsTable } from '../components/JobOpeningsTable';
import { JobDetailsModal } from '../components/JobDetailsModal';
import { CreateJobModal } from '../components/CreateJobModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';
import {
  fetchJobRequisitions,
  fetchApplications,
  peekJobRequisitions,
  peekApplications,
  createJobRequisition,
  updateJobRequisition,
  closeJobRequisition,
  decideJobRequisitionApproval,
  fetchJobPostings,
  createJobPosting,
  publishJobPosting,
  closeJobPosting,
  adaptBackendStatusToJobStatus,
  adaptRequisitionToJobOpening,
  adaptFrontendToCreateJobDto,
  type BackendApplication,
  type BackendJobRequisition,
} from '../api';
import type { CreateJobInput } from '../types/jobOpening';

function buildJobOpeningsList(
  reqItems: BackendJobRequisition[],
  appItems: BackendApplication[],
): JobOpening[] {
  const appCounts: Record<string, { total: number; pipeline: Record<string, number> }> = {};
  for (const app of appItems) {
    const reqId = app.requisitionId;
    const entry = appCounts[reqId] ?? { total: 0, pipeline: {} };
    entry.total += 1;
    const stage = app.stage || 'applied';
    entry.pipeline[stage] = (entry.pipeline[stage] || 0) + 1;
    appCounts[reqId] = entry;
  }

  return reqItems.map((req) =>
    adaptRequisitionToJobOpening(req, {
      totalApplicants: appCounts[req.id]?.total ?? 0,
      pipeline: appCounts[req.id]?.pipeline,
    }),
  );
}

export interface JobOpeningsPageProps {
  initialJobs?: JobOpening[];
}

export function JobOpeningsPage({ initialJobs }: JobOpeningsPageProps = {}) {
  const navigate = useNavigate();
  const toast = useToast();

  const cachedReqs = useMemo(
    () => (initialJobs ? null : peekJobRequisitions({ limit: 100 })),
    [initialJobs],
  );
  const cachedApps = useMemo(
    () => (initialJobs ? null : peekApplications({ limit: 1000, includeDetails: false })),
    [initialJobs],
  );

  // State
  const [jobs, setJobs] = useState<JobOpening[]>(
    () =>
      initialJobs ??
      (cachedReqs ? buildJobOpeningsList(cachedReqs.items, cachedApps?.items ?? []) : []),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialJobs && !cachedReqs);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [workplaceFilter, setWorkplaceFilter] = useState<'all' | WorkplaceType>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedJob, setSelectedJob] = useState<JobOpening | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [careersLive, setCareersLive] = useState<boolean | null>(null);
  const [isActionPending, setIsActionPending] = useState(false);

  const loadJobOpenings = useCallback(async () => {
    const hasCached = Boolean(peekJobRequisitions({ limit: 100 }));
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [reqsResponse, appsResponse] = await Promise.all([
        fetchJobRequisitions({ limit: 100 }),
        fetchApplications({ limit: 1000, includeDetails: false }).catch(() => ({ items: [] })),
      ]);

      setJobs(buildJobOpeningsList(reqsResponse?.items ?? [], appsResponse?.items ?? []));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load job openings';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialJobs) {
      void loadJobOpenings();
    }
  }, [initialJobs, loadJobOpenings]);

  // Status Tab Counts
  const counts = useMemo(() => {
    return {
      all: jobs.length,
      open: jobs.filter((j) => j.status === 'open').length,
      draft: jobs.filter((j) => j.status === 'draft').length,
      pending_approval: jobs.filter((j) => j.status === 'pending_approval').length,
      on_hold: jobs.filter((j) => j.status === 'on_hold').length,
      closed: jobs.filter((j) => j.status === 'closed').length,
    };
  }, [jobs]);

  const tabItems = useMemo(
    () => [
      { id: 'all', label: 'All Jobs', count: counts.all },
      { id: 'open', label: 'Open', count: counts.open },
      { id: 'draft', label: 'Draft', count: counts.draft },
      { id: 'pending_approval', label: 'Pending Approval', count: counts.pending_approval },
      { id: 'on_hold', label: 'On Hold', count: counts.on_hold },
      { id: 'closed', label: 'Closed', count: counts.closed },
    ],
    [counts],
  );

  // Departments List
  const departments = useMemo(() => {
    const set = new Set(jobs.map((j) => j.department));
    return ['all', ...Array.from(set)];
  }, [jobs]);

  // Filtered Jobs
  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      // Status
      if (statusFilter !== 'all' && job.status !== statusFilter) {
        return false;
      }
      // Department
      if (departmentFilter !== 'all' && job.department !== departmentFilter) {
        return false;
      }
      // Workplace
      if (workplaceFilter !== 'all' && job.workplaceType !== workplaceFilter) {
        return false;
      }
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = job.title.toLowerCase().includes(q);
        const matchesCode = job.jobCode.toLowerCase().includes(q);
        const matchesDept = job.department.toLowerCase().includes(q);
        const matchesSkill = job.skills.some((s) => s.toLowerCase().includes(q));
        if (!matchesTitle && !matchesCode && !matchesDept && !matchesSkill) {
          return false;
        }
      }
      return true;
    });
  }, [jobs, statusFilter, departmentFilter, workplaceFilter, searchQuery]);

  // Actions
  const loadCareersState = useCallback(async (jobId: string) => {
    setCareersLive(null);
    try {
      const live = await fetchJobPostings({ requisitionId: jobId, status: 'published', limit: 1 });
      setCareersLive(live.items.length > 0);
    } catch {
      setCareersLive(null);
    }
  }, []);

  const handleSelectJob = (job: JobOpening) => {
    setSelectedJob(job);
    setIsDetailsOpen(true);
    if (job.status === 'open') void loadCareersState(job.id);
  };

  /** Puts the job's careers posting live: publishes a draft one or creates one first. */
  const publishToCareers = async (job: JobOpening) => {
    const existing = await fetchJobPostings({ requisitionId: job.id, limit: 20 });
    const reusable = existing.items.find((p) => p.status === 'draft' || p.status === 'paused');
    const posting =
      reusable ??
      (await createJobPosting({
        requisitionId: job.id,
        title: job.title,
        description: job.description || job.title,
        location: job.location,
        workplaceType: job.workplaceType,
        employmentType: job.employmentType,
      }));
    await publishJobPosting(posting.id);
  };

  const unpublishFromCareers = async (job: JobOpening) => {
    const live = await fetchJobPostings({ requisitionId: job.id, status: 'published', limit: 20 });
    for (const posting of live.items) {
      await closeJobPosting(posting.id);
    }
  };

  const handleLifecycleAction = async (job: JobOpening, action: JobLifecycleAction) => {
    setIsActionPending(true);
    try {
      let nextStatus: JobStatus | null = null;
      let message = '';
      switch (action) {
        case 'submit':
          nextStatus = adaptBackendStatusToJobStatus(
            (await updateJobRequisition(job.id, { status: 'pending_approval' })).status,
          );
          message = `"${job.title}" was submitted for approval.`;
          break;
        case 'open':
        case 'reopen':
          nextStatus = adaptBackendStatusToJobStatus(
            (await updateJobRequisition(job.id, { status: 'open' })).status,
          );
          message = `"${job.title}" is open.`;
          break;
        case 'hold':
          nextStatus = adaptBackendStatusToJobStatus(
            (await updateJobRequisition(job.id, { status: 'on_hold' })).status,
          );
          message = `"${job.title}" is on hold.`;
          break;
        case 'approve':
        case 'return':
          nextStatus = adaptBackendStatusToJobStatus(
            (
              await decideJobRequisitionApproval(
                job.id,
                action === 'approve' ? 'approved' : 'rejected',
              )
            ).status,
          );
          message =
            action === 'approve'
              ? `"${job.title}" was approved and is open.`
              : `"${job.title}" was returned to draft.`;
          break;
        case 'close':
          await unpublishFromCareers(job);
          nextStatus = adaptBackendStatusToJobStatus(
            (await closeJobRequisition(job.id, 'Closed from job openings')).status,
          );
          message = `"${job.title}" was closed.`;
          break;
        case 'publish':
          await publishToCareers(job);
          setCareersLive(true);
          message = `"${job.title}" is live on the careers page.`;
          break;
        case 'unpublish':
          await unpublishFromCareers(job);
          setCareersLive(false);
          message = `"${job.title}" was removed from the careers page.`;
          break;
      }
      if (nextStatus) {
        const status = nextStatus;
        setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status } : j)));
        setSelectedJob((prev) => (prev && prev.id === job.id ? { ...prev, status } : prev));
        if (status === 'open') void loadCareersState(job.id);
      }
      toast.success(message);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'The job could not be updated');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleStatusChange = async (jobId: string, newStatus: JobStatus) => {
    try {
      if (newStatus === 'closed') {
        await closeJobRequisition(jobId, 'Closed from recruitment overview');
      } else {
        await updateJobRequisition(jobId, { status: newStatus });
      }
      setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: newStatus } : j)));
      const updated = jobs.find((j) => j.id === jobId);
      if (updated) {
        toast.success(
          `Job "${updated.title}" status changed to ${newStatus.replace('_', ' ').toUpperCase()}.`,
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update job status';
      toast.danger(msg);
    }
  };

  const handleCreateJob = async (newJob: JobOpening) => {
    try {
      const dto = adaptFrontendToCreateJobDto({
        title: newJob.title,
        jobCode: newJob.jobCode,
        department: newJob.department,
        location: newJob.location,
        workplaceType: newJob.workplaceType,
        employmentType: newJob.employmentType,
        experienceLevel: newJob.experienceLevel,
        status: newJob.status,
        positionsCount: newJob.positionsCount,
        targetCloseDate: newJob.targetCloseDate,
        salaryMin: newJob.salaryMin,
        salaryMax: newJob.salaryMax,
        currency: newJob.currency,
        hiringManagerName: newJob.hiringManager.name,
        hiringManagerRole: newJob.hiringManager.role,
        recruiterName: newJob.recruiter.name,
        skillsRaw: newJob.skills.join(', '),
        description: newJob.description,
        responsibilitiesRaw: newJob.responsibilities.join('\n'),
        requirementsRaw: newJob.requirements.join('\n'),
      } as CreateJobInput);

      const created = await createJobRequisition(dto);
      const adapted = adaptRequisitionToJobOpening(created);
      setJobs((prev) => [adapted, ...prev]);
      toast.success(`Successfully created job opening "${adapted.title}" (${adapted.jobCode}).`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create job opening';
      toast.danger(msg);
    }
  };

  return (
    <Page>
      <PageHeader title="Job Openings" actions={<RecruitmentSectionTabs group="openings" />} />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center">
              <span>{error}</span>
              <Button size="sm" variant="outline" onClick={loadJobOpenings}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Metrics Banner */}
        <JobOpeningsMetrics jobs={jobs} />

        {/* 2. Unified Toolbar: Search, View Mode, Status Tabs & Actions */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              {/* Search Bar */}
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search job openings"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search by title, code..."
              />

              {/* Filter Button right next to Search */}
              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="jobs-filter-panel"
                aria-label="Toggle job filter options"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              {/* View Mode Toggle: List vs Grid */}
              <div
                className="bezent-view-toggle"
                role="group"
                aria-label="Job openings view layout switcher"
              >
                <button
                  type="button"
                  className={`bezent-view-toggle__btn ${viewMode === 'list' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('list')}
                  title="List View"
                  aria-label="List View"
                  aria-pressed={viewMode === 'list'}
                >
                  <BezentIcon name="viewList" size={18} />
                </button>
                <button
                  type="button"
                  className={`bezent-view-toggle__btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('grid')}
                  title="Grid View"
                  aria-label="Grid View"
                  aria-pressed={viewMode === 'grid'}
                >
                  <BezentIcon name="viewGrid" size={18} />
                </button>
              </div>

              {/* Segmented Status Tabs */}
              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter job openings by status"
              >
                {tabItems.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === tab.id}
                    className={`bezent-filter-tab ${statusFilter === tab.id ? 'is-active' : ''}`}
                    onClick={() => setStatusFilter(tab.id as JobStatusFilter)}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className="bezent-filter-tab-count">{tab.count}</span>
                    )}
                  </button>
                ))}
              </div>
            </Inline>
          }
          right={
            <Button variant="dark" size="md" onClick={() => setIsCreateOpen(true)}>
              <Inline align="center" gap="xs">
                <BezentIcon name="add" size="action" />
                <span>Create Job</span>
              </Inline>
            </Button>
          }
        />

        {/* Collapsible Filter Row when "Filter" button is clicked */}
        {showFilters && (
          <Card id="jobs-filter-panel" role="region" aria-label="Job filters" padding="md">
            <Grid columns={2} gap="md">
              <Select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                options={departments.map((d) => ({
                  value: d,
                  label: d === 'all' ? 'All Departments' : d,
                }))}
              />

              <Select
                value={workplaceFilter}
                onChange={(e) => setWorkplaceFilter(e.target.value as typeof workplaceFilter)}
                options={[
                  { value: 'all', label: 'All Workplace Types' },
                  { value: 'remote', label: 'Remote' },
                  { value: 'hybrid', label: 'Hybrid' },
                  { value: 'on_site', label: 'On-site' },
                ]}
              />
            </Grid>
          </Card>
        )}

        {/* 3. Table / Grid Area */}
        {isLoading ? (
          <LoadingState label="Loading job openings…" />
        ) : (
          <JobOpeningsTable
            jobs={filteredJobs}
            onSelectJob={handleSelectJob}
            onStatusChange={handleStatusChange}
            viewMode={viewMode}
          />
        )}
      </Stack>

      {/* Details Modal */}
      <JobDetailsModal
        job={selectedJob}
        isOpen={isDetailsOpen}
        onClose={() => {
          setIsDetailsOpen(false);
          setSelectedJob(null);
        }}
        onNavigateToCandidates={(jobId) => {
          navigate(`/hrms/recruitment/candidates?jobId=${jobId}`);
        }}
        onLifecycleAction={(job, action) => void handleLifecycleAction(job, action)}
        careersLive={careersLive}
        isActionPending={isActionPending}
      />

      {/* Create Modal */}
      <CreateJobModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreateJob={handleCreateJob}
        existingCount={jobs.length}
      />
    </Page>
  );
}

export default JobOpeningsPage;
