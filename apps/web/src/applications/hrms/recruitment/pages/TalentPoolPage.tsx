import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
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
import { INITIAL_TALENT_PROFILES } from '../data/mockTalentPool';
import { INITIAL_JOB_OPENINGS } from '../data/mockJobOpenings';
import type { EngagementTouchpoint, ReEngageInput, TalentProfile } from '../types/talentPool';
import { TalentMetrics } from '../components/TalentMetrics';
import { TalentTable } from '../components/TalentTable';
import { TalentProfileModal } from '../components/TalentProfileModal';
import { ReEngageModal } from '../components/ReEngageModal';
import { RecruitmentSectionTabs } from '../components/RecruitmentSectionTabs';

export function TalentPoolPage() {
  const toast = useToast();
  const [talent, setTalent] = useState<TalentProfile[]>(INITIAL_TALENT_PROFILES);
  const [tabFilter, setTabFilter] = useState<
    'all' | 'silver_medalists' | 'available' | 'consent_due'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [skillFilter, setSkillFilter] = useState('all');

  const [selectedProfile, setSelectedProfile] = useState<TalentProfile | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isReEngageOpen, setIsReEngageOpen] = useState(false);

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

  const handleConfirmReEngage = (input: ReEngageInput) => {
    setTalent((prev) =>
      prev.map((t) => {
        if (t.id !== input.talentId) return t;
        const newTouchpoint: EngagementTouchpoint = {
          id: `eng-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          type: input.outreachChannel === 'phone' ? 'call' : 'email',
          summary: `Re-engaged into active pipeline (${input.fastTrackStage} stage). Outreach message sent.`,
          contactedBy: 'Talent Acquisition Team',
        };
        return {
          ...t,
          status: 're_engaged',
          engagementHistory: [newTouchpoint, ...t.engagementHistory],
        };
      }),
    );

    const job = INITIAL_JOB_OPENINGS.find((j) => j.id === input.targetJobId);
    toast.success(
      `Successfully re-engaged ${selectedProfile?.fullName} into ${job?.title || 'requisition'} at ${input.fastTrackStage} stage!`,
    );
  };

  const handleAddTouchpoint = (talentId: string, touchpoint: EngagementTouchpoint) => {
    setTalent((prev) =>
      prev.map((t) => {
        if (t.id !== talentId) return t;
        return {
          ...t,
          engagementHistory: [touchpoint, ...t.engagementHistory],
        };
      }),
    );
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
        <Alert variant="info" title="Preview data">
          This page is showing sample talent profiles and is not yet connected to live records.
        </Alert>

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
          <div id="talent-filter-panel" role="region" aria-label="Talent pool filters">
            <Inline align="center" gap="md" wrap>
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
              )}
            </Inline>
          </div>
        )}

        {/* 3. Table */}
        <TalentTable
          talent={filteredTalent}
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
        jobOpenings={INITIAL_JOB_OPENINGS}
      />
    </Page>
  );
}

export default TalentPoolPage;
