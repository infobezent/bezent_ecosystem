import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Grid,
  Inline,
  Page,
  PageHeader,
  SearchInput,
  Select,
  Stack,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import {
  fetchAssessments,
  assignAssessment,
  gradeAssessment,
  fetchCandidates,
  fetchJobRequisitions,
  peekAssessments,
  peekCandidates,
  peekJobRequisitions,
  adaptCandidateToFrontend,
  adaptRequisitionToJobOpening,
} from '../api';
import type { Candidate } from '../types/candidate';
import type { JobOpening } from '../types/jobOpening';
import type { AssessmentAssignment, AssessmentDecision, AssessmentType } from '../types/assessment';
import { AssessmentMetrics } from '../components/AssessmentMetrics';
import { AssessmentsTable } from '../components/AssessmentsTable';
import { AssessmentDetailModal } from '../components/AssessmentDetailModal';
import { AssignAssessmentModal } from '../components/AssignAssessmentModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';

export interface AssessmentsPageProps {
  initialAssessments?: AssessmentAssignment[];
  initialCandidates?: Candidate[];
  initialJobs?: JobOpening[];
}

export function AssessmentsPage({
  initialAssessments,
  initialCandidates,
  initialJobs,
}: AssessmentsPageProps = {}) {
  const toast = useToast();
  const cachedAssessments = useMemo(
    () => (initialAssessments ? null : peekAssessments()),
    [initialAssessments],
  );
  const cachedCands = useMemo(
    () => (initialAssessments ? null : peekCandidates({ limit: 100 })),
    [initialAssessments],
  );
  const cachedReqs = useMemo(
    () => (initialAssessments ? null : peekJobRequisitions({ limit: 100 })),
    [initialAssessments],
  );

  const [assessments, setAssessments] = useState<AssessmentAssignment[]>(
    initialAssessments ?? cachedAssessments ?? [],
  );
  const [candidates, setCandidates] = useState<Candidate[]>(
    initialCandidates ??
      (cachedCands?.items.map((c) => adaptCandidateToFrontend(c)) ?? []),
  );
  const [jobs, setJobs] = useState<JobOpening[]>(
    initialJobs ?? (cachedReqs?.items.map((r) => adaptRequisitionToJobOpening(r)) ?? []),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialAssessments && !cachedAssessments);
  const [error, setError] = useState<string | null>(null);
  const [tabFilter, setTabFilter] = useState<
    'all' | 'in_progress' | 'under_review' | 'passed' | 'failed'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [jobFilter, setJobFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | AssessmentType>('all');
  const [selectedAssessment, setSelectedAssessment] = useState<AssessmentAssignment | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isGradingMode, setIsGradingMode] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);

  const loadAssessmentsData = useCallback(async () => {
    const hasCached = Boolean(peekAssessments());
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [asmtData, candsRes, reqsRes] = await Promise.all([
        fetchAssessments(),
        fetchCandidates({ limit: 100 }),
        fetchJobRequisitions({ limit: 100 }),
      ]);
      setAssessments(asmtData);
      setCandidates(candsRes.items.map((c) => adaptCandidateToFrontend(c)));
      setJobs(reqsRes.items.map((r) => adaptRequisitionToJobOpening(r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load assessments');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialAssessments) {
      void loadAssessmentsData();
    }
  }, [initialAssessments, loadAssessmentsData]);

  // Tab Counts
  const counts = useMemo(() => {
    return {
      all: assessments.length,
      in_progress: assessments.filter((a) => a.status === 'assigned' || a.status === 'in_progress')
        .length,
      under_review: assessments.filter(
        (a) => a.status === 'submitted' || a.status === 'under_review',
      ).length,
      passed: assessments.filter((a) => a.status === 'evaluated' && a.decision === 'passed').length,
      failed: assessments.filter(
        (a) =>
          a.status === 'expired' ||
          (a.status === 'evaluated' &&
            (a.decision === 'failed' || a.decision === 'needs_follow_up')),
      ).length,
    };
  }, [assessments]);

  const tabItems = useMemo(
    () => [
      { id: 'all', label: 'All Tests', count: counts.all },
      { id: 'in_progress', label: 'In Progress', count: counts.in_progress },
      { id: 'under_review', label: 'Under Review', count: counts.under_review },
      { id: 'passed', label: 'Passed & Cleared', count: counts.passed },
      { id: 'failed', label: 'Needs Attention', count: counts.failed },
    ],
    [counts],
  );

  // Filtered Assessments
  const filteredAssessments = useMemo(() => {
    return assessments.filter((item) => {
      // Tab filter
      if (tabFilter === 'in_progress') {
        if (item.status !== 'assigned' && item.status !== 'in_progress') return false;
      } else if (tabFilter === 'under_review') {
        if (item.status !== 'submitted' && item.status !== 'under_review') return false;
      } else if (tabFilter === 'passed') {
        if (item.status !== 'evaluated' || item.decision !== 'passed') return false;
      } else if (tabFilter === 'failed') {
        const needsAttention =
          item.status === 'expired' ||
          (item.status === 'evaluated' &&
            (item.decision === 'failed' || item.decision === 'needs_follow_up'));
        if (!needsAttention) return false;
      }

      // Job filter
      if (jobFilter !== 'all' && item.jobId !== jobFilter) {
        return false;
      }

      // Type filter
      if (typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCandidate = item.candidateName.toLowerCase().includes(q);
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchPlatform = item.platform.toLowerCase().includes(q);
        const matchEvaluator = item.evaluatorName?.toLowerCase().includes(q);
        if (!matchCandidate && !matchTitle && !matchPlatform && !matchEvaluator) {
          return false;
        }
      }

      return true;
    });
  }, [assessments, tabFilter, jobFilter, typeFilter, searchQuery]);

  // Actions
  const handleSelectAssessment = (item: AssessmentAssignment) => {
    setSelectedAssessment(item);
    setIsGradingMode(false);
    setIsDetailOpen(true);
  };

  const handleGradeAssessment = (item: AssessmentAssignment) => {
    setSelectedAssessment(item);
    setIsGradingMode(true);
    setIsDetailOpen(true);
  };

  const handleSaveGrade = async (
    assessmentId: string,
    score: number,
    decision: AssessmentDecision,
    feedback: string,
  ) => {
    try {
      const updated = await gradeAssessment(assessmentId, { score, decision, feedback });
      setAssessments((prev) => prev.map((a) => (a.id === assessmentId ? updated : a)));
      toast.success(
        `Successfully graded assessment for ${updated.candidateName}! Score: ${score}/100 (${decision.toUpperCase()})`,
      );
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to grade assessment');
    }
  };

  const handleAssignNew = async (newAssignment: AssessmentAssignment) => {
    try {
      const created = await assignAssessment({
        candidateId: newAssignment.candidateId,
        jobRequisitionId: newAssignment.jobId || undefined,
        title: newAssignment.title,
        type: newAssignment.type,
        platform: newAssignment.platform,
        testLink: newAssignment.testLink,
        dueDate: newAssignment.dueDate,
        evaluatorName: newAssignment.evaluatorName,
        evaluatorRole: newAssignment.evaluatorRole,
        maxScore: newAssignment.maxScore,
      });
      setAssessments((prev) => [created, ...prev]);
      toast.success(
        `Assigned "${created.title}" to ${created.candidateName} (Due: ${created.dueDate}).`,
      );
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to assign assessment');
    }
  };

  return (
    <Page>
      <PageHeader title="Assessments" actions={<RecruitmentSectionTabs group="evaluation" />} />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadAssessmentsData()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Metrics Banner */}
        <AssessmentMetrics assessments={assessments} />

        {/* 2. Unified Toolbar: Search, Filter Toggle, Status Tabs & Primary CTA */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search assessments"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search candidate, test, platform..."
              />

              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="assessments-filter-panel"
                aria-label="Toggle assessment filters"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter assessments by status"
              >
                {tabItems.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={tabFilter === tab.id}
                    className={`bezent-filter-tab ${tabFilter === tab.id ? 'is-active' : ''}`}
                    onClick={() => setTabFilter(tab.id as typeof tabFilter)}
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
            <Button variant="dark" size="md" onClick={() => setIsAssignOpen(true)}>
              <Inline align="center" gap="xs">
                <BezentIcon name="add" size="action" />
                <span>Assign Assessment</span>
              </Inline>
            </Button>
          }
        />

        {/* Collapsible Filter Row */}
        {showFilters && (
          <Card
            id="assessments-filter-panel"
            role="region"
            aria-label="Assessment filters"
            padding="md"
          >
            <Grid
              columns={
                searchQuery.trim() ||
                  jobFilter !== 'all' ||
                  typeFilter !== 'all' ||
                  tabFilter !== 'all'
                  ? 3
                  : 2
              }
              gap="md"
            >
              <Select
                value={jobFilter}
                onChange={(e) => setJobFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Job Requisitions' },
                  ...jobs.map((j) => ({
                    value: j.id,
                    label: `${j.title} (${j.jobCode})`,
                  })),
                ]}
              />

              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
                options={[
                  { value: 'all', label: 'All Assessment Categories' },
                  { value: 'coding_challenge', label: 'Coding Challenge' },
                  { value: 'design_project', label: 'Design Project' },
                  { value: 'take_home_assignment', label: 'Take-Home Project' },
                  { value: 'aptitude_cognitive', label: 'Aptitude / Cognitive' },
                  { value: 'domain_case_study', label: 'Case Study' },
                ]}
              />

              {(searchQuery.trim() ||
                jobFilter !== 'all' ||
                typeFilter !== 'all' ||
                tabFilter !== 'all') && (
                  <Inline align="center">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setSearchQuery('');
                        setJobFilter('all');
                        setTypeFilter('all');
                        setTabFilter('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  </Inline>
                )}
            </Grid>
          </Card>
        )}

        {/* 3. Table */}
        <AssessmentsTable
          assessments={filteredAssessments}
          loading={isLoading}
          onSelectAssessment={handleSelectAssessment}
          onGradeAssessment={handleGradeAssessment}
        />
      </Stack>

      {/* Detail / Grade Modal */}
      <AssessmentDetailModal
        assessment={selectedAssessment}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedAssessment(null);
        }}
        onSaveGrade={handleSaveGrade}
        isGradingMode={isGradingMode}
      />

      {/* Assign Modal */}
      <AssignAssessmentModal
        isOpen={isAssignOpen}
        onClose={() => setIsAssignOpen(false)}
        onAssign={handleAssignNew}
        candidates={candidates}
      />
    </Page>
  );
}

export default AssessmentsPage;
