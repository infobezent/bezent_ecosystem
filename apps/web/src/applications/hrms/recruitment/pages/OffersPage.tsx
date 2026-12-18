import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  fetchOffers,
  createOffer,
  approveOffer,
  sendOffer,
  submitOfferForApproval,
  acceptOffer,
  declineOffer,
  initiateOnboarding,
  fetchCandidates,
  peekOffers,
  peekCandidates,
  adaptCandidateToFrontend,
} from '../api';
import type { Candidate } from '../types/candidate';
import type { JobOffer } from '../types/offer';
import { OfferMetrics } from '../components/OfferMetrics';
import { OffersTable } from '../components/OffersTable';
import { OfferDetailsModal } from '../components/OfferDetailsModal';
import { CreateOfferModal } from '../components/CreateOfferModal';
import { ApproveOfferModal } from '../components/ApproveOfferModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';

export interface OffersPageProps {
  initialOffers?: JobOffer[];
  initialCandidates?: Candidate[];
}

export function OffersPage({ initialOffers, initialCandidates }: OffersPageProps = {}) {
  const navigate = useNavigate();
  const toast = useToast();
  const cachedOffers = useMemo(() => (initialOffers ? null : peekOffers()), [initialOffers]);
  const cachedCands = useMemo(
    () => (initialOffers ? null : peekCandidates({ limit: 100 })),
    [initialOffers],
  );

  const [offers, setOffers] = useState<JobOffer[]>(initialOffers ?? cachedOffers ?? []);
  const [candidates, setCandidates] = useState<Candidate[]>(
    initialCandidates ?? cachedCands?.items.map((c) => adaptCandidateToFrontend(c)) ?? [],
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialOffers && !cachedOffers);
  const [error, setError] = useState<string | null>(null);
  const [tabFilter, setTabFilter] = useState<'all' | 'pending' | 'sent' | 'accepted' | 'declined'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [deptFilter, setDeptFilter] = useState('all');

  const [selectedOffer, setSelectedOffer] = useState<JobOffer | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isApproveOpen, setIsApproveOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const loadOffersData = useCallback(async () => {
    const hasCached = Boolean(peekOffers());
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [offersData, candsRes] = await Promise.all([
        fetchOffers(),
        fetchCandidates({ limit: 100 }),
      ]);
      setOffers(offersData);
      setCandidates(candsRes.items.map((c) => adaptCandidateToFrontend(c)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load job offers');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialOffers) {
      void loadOffersData();
    }
  }, [initialOffers, loadOffersData]);

  // Tab counts
  const counts = useMemo(() => {
    return {
      all: offers.length,
      pending: offers.filter((o) => o.status === 'pending_approval' || o.status === 'draft').length,
      sent: offers.filter((o) => o.status === 'sent' || o.status === 'approved').length,
      accepted: offers.filter((o) => o.status === 'accepted').length,
      declined: offers.filter((o) => o.status === 'declined' || o.status === 'expired').length,
    };
  }, [offers]);

  // Filtered offers
  const filteredOffers = useMemo(() => {
    return offers.filter((o) => {
      // Tab filter
      if (tabFilter === 'pending' && !(o.status === 'pending_approval' || o.status === 'draft')) {
        return false;
      }
      if (tabFilter === 'sent' && !(o.status === 'sent' || o.status === 'approved')) {
        return false;
      }
      if (tabFilter === 'accepted' && o.status !== 'accepted') {
        return false;
      }
      if (tabFilter === 'declined' && !(o.status === 'declined' || o.status === 'expired')) {
        return false;
      }

      // Department filter
      if (deptFilter !== 'all' && o.department !== deptFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = o.candidateName.toLowerCase().includes(q);
        const matchesNum = o.offerNumber.toLowerCase().includes(q);
        const matchesJob = o.jobTitle.toLowerCase().includes(q);
        if (!matchesName && !matchesNum && !matchesJob) {
          return false;
        }
      }

      return true;
    });
  }, [offers, tabFilter, deptFilter, searchQuery]);

  // Handlers
  const handleSelectOffer = (offer: JobOffer) => {
    setSelectedOffer(offer);
    setIsDetailOpen(true);
  };

  const handleApproveClick = (offer: JobOffer) => {
    setSelectedOffer(offer);
    setIsApproveOpen(true);
  };

  const handleConfirmApproval = async (
    offerId: string,
    decision: 'approved' | 'rejected',
    comments: string,
  ) => {
    try {
      const updated = await approveOffer(offerId, decision, comments);
      setOffers((prev) => prev.map((o) => (o.id === offerId ? updated : o)));
      if (decision === 'approved') {
        toast.success(`Offer ${updated.offerNumber} was approved.`);
      } else {
        toast.info(`Offer ${updated.offerNumber} was returned to draft.`);
      }
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to review offer');
    }
  };

  const handleSendOffer = async (offerId: string) => {
    try {
      const updated = await sendOffer(offerId);
      setOffers((prev) => prev.map((o) => (o.id === offerId ? updated : o)));
      toast.success(`Formal offer letter ${updated.offerNumber} has been dispatched.`);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to send offer');
    }
  };

  const handleResubmitOffer = async (offerId: string) => {
    try {
      const updated = await submitOfferForApproval(offerId);
      setOffers((prev) => prev.map((o) => (o.id === offerId ? updated : o)));
      toast.success(`Offer ${updated.offerNumber} was resubmitted for approval.`);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to resubmit offer');
    }
  };

  const handleRecordAcceptance = async (offerId: string) => {
    try {
      const updated = await acceptOffer(offerId);
      setOffers((prev) => prev.map((o) => (o.id === offerId ? updated : o)));
      toast.success(`Offer ${updated.offerNumber} was accepted; the candidate is hired.`);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to record the acceptance');
    }
  };

  const handleRecordDecline = async (offerId: string, reason?: string) => {
    try {
      const updated = await declineOffer(offerId, reason);
      setOffers((prev) => prev.map((o) => (o.id === offerId ? updated : o)));
      toast.success(`Offer ${updated.offerNumber} was recorded as declined.`);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to record the decline');
    }
  };

  const handleInitiateHandoff = async (offer: JobOffer) => {
    // Starting onboarding is idempotent: an existing handoff is returned as is.
    if (offer.applicationId) {
      try {
        await initiateOnboarding(offer.applicationId);
      } catch (err: unknown) {
        toast.danger(err instanceof Error ? err.message : 'Failed to start onboarding');
        return;
      }
    }
    navigate(
      `/hrms/recruitment/onboarding-handoff?candidateId=${offer.candidateId}&offerId=${offer.id}&jobId=${offer.jobId}`,
    );
  };

  const handleCreateOffer = async (newOffer: JobOffer) => {
    try {
      const created = await createOffer({
        candidateId: newOffer.candidateId,
        jobRequisitionId: newOffer.jobId || undefined,
        jobTitle: newOffer.jobTitle,
        department: newOffer.department,
        designationLevel: newOffer.designationLevel,
        workLocation: newOffer.location,
        currency: newOffer.currency,
        compensation: newOffer.compensation,
        expiryDate: newOffer.expiryDate,
        targetJoiningDate: newOffer.targetJoiningDate,
        notes: newOffer.notes,
      });
      setOffers((prev) => [created, ...prev]);
      toast.success(
        `Created offer ${created.offerNumber} for ${created.candidateName}. Routed for internal sign-off.`,
      );
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to create offer');
    }
  };

  const tabItems = useMemo(
    () => [
      { id: 'all', label: 'All Offers', count: counts.all },
      { id: 'pending', label: 'Pending Sign-Off', count: counts.pending },
      { id: 'sent', label: 'Sent to Candidate', count: counts.sent },
      { id: 'accepted', label: 'Accepted', count: counts.accepted },
      { id: 'declined', label: 'Declined / Expired', count: counts.declined },
    ],
    [counts],
  );

  return (
    <Page>
      <PageHeader title="Job Offers" actions={<RecruitmentSectionTabs group="offers" />} />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadOffersData()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Metrics */}
        <OfferMetrics offers={offers} />

        {/* 2. Unified Toolbar: Search, Filter Toggle, Status Tabs & CTA */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search job offers"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search candidate, offer #..."
              />

              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="offers-filter-panel"
                aria-label="Toggle offer filters"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter offers by status"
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
            <Button variant="dark" size="md" onClick={() => setIsCreateOpen(true)}>
              <Inline align="center" gap="xs">
                <BezentIcon name="add" size="action" />
                <span>Draft New Offer</span>
              </Inline>
            </Button>
          }
        />

        {/* Collapsible Filter Row */}
        {showFilters && (
          <Card id="offers-filter-panel" role="region" aria-label="Offer filters" padding="md">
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
                  { value: 'Operations', label: 'Operations' },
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
        <OffersTable
          offers={filteredOffers}
          loading={isLoading}
          onSelectOffer={handleSelectOffer}
          onApproveOffer={handleApproveClick}
          onSendOffer={(o) => void handleSendOffer(o.id)}
          onResubmitOffer={(o) => void handleResubmitOffer(o.id)}
          onInitiateHandoff={(o) => void handleInitiateHandoff(o)}
        />
      </Stack>

      {/* Details Modal */}
      <OfferDetailsModal
        offer={selectedOffer}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedOffer(null);
        }}
        onApprove={(id, comments) => handleConfirmApproval(id, 'approved', comments)}
        onSendOffer={handleSendOffer}
        onResubmit={(id) => void handleResubmitOffer(id)}
        onInitiateHandoff={(o) => void handleInitiateHandoff(o)}
        onRecordAcceptance={(id) => void handleRecordAcceptance(id)}
        onRecordDecline={(id, reason) => void handleRecordDecline(id, reason)}
      />

      {/* Approve Modal */}
      <ApproveOfferModal
        offer={selectedOffer}
        isOpen={isApproveOpen}
        onClose={() => {
          setIsApproveOpen(false);
          setSelectedOffer(null);
        }}
        onConfirmApproval={handleConfirmApproval}
      />

      {/* Create Modal */}
      <CreateOfferModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreateOffer={handleCreateOffer}
        candidates={candidates}
      />
    </Page>
  );
}

export default OffersPage;
