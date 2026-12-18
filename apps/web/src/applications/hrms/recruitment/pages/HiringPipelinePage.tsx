import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Inline,
  LoadingState,
  Page,
  PageHeader,
  SearchInput,
  Select,
  Stack,
  Toolbar,
} from '../../../../design-system/components';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import type { Candidate, CandidateStage, AddCandidateInput } from '../types/candidate';
import type { JobOpening } from '../types/jobOpening';
import { CandidatesTable } from '../components/CandidatesTable';
import { CandidateProfileDrawer } from '../components/CandidateProfileDrawer';
import { AddCandidateModal } from '../components/AddCandidateModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';
import {
  fetchApplications,
  fetchCandidates,
  fetchJobRequisitions,
  peekApplications,
  peekCandidates,
  peekJobRequisitions,
  changeApplicationStage,
  createCandidate,
  createApplication,
  adaptCandidateToFrontend,
  adaptRequisitionToJobOpening,
  adaptFrontendToCreateCandidateDto,
  type BackendApplication,
  type BackendCandidate,
  type BackendJobRequisition,
} from '../api';

function buildPipelineState(
  appItems: BackendApplication[],
  candItems: BackendCandidate[],
  reqItems: BackendJobRequisition[],
): { candidates: Candidate[]; jobs: JobOpening[] } {
  const candMap: Record<string, BackendCandidate> = {};
  for (const c of candItems) {
    candMap[c.id] = c;
  }

  const adaptedCands: Candidate[] = appItems.map((app) => {
    const c = app.candidate || candMap[app.candidateId];
    if (c) {
      return adaptCandidateToFrontend(c, app);
    }
    return {
      id: app.candidateId,
      candidateNumber: app.applicationNumber,
      fullName: 'Applicant',
      email: 'applicant@bezent.internal',
      phone: '',
      location: 'HQ - Chennai',
      source: 'direct',
      tags: [],
      skills: [],
      appliedJobId: app.requisitionId,
      appliedJobTitle: app.requisition?.jobTitle || 'Role',
      appliedJobCode: app.requisition?.requisitionCode || '',
      currentStage: (app.stage as CandidateStage) || 'applied',
      rating: app.rating || 4,
      appliedDate: (app.appliedAt ? app.appliedAt.split('T')[0] : '2026-10-01') || '2026-10-01',
      resumeFileName: 'Resume.pdf',
      summary: '',
      noticePeriodDays: 30,
      totalExperienceYears: 0,
      relevantExperienceYears: 0,
      experienceHistory: [],
      educationHistory: [],
      applicationHistory: [
        {
          id: app.id,
          jobTitle: app.requisition?.jobTitle || 'Role',
          jobCode: app.requisition?.requisitionCode || '',
          department: app.requisition?.departmentName || 'Engineering',
          appliedDate: (app.appliedAt ? app.appliedAt.split('T')[0] : '2026-10-01') || '2026-10-01',
          stage: (app.stage as CandidateStage) || 'applied',
          rating: app.rating || 4,
        },
      ],
    };
  });

  return {
    candidates: adaptedCands,
    jobs: reqItems.map((r) => adaptRequisitionToJobOpening(r)),
  };
}

export interface HiringPipelinePageProps {
  initialCandidates?: Candidate[];
  initialJobs?: JobOpening[];
}

export function HiringPipelinePage({
  initialCandidates,
  initialJobs,
}: HiringPipelinePageProps = {}) {
  const navigate = useNavigate();
  const toast = useToast();

  const cachedApps = useMemo(
    () => (initialCandidates ? null : peekApplications({ limit: 1000 })),
    [initialCandidates],
  );
  const cachedCands = useMemo(
    () => (initialCandidates ? null : peekCandidates({ limit: 1000 })),
    [initialCandidates],
  );
  const cachedReqs = useMemo(
    () => (initialCandidates ? null : peekJobRequisitions({ limit: 100 })),
    [initialCandidates],
  );
  const cachedState = useMemo(
    () =>
      cachedApps
        ? buildPipelineState(cachedApps.items, cachedCands?.items ?? [], cachedReqs?.items ?? [])
        : null,
    [cachedApps, cachedCands, cachedReqs],
  );

  // State
  const [candidates, setCandidates] = useState<Candidate[]>(
    initialCandidates ?? cachedState?.candidates ?? [],
  );
  const [jobs, setJobs] = useState<JobOpening[]>(initialJobs ?? cachedState?.jobs ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(!initialCandidates && !cachedApps);
  const [error, setError] = useState<string | null>(null);

  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const loadPipelineData = useCallback(async () => {
    const hasCached = Boolean(peekApplications({ limit: 1000 }));
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [appsRes, candsRes, reqsRes] = await Promise.all([
        fetchApplications({ limit: 1000 }),
        fetchCandidates({ limit: 1000 }).catch(() => ({ items: [] })),
        fetchJobRequisitions({ limit: 100 }).catch(() => ({ items: [] })),
      ]);

      const next = buildPipelineState(
        appsRes?.items ?? [],
        candsRes?.items ?? [],
        reqsRes?.items ?? [],
      );
      setCandidates(next.candidates);
      setJobs(next.jobs);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load pipeline';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialCandidates) {
      void loadPipelineData();
    }
  }, [initialCandidates, loadPipelineData]);

  // Conversion & Summary Metrics
  const metrics = useMemo(() => {
    const total = candidates.length;
    const active = candidates.filter(
      (c) => c.currentStage !== 'rejected' && c.currentStage !== 'withdrawn',
    ).length;
    const interviewing = candidates.filter(
      (c) => c.currentStage === 'interview' || c.currentStage === 'assessment',
    ).length;
    const offers = candidates.filter((c) => c.currentStage === 'offer').length;
    const hired = candidates.filter((c) => c.currentStage === 'hired').length;
    const conversionRate = total > 0 ? (((offers + hired) / total) * 100).toFixed(0) : '0';

    return { total, active, interviewing, offers, hired, conversionRate };
  }, [candidates]);

  // Filtered Candidates
  const filteredCandidates = useMemo(() => {
    return candidates.filter((cand) => {
      // Archived / Active Filter
      const isArchived = cand.currentStage === 'rejected' || cand.currentStage === 'withdrawn';
      if (showArchived !== isArchived) {
        return false;
      }

      // Job Filter
      if (selectedJobId !== 'all' && cand.appliedJobId !== selectedJobId) {
        return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = cand.fullName.toLowerCase().includes(q);
        const matchesNumber = cand.candidateNumber.toLowerCase().includes(q);
        const matchesSkill = cand.skills.some((s) => s.toLowerCase().includes(q));
        const matchesCompany = cand.currentCompany?.toLowerCase().includes(q);
        if (!matchesName && !matchesNumber && !matchesSkill && !matchesCompany) {
          return false;
        }
      }

      return true;
    });
  }, [candidates, selectedJobId, searchQuery, showArchived]);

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
        toast.success(`Advanced "${candidate.fullName}" to stage: ${newStage.toUpperCase()}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to advance stage';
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
      toast.success(`Successfully added candidate "${adapted.fullName}" into pipeline.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add candidate';
      toast.danger(msg);
    }
  };

  const handleHandoffToOnboarding = (cand: Candidate) => {
    navigate(
      `/hrms/workforce/onboarding?action=register&candidateName=${encodeURIComponent(cand.fullName)}&candidateEmail=${encodeURIComponent(cand.email)}`,
    );
  };

  return (
    <Page>
      <PageHeader title="Hiring Pipeline" actions={<RecruitmentSectionTabs group="openings" />} />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center">
              <span>{error}</span>
              <Button size="sm" variant="outline" onClick={loadPipelineData}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Summary Metrics Banner */}
        <RequestStatStrip
          ariaLabel="Hiring pipeline key metrics"
          stats={[
            {
              label: 'Active In Pipeline',
              value: metrics.active,
              tone: 'neutral',
              hint: 'Active applicants',
            },
            {
              label: 'In Evaluation',
              value: metrics.interviewing,
              tone: 'info',
              hint: 'Interview / assessment stages',
            },
            {
              label: 'Offers & Hires',
              value: `${metrics.offers} / ${metrics.hired}`,
              tone: 'success',
              hint: 'Offers extended / hired',
            },
            {
              label: 'Conversion Rate',
              value: `${metrics.conversionRate}%`,
              tone: 'warning',
              hint: 'Pipeline-to-offer conversion',
            },
          ]}
        />

        {/* 2. Toolbar */}
        <Toolbar>
          <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
            <Select
              width="auto"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              options={[
                { value: 'all', label: 'All Job Requisitions (All Positions)' },
                ...jobs.map((j) => ({
                  value: j.id,
                  label: `${j.title} (${j.jobCode})`,
                })),
              ]}
            />

            <SearchInput
              className="bezent-toolbar-search--grow"
              placeholder="Search candidates in pipeline..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
            />

            <Button
              size="sm"
              variant={showArchived ? 'primary' : 'ghost'}
              onClick={() => setShowArchived(!showArchived)}
            >
              <Inline align="center" gap="xs">
                <span>Archived / Rejected</span>
                <Badge variant="neutral" size="sm">
                  {
                    candidates.filter(
                      (c) => c.currentStage === 'rejected' || c.currentStage === 'withdrawn',
                    ).length
                  }
                </Badge>
              </Inline>
            </Button>

            <Button variant="secondary" onClick={() => navigate('/hrms/recruitment/candidates')}>
              <Inline align="center" gap="xs">
                <BezentIcon name="candidates" size="action" />
                <span>Directory View</span>
              </Inline>
            </Button>
            <Button variant="primary" onClick={() => setIsAddOpen(true)}>
              <Inline align="center" gap="xs">
                <BezentIcon name="add" size="action" />
                <span>Add Candidate</span>
              </Inline>
            </Button>
          </Inline>
        </Toolbar>

        {/* 3. Candidate List */}
        {isLoading ? (
          <LoadingState label="Loading hiring pipeline…" />
        ) : (
          <CandidatesTable
            candidates={filteredCandidates}
            onSelectCandidate={handleSelectCandidate}
            onStageChange={handleStageChange}
            viewMode="list"
          />
        )}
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
    </Page>
  );
}

export default HiringPipelinePage;
