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
  fetchTalentPool,
  reEngageTalentProfile,
  addTalentTouchpoint,
  fetchJobRequisitions,
  peekTalentPool,
  peekJobRequisitions,
  adaptRequisitionToJobOpening,
} from '../api';
import type { JobOpening } from '../types/jobOpening';
import type { EngagementTouchpoint, ReEngageInput, TalentProfile } from '../types/talentPool';
import { TalentMetrics } from '../components/TalentMetrics';
import { TalentTable } from '../components/TalentTable';
import { TalentProfileModal } from '../components/TalentProfileModal';
import { ReEngageModal } from '../components/ReEngageModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';

export interface TalentPoolPageProps {
  initialTalent?: TalentProfile[];
  initialJobs?: JobOpening[];
}

export function TalentPoolPage({ initialTalent, initialJobs }: TalentPoolPageProps = {}) {
  const toast = useToast();
  const cachedTalent = useMemo(() => (initialTalent ? null : peekTalentPool()), [initialTalent]);
  const cachedReqs = useMemo(
    () => (initialTalent ? null : peekJobRequisitions({ limit: 100 })),
    [initialTalent],
  );

  const [talent, setTalent] = useState<TalentProfile[]>(initialTalent ?? cachedTalent ?? []);
  const [jobs, setJobs] = useState<JobOpening[]>(
    initialJobs ?? cachedReqs?.items.map((r) => adaptRequisitionToJobOpening(r)) ?? [],
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialTalent && !cachedTalent);
  const [error, setError] = useState<string | null>(null);
  const [tabFilter, setTabFilter] = useState<
    'all' | 'silver_medalists' | 'available' | 'consent_due'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [skillFilter, setSkillFilter] = useState('all');

  const [selectedProfile, setSelectedProfile] = useState<TalentProfile | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isReEngageOpen, setIsReEngageOpen] = useState(false);

  const loadTalentData = useCallback(async () => {
    const hasCached = Boolean(peekTalentPool());
    if (!hasCached) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [talentData, reqsRes] = await Promise.all([
        fetchTalentPool(),
        fetchJobRequisitions({ limit: 100 }),
      ]);
      setTalent(talentData);
      setJobs(reqsRes.items.map((r) => adaptRequisitionToJobOpening(r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load talent pool');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialTalent) {
      void loadTalentData();
    }
  }, [initialTalent, loadTalentData]);

  // Counts
  const counts = useMemo(() => {
    return {
      all: talent.length,
      silver_medalists: talent.filter((t) => t.source === 'silver_medalist').length,
      available: talent.filter((t) => t.status === 'available').length,
      consent_due: talent.filter(
        (t) => t.consentStatus === 'consent_expiring_soon' || t.consentStatus === 'consent_expired',
      ).length,
    };
  }, [talent]);

  // Filtered
  const filteredTalent = useMemo(() => {
    return talent.filter((t) => {
      // Tab filter
      if (tabFilter === 'silver_medalists' && t.source !== 'silver_medalist') return false;
      if (tabFilter === 'available' && t.status !== 'available') return false;
      if (
        tabFilter === 'consent_due' &&
        !(t.consentStatus === 'consent_expiring_soon' || t.consentStatus === 'consent_expired')
      )
        return false;

      // Skill filter
      if (skillFilter !== 'all' && !t.skills.includes(skillFilter)) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = t.fullName.toLowerCase().includes(q);
        const matchesCompany = t.currentCompany.toLowerCase().includes(q);
        const matchesTitle = t.primaryRole.toLowerCase().includes(q);
        const matchesTag = t.tags.some((tag) => tag.toLowerCase().includes(q));
        if (!matchesName && !matchesCompany && !matchesTitle && !matchesTag) {
          return false;
        }
      }

      return true;
    });
  }, [talent, tabFilter, skillFilter, searchQuery]);

  // Handlers
  const handleSelectProfile = (profile: TalentProfile) => {
    setSelectedProfile(profile);
    setIsDetailOpen(true);
  };

  const handleReEngageClick = (profile: TalentProfile) => {
    setSelectedProfile(profile);
    setIsReEngageOpen(true);
  };

  const handleConfirmReEngage = async (input: ReEngageInput) => {
    try {
      const updated = await reEngageTalentProfile(input);
      setTalent((prev) => prev.map((t) => (t.id === input.talentId ? updated : t)));
      const job = jobs.find((j) => j.id === input.targetJobId);
      toast.success(
        `Successfully re-engaged ${updated.fullName} into ${job?.title || 'requisition'} at ${input.fastTrackStage} stage!`,
      );
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to re-engage talent');
    }
  };

  const handleAddTouchpoint = async (talentId: string, touchpoint: EngagementTouchpoint) => {
    try {
      const apiType = touchpoint.type === 'invitation' ? 'email' : touchpoint.type;
      const updated = await addTalentTouchpoint(talentId, {
        type: apiType,
        summary: touchpoint.summary,
      });
      setTalent((prev) => prev.map((t) => (t.id === talentId ? updated : t)));
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to log touchpoint');
    }
  };

  const tabItems = useMemo(
    () => [
      { id: 'all', label: 'All Talent', count: counts.all },
      { id: 'silver_medalists', label: 'Silver Medalists', count: counts.silver_medalists },
      { id: 'available', label: 'Ready to Re-Engage', count: counts.available },
      { id: 'consent_due', label: 'Consent Action Due', count: counts.consent_due },
    ],
    [counts],
  );

  return (
    <Page>
      <PageHeader
        title="Talent Pool & Network"
        actions={<RecruitmentSectionTabs group="candidates" />}
      />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadTalentData()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Metrics */}
        <TalentMetrics talent={talent} />

        {/* 2. Unified Toolbar: Search, Filter Toggle & Segmented Status Tabs */}
        <Toolbar
          left={
            <Inline align="center" gap="sm" className="bezent-toolbar-stretch">
              <SearchInput
                className="bezent-toolbar-search"
                value={searchQuery}
                shape="rounded"
                aria-label="Search talent pool"
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search talent, company, skill..."
              />

              <Button
                variant={showFilters ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-expanded={showFilters}
                aria-controls="talent-filter-panel"
                aria-label="Toggle talent pool filters"
                title="Filters"
              >
                <BezentIcon name="filter" size={16} />
              </Button>

              <div
                className="bezent-filter-tabs bezent-filter-tabs--grow"
                role="tablist"
                aria-label="Filter talent pool by category"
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
          <Card
            id="talent-filter-panel"
            role="region"
            aria-label="Talent pool filters"
            padding="md"
          >
            <Grid
              columns={searchQuery.trim() || skillFilter !== 'all' || tabFilter !== 'all' ? 2 : 1}
              gap="md"
            >
              <Select
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Skill Domains' },
                  { value: 'React', label: 'React / Frontend' },
                  { value: 'Node.js', label: 'Node.js / Backend' },
                  { value: 'Figma', label: 'Figma / UX' },
                  { value: 'Kubernetes', label: 'Kubernetes / DevOps' },
                  { value: 'Python', label: 'Python / Data' },
                ]}
              />

              {(searchQuery.trim() || skillFilter !== 'all' || tabFilter !== 'all') && (
                <Inline align="center">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSearchQuery('');
                      setSkillFilter('all');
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
        <TalentTable
          talent={filteredTalent}
          loading={isLoading}
          onSelectTalent={handleSelectProfile}
          onReEngage={handleReEngageClick}
        />
      </Stack>

      {/* Profile Details Modal */}
      <TalentProfileModal
        profile={selectedProfile}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedProfile(null);
        }}
        onReEngage={handleReEngageClick}
        onAddTouchpoint={handleAddTouchpoint}
      />

      {/* Re-Engage Modal */}
      <ReEngageModal
        profile={selectedProfile}
        isOpen={isReEngageOpen}
        onClose={() => {
          setIsReEngageOpen(false);
          setSelectedProfile(null);
        }}
        onConfirmReEngage={handleConfirmReEngage}
        jobOpenings={jobs}
      />
    </Page>
  );
}

export default TalentPoolPage;
