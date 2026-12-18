import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
import type { ConvertHandoffInput, OnboardingHandoffItem } from '../types/handoff';
import { HandoffMetrics } from '../components/HandoffMetrics';
import { HandoffTable } from '../components/HandoffTable';
import { ConvertHandoffModal } from '../components/ConvertHandoffModal';
import { HandoffDetailDrawer } from '../components/HandoffDetailDrawer';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';
import {
  fetchOnboardings,
  peekOnboardings,
  confirmOnboarding,
  updateOnboarding,
  adaptOnboardingToHandoffItem,
} from '../api';

export interface OnboardingHandoffPageProps {
  initialHandoffs?: OnboardingHandoffItem[];
}

export function OnboardingHandoffPage({ initialHandoffs }: OnboardingHandoffPageProps = {}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const cachedHandoffs = useMemo(
    () => (initialHandoffs ? null : peekOnboardings({ limit: 100 })),
    [initialHandoffs],
  );

  const [handoffs, setHandoffs] = useState<OnboardingHandoffItem[]>(
    initialHandoffs ??
      cachedHandoffs?.items.map((item) => adaptOnboardingToHandoffItem(item)) ??
      [],
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialHandoffs && !cachedHandoffs);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [tabFilter, setTabFilter] = useState<'all' | 'ready' | 'pending' | 'completed' | 'alerts'>(
    'all',
  );
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  const [selectedHandoff, setSelectedHandoff] = useState<OnboardingHandoffItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isConvertOpen, setIsConvertOpen] = useState(false);

  const loadHandoffData = useCallback(async () => {
    const hasCached = Boolean(peekOnboardings({ limit: 100 }));
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const res = await fetchOnboardings({ limit: 100 });
      const adapted = res.items.map((item) => adaptOnboardingToHandoffItem(item));
      setHandoffs(adapted);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load onboarding handoffs';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialHandoffs) {
      void loadHandoffData();
    }
  }, [initialHandoffs, loadHandoffData]);

  // If candidateId or offerId in URL, open conversion modal automatically
  useEffect(() => {
    const candidateIdParam = searchParams.get('candidateId');
    const offerIdParam = searchParams.get('offerId');
    if (candidateIdParam || offerIdParam) {
      const match = handoffs.find(
        (h) =>
          (candidateIdParam && h.candidateId === candidateIdParam) ||
          (offerIdParam && h.offerId === offerIdParam),
      );
      if (match) {
        setSelectedHandoff(match);
        setIsConvertOpen(true);
      }
    }
  }, [searchParams, handoffs]);

  // Counts
  const counts = useMemo(() => {
    return {
      all: handoffs.length,
      ready: handoffs.filter((h) => h.status === 'ready_for_handoff').length,
      pending: handoffs.filter((h) => h.status === 'handoff_in_progress' || h.status === 'on_hold')
        .length,
      completed: handoffs.filter((h) => h.status === 'handoff_completed').length,
      alerts: handoffs.filter((h) => h.duplicateCheck.hasDuplicate).length,
    };
  }, [handoffs]);

  // Filtered
  const filteredHandoffs = useMemo(() => {
    return handoffs.filter((h) => {
      // Tab filter
      if (tabFilter === 'ready' && h.status !== 'ready_for_handoff') return false;
      if (
        tabFilter === 'pending' &&
        !(h.status === 'handoff_in_progress' || h.status === 'on_hold')
      )
        return false;
      if (tabFilter === 'completed' && h.status !== 'handoff_completed') return false;
      if (tabFilter === 'alerts' && !h.duplicateCheck.hasDuplicate) return false;

      // Dept filter
      if (deptFilter !== 'all' && h.department !== deptFilter) return false;

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = h.candidateName.toLowerCase().includes(q);
        const matchesNum = h.candidateNumber.toLowerCase().includes(q);
        const matchesJob = h.jobTitle.toLowerCase().includes(q);
        const matchesOffer = h.offerNumber.toLowerCase().includes(q);
        if (!matchesName && !matchesNum && !matchesJob && !matchesOffer) {
          return false;
        }
      }

      return true;
    });
  }, [handoffs, tabFilter, deptFilter, searchQuery]);

  // Handlers
  const handleSelectHandoff = (item: OnboardingHandoffItem) => {
    setSelectedHandoff(item);
    setIsDetailOpen(true);
  };

  const handleInitiateConversion = (item: OnboardingHandoffItem) => {
    setSelectedHandoff(item);
    setIsConvertOpen(true);
  };

  const handleConfirmHandoff = async (input: ConvertHandoffInput) => {
    setIsSubmitting(true);
    try {
      // If live backend record
      if (!input.handoffId.startsWith('mock-')) {
        await updateOnboarding(input.handoffId, {
          targetJoiningDate: input.targetJoiningDate,
          assignedPartner: input.assignedPartner,
          workflowTemplate: input.workflowTemplate,
          notes: input.notes,
          status: 'ready_for_confirmation',
        });

        const res = await confirmOnboarding(input.handoffId, {
          notes: input.notes,
        });

        const empCode = res.createdEmployee?.employeeNumber || 'EMP-NEW';
        const caseNum = `ONB-2026-${res.id.slice(-4).toUpperCase()}`;

        setHandoffs((prev) =>
          prev.map((h) => {
            if (h.id !== input.handoffId) return h;
            return {
              ...h,
              status: 'handoff_completed',
              assignedPartner: input.assignedPartner,
              workflowTemplate: input.workflowTemplate,
              targetJoiningDate: input.targetJoiningDate,
              onboardingCaseId: res.id,
              onboardingCaseCode: caseNum,
              employeeCode: empCode,
              handoffDate: new Date().toISOString().slice(0, 10),
              notes: `${h.notes ? `${h.notes} | ` : ''}${input.notes || 'Handoff confirmed.'}`,
            };
          }),
        );

        toast.success(
          `Successfully initialized Onboarding Case ${caseNum} for ${selectedHandoff?.candidateName || 'Candidate'}. Designated Employee Code: ${empCode}.`,
        );
      } else {
        // Fallback mock flow for offline test fixtures
        const caseNum = `ONB-2026-0${Math.floor(80 + Math.random() * 20)}`;
        const empCode = input.isRehire
          ? selectedHandoff?.duplicateCheck?.existingEmployeeCode || 'EMP-REHIRE'
          : `EMP-2026-1${Math.floor(40 + Math.random() * 20)}`;

        setHandoffs((prev) =>
          prev.map((h) => {
            if (h.id !== input.handoffId) return h;
            return {
              ...h,
              status: 'handoff_completed',
              assignedPartner: input.assignedPartner,
              workflowTemplate: input.workflowTemplate,
              targetJoiningDate: input.targetJoiningDate,
              onboardingCaseId: `case-${Date.now()}`,
              onboardingCaseCode: caseNum,
              employeeCode: empCode,
              handoffDate: new Date().toISOString().slice(0, 10),
              notes: `${h.notes ? `${h.notes} | ` : ''}${input.notes || 'Handoff confirmed.'}`,
            };
          }),
        );

        toast.success(
          `Successfully initialized Onboarding Case ${caseNum} for ${selectedHandoff?.candidateName}. Designated Employee Code: ${empCode}.`,
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to confirm handoff';
      toast.danger(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenWorkforceOnboarding = (item: OnboardingHandoffItem) => {
    navigate(`/hrms/workforce/onboarding?caseId=${item.onboardingCaseId || ''}`);
  };

  const tabItems = [
    { id: 'all', label: 'All Handoffs', count: counts.all },
    { id: 'ready', label: 'Ready for Handoff', count: counts.ready },
    { id: 'pending', label: 'Pending Verification', count: counts.pending },
    { id: 'completed', label: 'Cases Active', count: counts.completed },
    { id: 'alerts', label: 'Duplicate Alerts', count: counts.alerts },
  ];

  return (
    <Page>
      <PageHeader title="Onboarding Handoff" actions={<RecruitmentSectionTabs group="offers" />} />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadHandoffData()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Metrics */}
        <HandoffMetrics handoffs={handoffs} />

        {/* 2. Unified Toolbar: Search, Filter Toggle & Segmented Status Tabs */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search onboarding handoffs"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search candidate, role, offer #..."
              />

              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="handoff-filter-panel"
                aria-label="Toggle handoff filters"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter handoffs by status"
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
        />

        {/* Collapsible Filter Row */}
        {showFilters && (
          <Card id="handoff-filter-panel" role="region" aria-label="Handoff filters" padding="md">
            <Grid
              columns={searchQuery.trim() || deptFilter !== 'all' || tabFilter !== 'all' ? 2 : 1}
              gap="md"
            >
              <Select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Departments' },
                  { value: 'Engineering', label: 'Engineering' },
                  { value: 'Product & Design', label: 'Product & Design' },
                  { value: 'Core Platform', label: 'Core Platform' },
                  { value: 'Human Resources', label: 'Human Resources' },
                  { value: 'Infrastructure', label: 'Infrastructure' },
                ]}
              />

              {(searchQuery.trim() || deptFilter !== 'all' || tabFilter !== 'all') && (
                <Inline align="center">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSearchQuery('');
                      setDeptFilter('all');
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
        <HandoffTable
          handoffs={filteredHandoffs}
          loading={isLoading}
          onSelectHandoff={handleSelectHandoff}
          onInitiateConversion={handleInitiateConversion}
          onOpenWorkforceOnboarding={handleOpenWorkforceOnboarding}
        />
      </Stack>

      {/* Convert Modal */}
      <ConvertHandoffModal
        item={selectedHandoff}
        isOpen={isConvertOpen}
        onClose={() => {
          setIsConvertOpen(false);
          setSelectedHandoff(null);
        }}
        onConfirmHandoff={handleConfirmHandoff}
      />

      {/* Detail Drawer */}
      <HandoffDetailDrawer
        item={selectedHandoff}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedHandoff(null);
        }}
        onInitiateConversion={handleInitiateConversion}
        onOpenWorkforceOnboarding={handleOpenWorkforceOnboarding}
      />
    </Page>
  );
}

export default OnboardingHandoffPage;
