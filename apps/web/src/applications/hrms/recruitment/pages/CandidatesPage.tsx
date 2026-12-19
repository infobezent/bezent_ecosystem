import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Grid,
  Inline,
  Input,
  Page,
  PageHeader,
  SearchInput,
  Select,
  Stack,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import type { Candidate, CandidateStage, AddCandidateInput } from '../types/candidate';
import type { JobOpening } from '../types/jobOpening';
import { CandidateMetrics } from '../components/CandidateMetrics';
import { CandidatesTable } from '../components/CandidatesTable';
import { CandidateProfileDrawer } from '../components/CandidateProfileDrawer';
import { AddCandidateModal } from '../components/AddCandidateModal';
import { BulkResumeUploadModal } from '../components/BulkResumeUploadModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';
import {
  fetchCandidates,
  fetchApplications,
  fetchJobRequisitions,
  peekCandidates,
  peekApplications,
  peekJobRequisitions,
  createCandidate,
  createApplication,
  changeApplicationStage,
  adaptCandidateToFrontend,
  adaptRequisitionToJobOpening,
  adaptFrontendToCreateCandidateDto,
  type BackendApplication,
  type BackendCandidate,
  type BackendJobRequisition,
} from '../api';

function buildCandidatesState(
  candItems: BackendCandidate[],
  appItems: BackendApplication[],
  reqItems: BackendJobRequisition[],
): { candidates: Candidate[]; jobs: JobOpening[] } {
  const appMap: Record<string, BackendApplication> = {};
  for (const app of appItems) {
    if (!appMap[app.candidateId]) {
      appMap[app.candidateId] = app;
    }
  }
  return {
    candidates: candItems.map((c) => adaptCandidateToFrontend(c, appMap[c.id])),
    jobs: reqItems.map((r) => adaptRequisitionToJobOpening(r)),
  };
}

export interface CandidatesPageProps {
  initialCandidates?: Candidate[];
  initialJobs?: JobOpening[];
}

export function CandidatesPage({ initialCandidates, initialJobs }: CandidatesPageProps = {}) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  // Selected job from URL if arrived from Job Openings
  const urlJobId = searchParams.get('jobId') || 'all';

  const cachedCands = useMemo(
    () => (initialCandidates ? null : peekCandidates({ limit: 1000 })),
    [initialCandidates],
  );
  const cachedApps = useMemo(
    () => (initialCandidates ? null : peekApplications({ limit: 1000 })),
    [initialCandidates],
  );
  const cachedReqs = useMemo(
    () => (initialCandidates ? null : peekJobRequisitions({ limit: 100 })),
    [initialCandidates],
  );
  const cachedState = useMemo(
    () =>
      cachedCands
        ? buildCandidatesState(cachedCands.items, cachedApps?.items ?? [], cachedReqs?.items ?? [])
        : null,
    [cachedCands, cachedApps, cachedReqs],
  );

  // State
  const [candidates, setCandidates] = useState<Candidate[]>(
    initialCandidates ?? cachedState?.candidates ?? [],
  );
  const [jobs, setJobs] = useState<JobOpening[]>(initialJobs ?? cachedState?.jobs ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(!initialCandidates && !cachedCands);
  const [error, setError] = useState<string | null>(null);

  const [stageFilter, setStageFilter] = useState<
    'all' | 'screening' | 'interview' | 'assessment' | 'offer' | 'hired' | 'rejected'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [jobFilter, setJobFilter] = useState<string>(urlJobId);
  const [experienceFilter, setExperienceFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [atsScoreFilter, setAtsScoreFilter] = useState<string>('all');
  const [atsHealthFilter, setAtsHealthFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string>('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);

  const loadCandidatesData = useCallback(async () => {
    const hasCached = Boolean(peekCandidates({ limit: 1000 }));
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [candsRes, appsRes, reqsRes] = await Promise.all([
        fetchCandidates({ limit: 1000 }),
        fetchApplications({ limit: 1000 }).catch(() => ({ items: [] })),
        fetchJobRequisitions({ limit: 100 }).catch(() => ({ items: [] })),
      ]);

      const next = buildCandidatesState(
        candsRes?.items ?? [],
        appsRes?.items ?? [],
        reqsRes?.items ?? [],
      );
      setCandidates(next.candidates);
      setJobs(next.jobs);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load candidates';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialCandidates) {
      void loadCandidatesData();
    }
  }, [initialCandidates, loadCandidatesData]);

  // Status Tabs definitions matching recruitment stages
  const statusTabs: Array<{ id: typeof stageFilter; label: string }> = [
    { id: 'all', label: 'All Candidates' },
    { id: 'screening', label: 'Screening' },
    { id: 'interview', label: 'Interview' },
    { id: 'assessment', label: 'Assessment' },
    { id: 'offer', label: 'Offers' },
    { id: 'hired', label: 'Hired' },
    { id: 'rejected', label: 'Rejected' },
  ];

  // Filtered Candidates
  const filteredCandidates = useMemo(() => {
    return candidates.filter((cand) => {
      // Stage Filter
      if (stageFilter === 'screening') {
        if (cand.currentStage !== 'screening' && cand.currentStage !== 'applied') return false;
      } else if (stageFilter === 'interview') {
        if (cand.currentStage !== 'interview' && cand.currentStage !== 'shortlisted') return false;
      } else if (stageFilter === 'assessment') {
        if (cand.currentStage !== 'assessment') return false;
      } else if (stageFilter === 'offer') {
        if (cand.currentStage !== 'offer') return false;
      } else if (stageFilter === 'hired') {
        if (cand.currentStage !== 'hired' && cand.currentStage !== 'selected') return false;
      } else if (stageFilter === 'rejected') {
        if (cand.currentStage !== 'rejected' && cand.currentStage !== 'withdrawn') return false;
      }

      // Job Filter
      if (jobFilter !== 'all' && cand.appliedJobId !== jobFilter) {
        return false;
      }

      // Experience Filter
      if (experienceFilter === 'junior' && cand.totalExperienceYears > 3) {
        return false;
      } else if (
        experienceFilter === 'mid' &&
        (cand.totalExperienceYears <= 3 || cand.totalExperienceYears > 7)
      ) {
        return false;
      } else if (experienceFilter === 'senior' && cand.totalExperienceYears <= 7) {
        return false;
      }

      // Source / Portal Filter
      if (sourceFilter !== 'all' && cand.source !== sourceFilter) {
        return false;
      }

      // ATS Advisory Score Filter
      if (atsScoreFilter !== 'all') {
        const score = cand.jdMatchScore;
        if (atsScoreFilter === 'unscored' && typeof score === 'number') return false;
        if (atsScoreFilter === 'high' && (typeof score !== 'number' || score < 75)) return false;
        if (atsScoreFilter === 'medium' && (typeof score !== 'number' || score < 50 || score >= 75))
          return false;
        if (atsScoreFilter === 'low' && (typeof score !== 'number' || score >= 50)) return false;
      }

      // ATS Parse / Scan / Needs Review Health Filter
      if (atsHealthFilter === 'needs_review' && !cand.needsReview) {
        return false;
      } else if (
        atsHealthFilter === 'parse_failed' &&
        cand.parseStatus !== 'failed' &&
        cand.parseStatus !== 'failed_no_text'
      ) {
        return false;
      } else if (
        atsHealthFilter === 'scan_issue' &&
        cand.scanStatus !== 'pending' &&
        cand.scanStatus !== 'scan_failed' &&
        cand.scanStatus !== 'infected'
      ) {
        return false;
      }

      // Skill Filter
      if (skillFilter.trim()) {
        const wanted = skillFilter
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        const candSkills = cand.skills.map((s) => s.toLowerCase());
        if (wanted.length > 0 && !wanted.every((w) => candSkills.some((cs) => cs.includes(w)))) {
          return false;
        }
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = cand.fullName.toLowerCase().includes(q);
        const matchesNumber = cand.candidateNumber.toLowerCase().includes(q);
        const matchesEmail = cand.email.toLowerCase().includes(q);
        const matchesCompany = cand.currentCompany?.toLowerCase().includes(q);
        const matchesJob = cand.appliedJobTitle.toLowerCase().includes(q);
        const matchesSkills = cand.skills.some((s) => s.toLowerCase().includes(q));

        if (
          !matchesName &&
          !matchesNumber &&
          !matchesEmail &&
          !matchesCompany &&
          !matchesJob &&
          !matchesSkills
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    candidates,
    stageFilter,
    jobFilter,
    experienceFilter,
    sourceFilter,
    atsScoreFilter,
    atsHealthFilter,
    skillFilter,
    searchQuery,
  ]);

  // Actions
  const handleSelectCandidate = (candidate: Candidate) => {
    setSelectedCandidate(candidate);
    setIsProfileOpen(true);
  };

  const handleStageChange = async (
    candidateId: string,
    newStage: CandidateStage,
    reason?: string,
  ) => {
    const candidate = candidates.find((c) => c.id === candidateId);
    const appId = candidate?.applicationHistory?.[0]?.id;
    if (!appId) {
      // The stage lives on an application; without one nothing can be saved.
      toast.danger('This candidate has no job application to move. Add them to a job first.');
      return;
    }

    try {
      await changeApplicationStage(appId, newStage, undefined, reason);
      setCandidates((prev) =>
        prev.map((c) => (c.id === candidateId ? { ...c, currentStage: newStage } : c)),
      );
      if (candidate) {
        toast.success(
          `Candidate "${candidate.fullName}" transitioned to stage: ${newStage.toUpperCase()}.`,
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update candidate stage';
      toast.danger(msg);
    }
  };

  const handleAddCandidate = async (newCand: Candidate) => {
    try {
      const dto = adaptFrontendToCreateCandidateDto({
        fullName: newCand.fullName,
        email: newCand.email,
        phone: newCand.phone,
        location: newCand.location,
        appliedJobId: newCand.appliedJobId,
        totalExperienceYears: newCand.totalExperienceYears,
        currentCompany: newCand.currentCompany,
        currentDesignation: newCand.currentDesignation,
        source: newCand.source,
        referredBy: newCand.referredBy,
        noticePeriodDays: newCand.noticePeriodDays,
        currentCtcLpa: newCand.currentCtcLpa,
        expectedCtcLpa: newCand.expectedCtcLpa,
        skillsRaw: newCand.skills.join(', '),
        tagsRaw: newCand.tags.join(', '),
        summary: newCand.summary,
        resumeFileName: newCand.resumeFileName,
      } as AddCandidateInput);

      const created = await createCandidate(dto);
      let app = null;
      if (newCand.appliedJobId) {
        app = await createApplication({
          candidateId: created.id,
          requisitionId: newCand.appliedJobId,
        }).catch(() => null);
      }

      const adapted = adaptCandidateToFrontend(created, app);
      setCandidates((prev) => [adapted, ...prev]);
      toast.success(
        `Successfully added candidate "${adapted.fullName}" (${adapted.candidateNumber}).`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add candidate';
      toast.danger(msg);
    }
  };

  const handleHandoffToOnboarding = (cand: Candidate) => {
    navigate(`/hrms/recruitment/onboarding-handoff?candidateId=${cand.id}`);
  };

  return (
    <Page>
      <PageHeader
        title="Candidate Directory"
        actions={<RecruitmentSectionTabs group="candidates" />}
      />

      <Stack gap="md">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center">
              <span>{error}</span>
              <Button size="sm" variant="outline" onClick={loadCandidatesData}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Exact Unified Metrics Card from Screenshot */}
        <CandidateMetrics candidates={candidates} />

        {/* 2. Exact Filter Bar & Toolbar from Screenshot */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              {/* Compact Search Bar */}
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search candidates"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search candidates..."
              />

              {/* Filter Button right next to Search */}
              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="candidates-filter-panel"
                aria-label="Toggle candidate filters"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              {/* View Mode Toggle: List vs Grid */}
              <div
                className="bezent-view-toggle"
                role="group"
                aria-label="Candidate view layout switcher"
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

              {/* Horizontal Status Filter Tabs */}
              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter candidates by recruitment stage"
              >
                {statusTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={stageFilter === tab.id}
                    className={`bezent-filter-tab ${stageFilter === tab.id ? 'is-active' : ''}`}
                    onClick={() => setStageFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </Inline>
          }
          right={
            <Inline gap="sm" align="center">
              <Button variant="outline" size="md" onClick={() => setIsBulkOpen(true)}>
                <Inline align="center" gap="xs">
                  <BezentIcon name="documents" size="action" />
                  <span>Bulk Upload</span>
                </Inline>
              </Button>
              <Button variant="dark" size="md" onClick={() => setIsAddOpen(true)}>
                <Inline align="center" gap="xs">
                  <BezentIcon name="add" size="action" />
                  <span>Add Candidate</span>
                </Inline>
              </Button>
            </Inline>
          }
        />

        {/* Collapsible Filter Row when "Filter" button is clicked */}
        {showFilters && (
          <Card
            id="candidates-filter-panel"
            role="region"
            aria-label="Candidate filters"
            padding="md"
          >
            <Grid columns={4} gap="md">
              <Select
                value={experienceFilter}
                onChange={(e) => setExperienceFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Experience Levels' },
                  { value: 'junior', label: '0 - 3 Years (Junior)' },
                  { value: 'mid', label: '4 - 7 Years (Mid-Level)' },
                  { value: 'senior', label: '8+ Years (Senior / Lead)' },
                ]}
              />

              <Select
                value={jobFilter}
                onChange={(e) => setJobFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Job Roles' },
                  ...jobs.map((j) => ({
                    value: j.id,
                    label: `${j.title} (${j.jobCode})`,
                  })),
                ]}
              />

              <Select
                aria-label="Filter by source portal"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Portals & Sources' },
                  { value: 'linkedin', label: 'LinkedIn' },
                  { value: 'naukri', label: 'Naukri.com' },
                  { value: 'career_page', label: 'Career Portal' },
                  { value: 'agency', label: 'Staffing Agency' },
                  { value: 'referral', label: 'Employee Referral' },
                  { value: 'campus', label: 'Campus Drive' },
                  { value: 'direct', label: 'Direct Sourced' },
                ]}
              />

              <Select
                aria-label="Filter by ATS match score"
                value={atsScoreFilter}
                onChange={(e) => setAtsScoreFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All ATS Scores (Advisory)' },
                  { value: 'high', label: '75%+ (Strong Match)' },
                  { value: 'medium', label: '50%–74% (Moderate)' },
                  { value: 'low', label: '<50% (Low Match)' },
                  { value: 'unscored', label: 'Unscored' },
                ]}
              />

              <Select
                aria-label="Filter by ATS health status"
                value={atsHealthFilter}
                onChange={(e) => setAtsHealthFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All ATS Health' },
                  { value: 'needs_review', label: 'Needs Review' },
                  { value: 'parse_failed', label: 'Parse Failed / No Text' },
                  { value: 'scan_issue', label: 'Scan Pending / Failed / Infected' },
                ]}
              />

              <Input
                aria-label="Filter by skills"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                placeholder="Skills (e.g. React, MySQL)"
              />
            </Grid>
          </Card>
        )}

        {/* 3. Table / Grid Area (Zero-CLS TableSkeleton when loading) */}
        <CandidatesTable
          candidates={filteredCandidates}
          onSelectCandidate={handleSelectCandidate}
          onStageChange={handleStageChange}
          viewMode={viewMode}
          loading={isLoading}
        />
      </Stack>

      {/* Candidate Profile Drawer */}
      <CandidateProfileDrawer
        candidate={selectedCandidate}
        isOpen={isProfileOpen}
        onClose={() => {
          setIsProfileOpen(false);
          setSelectedCandidate(null);
        }}
        onStageChange={handleStageChange}
        onHandoffToOnboarding={handleHandoffToOnboarding}
      />

      {/* Add Candidate Modal */}
      <AddCandidateModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onAddCandidate={handleAddCandidate}
        jobs={jobs}
        existingCount={candidates.length}
      />

      {/* Bulk Resume Upload Modal */}
      <BulkResumeUploadModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        jobs={jobs}
        onBatchComplete={() => void loadCandidatesData()}
      />
    </Page>
  );
}

export default CandidatesPage;
