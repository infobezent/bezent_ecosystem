import { useState, useMemo, useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Grid,
  Stack,
  Inline,
  Button,
  SearchInput,
  Select,
  Checkbox,
  Alert,
  EmptyState,
  StatStrip,
  Toolbar,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Avatar,
  Card,
  Divider,
  Modal,
  Skeleton,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import type { TenantAdminCompanySummary } from '../types/tenantAdmin.types';

const COLOR_VARIANTS = ['blue', 'green', 'purple', 'amber', 'cyan', 'pink'] as const;
type ColorVariant = (typeof COLOR_VARIANTS)[number];

type CompanyViewMode = 'grid' | 'list';
type CompanySortBy = 'name' | 'recent' | 'admins';

const SORT_OPTIONS: Array<{ value: CompanySortBy; label: string }> = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'recent', label: 'Recently Created' },
  { value: 'admins', label: 'Most Admins' },
];

interface CreatedCompanyModalSummary {
  id: string;
  name: string;
  code: string;
  legalName?: string | null;
  industry?: string | null;
  city?: string | null;
  country?: string | null;
  enabledModules?: string[];
  warning?: string | null;
}

const TABLE_COLUMN_COUNT = 7;

function getCompanyColorVariant(name: string, index: number): ColorVariant {
  let hash = index;
  for (let i = 0; i < name.length; i++) {
    hash = (hash + name.charCodeAt(i)) % COLOR_VARIANTS.length;
  }
  return COLOR_VARIANTS[hash] ?? 'blue';
}

function getCompanyInitials(name?: string | null): string {
  if (!name) return 'CO';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CO';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

function formatDate(val?: string | Date | null): string {
  if (!val) return '';
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return String(val);
  }
}

/** Zero-CLS placeholder for a Company grid card while the directory loads. */
function CompanyCardSkeleton() {
  return (
    <Card variant="default" padding="md">
      <Stack gap="sm">
        <Inline gap="sm" align="start">
          <Skeleton variant="circular" width="2xs" height="lg" />
          <Stack gap="xs">
            <Skeleton variant="text" width="md" height="sm" />
            <Skeleton variant="text" width="sm" height="xs" />
          </Stack>
        </Inline>
        <Divider />
        <Grid columns={2} gap="sm">
          <Skeleton variant="text" width="sm" height="sm" />
          <Skeleton variant="text" width="sm" height="sm" />
          <Skeleton variant="text" width="sm" height="sm" />
          <Skeleton variant="text" width="sm" height="sm" />
        </Grid>
        <Skeleton variant="rounded" width="sm" height="sm" />
      </Stack>
    </Card>
  );
}

const companiesTableHead = (
  <TableHead>
    <TableRow>
      <TableHeaderCell>Company</TableHeaderCell>
      <TableHeaderCell>Location</TableHeaderCell>
      <TableHeaderCell>Applications</TableHeaderCell>
      <TableHeaderCell>Admins</TableHeaderCell>
      <TableHeaderCell>Status</TableHeaderCell>
      <TableHeaderCell>Created</TableHeaderCell>
      <TableHeaderCell align="right" className="bezent-table-col--actions">
        Actions
      </TableHeaderCell>
    </TableRow>
  </TableHead>
);

export interface TenantCompaniesPageProps {
  initialCompanies?: TenantAdminCompanySummary[];
  initialFilterOpen?: boolean;
  initialStatus?: string;
  initialLocation?: string;
  initialApps?: string[];
  initialSearchQuery?: string;
  initialViewMode?: CompanyViewMode;
  initialSortBy?: CompanySortBy;
}

export function TenantCompaniesPage({
  initialCompanies,
  initialFilterOpen = false,
  initialStatus = 'all',
  initialLocation = 'all',
  initialApps = [],
  initialSearchQuery = '',
  initialViewMode = 'grid',
  initialSortBy = 'name',
}: TenantCompaniesPageProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    companies: contextCompanies,
    capacity: contextCapacity,
    isLoading: isContextLoading,
    error: contextError,
    refresh,
    selectCompany,
  } = useTenantAdmin();

  // Local state for enriched company list
  const [enrichedCompanies, setEnrichedCompanies] = useState<TenantAdminCompanySummary[] | null>(
    initialCompanies || null,
  );
  const [createdCompanyModal, setCreatedCompanyModal] = useState<CreatedCompanyModalSummary | null>(
    () => {
      const state = location.state as { createdCompany?: CreatedCompanyModalSummary } | null;
      return state?.createdCompany ?? null;
    },
  );

  const handleCloseCreatedModal = () => {
    setCreatedCompanyModal(null);
    if ((location.state as { createdCompany?: unknown } | null)?.createdCompany) {
      navigate(location.pathname, { replace: true, state: null });
    }
  };
  const [isEnrichLoading, setIsEnrichLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Search input state
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);

  // View & sort state
  const [viewMode, setViewMode] = useState<CompanyViewMode>(initialViewMode);
  const [sortBy, setSortBy] = useState<CompanySortBy>(initialSortBy);

  // Committed filter state (active constraints driving results & count)
  const [committedStatus, setCommittedStatus] = useState(initialStatus);
  const [committedLocation, setCommittedLocation] = useState(initialLocation);
  const [committedApps, setCommittedApps] = useState<string[]>(initialApps);

  // Draft filter state (buffered while popover is open)
  const [draftStatus, setDraftStatus] = useState(initialStatus);
  const [draftLocation, setDraftLocation] = useState(initialLocation);
  const [draftApps, setDraftApps] = useState<string[]>(initialApps);

  // Popover open state
  const [isFilterOpen, setIsFilterOpen] = useState(initialFilterOpen);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  const handleToggleFilter = () => {
    setIsFilterOpen((prev) => {
      if (!prev) {
        // Opening: populate draft from committed state
        setDraftStatus(committedStatus);
        setDraftLocation(committedLocation);
        setDraftApps(committedApps);
      }
      return !prev;
    });
  };

  // Close filter popover on outside click or Escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(event.target as Node)) {
        setIsFilterOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsFilterOpen(false);
      }
    }
    if (isFilterOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isFilterOpen]);

  // Load enriched company data from tenantAdminApi.listCompanies()
  useEffect(() => {
    if (initialCompanies) return;

    let active = true;
    setIsEnrichLoading(true);
    setFetchError(null);

    tenantAdminApi
      .listCompanies()
      .then((res) => {
        if (active && Array.isArray(res.items)) {
          setEnrichedCompanies(res.items);
        }
      })
      .catch((err) => {
        if (active) {
          setFetchError(
            err instanceof Error ? err.message : 'Failed to fetch detailed company entities',
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsEnrichLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [initialCompanies]);

  const companies = useMemo(
    () => enrichedCompanies || contextCompanies || [],
    [enrichedCompanies, contextCompanies],
  );
  const isLoading =
    (isContextLoading && companies.length === 0) || (isEnrichLoading && companies.length === 0);
  const error = contextError || fetchError;

  // Capacity calculations
  const capacityUsed =
    contextCapacity?.used ?? contextCapacity?.currentCompanies ?? companies.length;
  const capacityMax = contextCapacity?.max ?? contextCapacity?.maxCompanies ?? 5;
  const capacityRemaining =
    contextCapacity?.remaining ??
    contextCapacity?.availableCapacity ??
    Math.max(0, capacityMax - capacityUsed);
  const canCreateCompany =
    contextCapacity?.canCreateCompany ??
    (contextCapacity?.isAtCapacity !== undefined
      ? !contextCapacity.isAtCapacity
      : capacityUsed < capacityMax);

  // Executive summary strip calculations
  const activeCount = useMemo(
    () => companies.filter((c) => c.status?.toLowerCase() === 'active').length,
    [companies],
  );
  const inactiveCount = companies.length - activeCount;

  const hrmsCount = useMemo(
    () => companies.filter((c) => c.enabledModules?.includes('hrms')).length,
    [companies],
  );
  const crmCount = useMemo(
    () => companies.filter((c) => c.enabledModules?.includes('crm')).length,
    [companies],
  );
  const pmCount = useMemo(
    () => companies.filter((c) => c.enabledModules?.includes('project_management')).length,
    [companies],
  );
  const companiesWithAppsCount = useMemo(
    () => companies.filter((c) => (c.enabledModules?.length ?? 0) > 0).length,
    [companies],
  );

  const totalAdmins = useMemo(
    () => companies.reduce((sum, c) => sum + (c.adminsCount ?? 0), 0),
    [companies],
  );

  // Extract real filter options from available data
  const availableLocations = useMemo(() => {
    const set = new Set<string>();
    for (const c of companies) {
      const loc = c.location || c.country;
      if (loc && loc.trim()) set.add(loc.trim());
    }
    return Array.from(set).sort();
  }, [companies]);

  const availableApplications = useMemo(() => {
    const apps: Array<{ key: string; label: string }> = [];
    const hasHRMS = companies.some((c) => c.enabledModules?.includes('hrms'));
    const hasCRM = companies.some((c) => c.enabledModules?.includes('crm'));
    const hasPM = companies.some((c) => c.enabledModules?.includes('project_management'));

    if (hasHRMS) {
      apps.push({ key: 'hrms', label: 'HRMS' });
    }
    if (hasCRM) {
      apps.push({ key: 'crm', label: 'CRM' });
    }
    if (hasPM) {
      apps.push({ key: 'project_management', label: 'Project Management' });
    }
    return apps;
  }, [companies]);

  // Category-based active filter count: Status (+1), Location (+1), Applications (+1)
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (committedStatus !== 'all') count += 1;
    if (committedLocation !== 'all') count += 1;
    if (committedApps.length > 0) count += 1;
    return count;
  }, [committedStatus, committedLocation, committedApps]);

  // Active filter items for chips row
  const activeFilters = useMemo(() => {
    const list: Array<{ key: string; label: string; onRemove: () => void }> = [];
    if (committedStatus !== 'all') {
      list.push({
        key: 'status',
        label: committedStatus === 'active' ? 'Active' : 'Inactive',
        onRemove: () => {
          setCommittedStatus('all');
          setDraftStatus('all');
        },
      });
    }
    if (committedLocation !== 'all') {
      list.push({
        key: 'location',
        label: committedLocation,
        onRemove: () => {
          setCommittedLocation('all');
          setDraftLocation('all');
        },
      });
    }
    committedApps.forEach((appKey) => {
      const match = availableApplications.find((a) => a.key === appKey);
      list.push({
        key: `app-${appKey}`,
        label: match?.label || appKey.toUpperCase(),
        onRemove: () => {
          setCommittedApps((prev) => prev.filter((k) => k !== appKey));
          setDraftApps((prev) => prev.filter((k) => k !== appKey));
        },
      });
    });
    return list;
  }, [committedStatus, committedLocation, committedApps, availableApplications]);

  // Filtered companies based on search and committed filters
  const filteredCompanies = useMemo(() => {
    return companies.filter((c) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = c.name?.toLowerCase().includes(q);
        const matchesCode = c.code?.toLowerCase().includes(q);
        const matchesLegal = c.legalName?.toLowerCase().includes(q);
        const matchesCountry = c.country?.toLowerCase().includes(q);
        const matchesLocation = c.location?.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesLegal && !matchesCountry && !matchesLocation) {
          return false;
        }
      }

      // 2. Status Filter
      if (committedStatus !== 'all') {
        if (c.status?.toLowerCase() !== committedStatus.toLowerCase()) {
          return false;
        }
      }

      // 3. Location Filter
      if (committedLocation !== 'all') {
        const loc = (c.location || c.country || '').toLowerCase();
        if (!loc.includes(committedLocation.toLowerCase())) {
          return false;
        }
      }

      // 4. Applications Multi-Filter
      if (committedApps.length > 0) {
        if (!committedApps.some((app) => c.enabledModules?.includes(app))) {
          return false;
        }
      }

      return true;
    });
  }, [companies, searchQuery, committedStatus, committedLocation, committedApps]);

  // Sorted view of the filtered companies (Name A-Z, Recently Created, Most Admins)
  const sortedCompanies = useMemo(() => {
    const list = [...filteredCompanies];
    if (sortBy === 'recent') {
      list.sort((a, b) => {
        const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bt - at;
      });
    } else if (sortBy === 'admins') {
      list.sort((a, b) => (b.adminsCount ?? 0) - (a.adminsCount ?? 0));
    } else {
      list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return list;
  }, [filteredCompanies, sortBy]);

  // Popover actions
  const handleClearDraftFilters = () => {
    setDraftStatus('all');
    setDraftLocation('all');
    setDraftApps([]);
  };

  const handleApplyFilters = () => {
    setCommittedStatus(draftStatus);
    setCommittedLocation(draftLocation);
    setCommittedApps(draftApps);
    setIsFilterOpen(false);
  };

  // Reset all filters from active chips or zero-state (preserves searchQuery)
  const handleClearAllFilters = () => {
    setCommittedStatus('all');
    setCommittedLocation('all');
    setCommittedApps([]);
    setDraftStatus('all');
    setDraftLocation('all');
    setDraftApps([]);
  };

  const handleCompanyClick = (companyId: string) => {
    selectCompany(companyId);
    navigate(`/tenant-admin/tenant/companies/${encodeURIComponent(companyId)}/overview`);
  };

  const handleQuickNav = (
    companyId: string,
    section: 'access' | 'applications' | 'organization/structure',
  ) => {
    selectCompany(companyId);
    navigate(`/tenant-admin/tenant/companies/${encodeURIComponent(companyId)}/${section}`);
  };

  const renderNoCompaniesEmptyState = (compact: boolean) => (
    <EmptyState
      size={compact ? 'compact' : 'default'}
      title="No companies yet"
      description="Create your first legal entity to begin configuring your organization."
      primaryAction={
        canCreateCompany
          ? {
              label: '+ Add First Company',
              onClick: () => navigate('/tenant-admin/tenant/companies/new'),
            }
          : undefined
      }
    />
  );

  const renderNoMatchEmptyState = (compact: boolean) => (
    <EmptyState
      size={compact ? 'compact' : 'default'}
      title="No companies found"
      description="No companies match your current search or filters."
      primaryAction={{
        label: 'Clear Filters',
        onClick: handleClearAllFilters,
      }}
    />
  );

  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const handleCopyCode = (e: ReactMouseEvent, companyId: string, code: string) => {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code);
    }
    setCopiedCodeId(companyId);
    window.setTimeout(() => {
      setCopiedCodeId((prev) => (prev === companyId ? null : prev));
    }, 1500);
  };

  return (
    <Page>
      {/* 1. HEADER */}
      <PageHeader
        title="Companies"
        badge={
          <Badge variant="neutral" size="sm">
            {companies.length}
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => navigate('/tenant-admin/tenant/companies/new')}
            disabled={!canCreateCompany}
            title={!canCreateCompany ? 'Company capacity reached' : undefined}
            aria-label="Add Company"
          >
            <Inline gap="xs" align="center">
              <BezentIcon name="plusSign" size={16} />
              <span>Add Company</span>
            </Inline>
          </Button>
        }
      />

      <Stack gap="md">
        {error && (
          <Stack gap="sm">
            <Alert variant="error">{error}</Alert>
            <Inline>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFetchError(null);
                  void refresh();
                }}
              >
                Retry
              </Button>
            </Inline>
          </Stack>
        )}

        {/* 2. EXECUTIVE SUMMARY STRIP */}
        <StatStrip
          loading={isLoading}
          aria-label="Companies summary metrics"
          items={[
            {
              key: 'capacity',
              label: 'Company Capacity',
              tone: 'blue',
              value: `${capacityUsed} / ${capacityMax}`,
              subtext: canCreateCompany
                ? `${capacityRemaining} ${capacityRemaining === 1 ? 'company' : 'companies'} remaining`
                : 'Limit reached',
            },
            {
              key: 'active-entities',
              label: 'Active Entities',
              tone: 'success',
              value: activeCount,
              subtext: (
                <>
                  {activeCount} active &bull; {inactiveCount} inactive
                </>
              ),
            },
            {
              key: 'applications',
              label: 'Applications Enabled',
              tone: 'teal',
              value: companiesWithAppsCount,
              subtext: (
                <>
                  <Badge variant="info" size="sm">
                    HRMS {hrmsCount}
                  </Badge>
                  <Badge variant="success" size="sm">
                    CRM {crmCount}
                  </Badge>
                  <Badge variant="warning" size="sm">
                    PM {pmCount}
                  </Badge>
                </>
              ),
            },
            {
              key: 'admins',
              label: 'Company Admins',
              tone: 'warning',
              value: totalAdmins,
              subtext: `Assigned across ${companies.length} ${companies.length === 1 ? 'company' : 'companies'}`,
            },
          ]}
        />

        {/* 3. DIRECTORY TOOLBAR: Search, Filter, Sort & View Toggle */}
        <Toolbar
          left={
            <>
              <div className="bezent-companies-toolbar__search">
                <SearchInput
                  size="md"
                  placeholder="Search by name, code, legal name, or country..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onClear={() => setSearchQuery('')}
                  aria-label="Search companies"
                />
              </div>

              <div className="bezent-companies-toolbar__filter-wrap" ref={filterPopoverRef}>
                <button
                  type="button"
                  className={`bezent-filter-btn ${activeFilterCount > 0 ? 'bezent-filter-btn--active' : ''}`}
                  onClick={handleToggleFilter}
                  aria-expanded={isFilterOpen}
                  aria-haspopup="dialog"
                  aria-label={activeFilterCount > 0 ? `Filter ${activeFilterCount}` : 'Filter'}
                >
                  <BezentIcon name="filter" size={16} />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="bezent-filter-badge">{activeFilterCount}</span>
                  )}
                  <BezentIcon name="chevronDown" size={14} />
                </button>

                {isFilterOpen && (
                  <div className="bezent-filter-popover" role="dialog" aria-label="Filters">
                    <div className="bezent-filter-popover__header">
                      <span className="bezent-filter-popover__title">Filters</span>
                    </div>

                    {/* STATUS Group - Mutually exclusive single-select radios */}
                    <div className="bezent-filter-group">
                      <span className="bezent-filter-group__label" id="filter-status-label">
                        STATUS
                      </span>
                      <div
                        className="bezent-filter-radio-group"
                        role="radiogroup"
                        aria-labelledby="filter-status-label"
                      >
                        {[
                          { value: 'all', label: 'All' },
                          { value: 'active', label: 'Active' },
                          { value: 'inactive', label: 'Inactive' },
                        ].map((opt) => (
                          <label key={opt.value} className="bezent-filter-radio-item">
                            <input
                              type="radio"
                              name="company-filter-status"
                              value={opt.value}
                              checked={draftStatus === opt.value}
                              onChange={() => setDraftStatus(opt.value)}
                              className="bezent-filter-radio-input"
                            />
                            <span className="bezent-filter-radio-text">{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* LOCATION Group - Accessible Select Dropdown */}
                    <div className="bezent-filter-group">
                      <span className="bezent-filter-group__label" id="filter-location-label">
                        LOCATION
                      </span>
                      <Select
                        size="sm"
                        width="full"
                        value={draftLocation}
                        onChange={(e) => setDraftLocation(e.target.value)}
                        options={[
                          { value: 'all', label: 'All locations' },
                          ...availableLocations.map((loc) => ({ value: loc, label: loc })),
                        ]}
                        aria-labelledby="filter-location-label"
                      />
                    </div>

                    {/* APPLICATIONS Group - Multi-Select Checkboxes */}
                    {availableApplications.length > 0 && (
                      <div className="bezent-filter-group">
                        <span className="bezent-filter-group__label" id="filter-apps-label">
                          APPLICATIONS
                        </span>
                        <div
                          className="bezent-filter-checkbox-group"
                          role="group"
                          aria-labelledby="filter-apps-label"
                        >
                          {availableApplications.map((app) => (
                            <Checkbox
                              key={app.key}
                              id={`filter-app-${app.key}`}
                              size="sm"
                              label={app.label}
                              checked={draftApps.includes(app.key)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setDraftApps((prev) => [...prev, app.key]);
                                } else {
                                  setDraftApps((prev) => prev.filter((k) => k !== app.key));
                                }
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Popover Footer */}
                    <div className="bezent-filter-popover__footer">
                      <button
                        type="button"
                        className="bezent-filter-popover__clear"
                        onClick={handleClearDraftFilters}
                      >
                        Clear all
                      </button>
                      <Button variant="primary" size="sm" onClick={handleApplyFilters}>
                        Apply
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          }
          right={
            <Inline gap="sm" align="center">
              <Select
                size="md"
                width="auto"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CompanySortBy)}
                options={SORT_OPTIONS}
                aria-label="Sort companies"
              />

              <div className="bezent-view-toggle" role="group" aria-label="Companies view layout">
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
              </div>
            </Inline>
          }
        />

        {/* 4. ACTIVE FILTER CHIPS ROW */}
        {activeFilters.length > 0 && (
          <div className="bezent-active-filters-row" aria-label="Active filters">
            <span className="bezent-active-filters-label">Active filters:</span>
            {activeFilters.map((f) => (
              <span key={f.key} className="bezent-active-filter-pill">
                <span>{f.label}</span>
                <button
                  type="button"
                  className="bezent-active-filter-pill__close"
                  onClick={f.onRemove}
                  aria-label={`Remove ${f.label} filter`}
                >
                  &times;
                </button>
              </span>
            ))}
            <button
              type="button"
              className="bezent-active-filters-clear"
              onClick={handleClearAllFilters}
            >
              Clear all
            </button>
          </div>
        )}

        {/* 5. COMPANIES GRID / TABLE */}
        {isLoading ? (
          viewMode === 'grid' ? (
            <Grid columns={3} gap="md" aria-label="Loading companies">
              {Array.from({ length: 6 }, (_, i) => (
                <CompanyCardSkeleton key={`company-skeleton-${i}`} />
              ))}
            </Grid>
          ) : (
            <Table hoverable aria-label="Companies">
              {companiesTableHead}
              <TableSkeleton
                rows={6}
                columns={TABLE_COLUMN_COUNT}
                label="Loading tenant companies…"
              />
            </Table>
          )
        ) : companies.length === 0 ? (
          viewMode === 'list' ? (
            <Table hoverable aria-label="Companies">
              {companiesTableHead}
              <TableBody>
                <TableRow>
                  <TableCell colSpan={TABLE_COLUMN_COUNT}>
                    {renderNoCompaniesEmptyState(true)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          ) : (
            renderNoCompaniesEmptyState(false)
          )
        ) : filteredCompanies.length === 0 ? (
          viewMode === 'list' ? (
            <Table hoverable aria-label="Companies">
              {companiesTableHead}
              <TableBody>
                <TableRow>
                  <TableCell colSpan={TABLE_COLUMN_COUNT}>
                    {renderNoMatchEmptyState(true)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          ) : (
            renderNoMatchEmptyState(false)
          )
        ) : viewMode === 'grid' ? (
          <Grid columns={3} gap="md">
            {sortedCompanies.map((company, index) => {
              const initials = getCompanyInitials(company.name);
              const colorVariant = getCompanyColorVariant(company.name, index);
              const isActive = company.status?.toLowerCase() === 'active';
              const locationStr = company.location || company.country;
              const formattedDate = formatDate(company.createdAt);
              const hasAppBadges =
                Array.isArray(company.enabledModules) && company.enabledModules.length > 0;
              const legalName = company.legalName?.trim();
              const showLegalName =
                Boolean(legalName) &&
                legalName!.toLowerCase() !== company.name.trim().toLowerCase();
              const industryLabel =
                company.industry?.trim() || company.organizationType?.trim() || '—';
              const adminsCount = company.adminsCount ?? 0;
              const enabledAppsCount = company.enabledModules?.length ?? 0;

              return (
                <Card
                  key={company.id}
                  variant="default"
                  padding="md"
                  hoverable
                  role="button"
                  tabIndex={0}
                  onClick={() => handleCompanyClick(company.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleCompanyClick(company.id);
                    }
                  }}
                  aria-label={`View ${company.name}`}
                >
                  <Stack gap="sm">
                    {/* Identity header */}
                    <div className="bezent-company-card__header">
                      <svg
                        className="bezent-company-card__backdrop"
                        viewBox="0 0 220 120"
                        fill="none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient
                            id={`coSkyBeam-${company.id}`}
                            x1="20"
                            y1="110"
                            x2="210"
                            y2="10"
                            gradientUnits="userSpaceOnUse"
                          >
                            <stop offset="0%" stopColor="#dbeafe" stopOpacity="0" />
                            <stop offset="55%" stopColor="#dbeafe" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#bfdbfe" stopOpacity="0.55" />
                          </linearGradient>
                          <linearGradient
                            id={`coBldgFront-${company.id}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stopColor="#eff6ff" />
                            <stop offset="100%" stopColor="#dbeafe" />
                          </linearGradient>
                          <linearGradient
                            id={`coBldgSide-${company.id}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.75" />
                            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.55" />
                          </linearGradient>
                        </defs>
                        {/* Soft diagonal sky wash */}
                        <path
                          d="M30 116 L145 0 H220 V116 Z"
                          fill={`url(#coSkyBeam-${company.id})`}
                        />
                        {/* Distant small left building */}
                        <polygon points="48,96 66,90 66,116 48,116" fill="#eff6ff" opacity="0.7" />
                        <polygon points="66,90 78,95 78,116 66,116" fill="#bfdbfe" opacity="0.55" />
                        {/* Mid-left building */}
                        <polygon
                          points="82,72 104,64 104,116 82,116"
                          fill={`url(#coBldgFront-${company.id})`}
                        />
                        <polygon
                          points="104,64 118,70 118,116 104,116"
                          fill={`url(#coBldgSide-${company.id})`}
                          opacity="0.6"
                        />
                        <rect
                          x="87"
                          y="77"
                          width="5"
                          height="6"
                          rx="0.5"
                          fill="#93c5fd"
                          opacity="0.55"
                        />
                        <rect
                          x="95"
                          y="75"
                          width="5"
                          height="6"
                          rx="0.5"
                          fill="#93c5fd"
                          opacity="0.55"
                        />
                        <rect
                          x="87"
                          y="88"
                          width="5"
                          height="6"
                          rx="0.5"
                          fill="#93c5fd"
                          opacity="0.55"
                        />
                        <rect
                          x="95"
                          y="86"
                          width="5"
                          height="6"
                          rx="0.5"
                          fill="#93c5fd"
                          opacity="0.55"
                        />
                        {/* Right background tower */}
                        <polygon
                          points="168,58 190,50 190,116 168,116"
                          fill={`url(#coBldgFront-${company.id})`}
                          opacity="0.85"
                        />
                        <polygon
                          points="190,50 205,56 205,116 190,116"
                          fill={`url(#coBldgSide-${company.id})`}
                          opacity="0.45"
                        />
                        {/* Main foreground hero building */}
                        <polygon
                          points="122,42 150,30 150,116 122,116"
                          fill={`url(#coBldgFront-${company.id})`}
                        />
                        <polygon
                          points="150,30 170,38 170,116 150,116"
                          fill={`url(#coBldgSide-${company.id})`}
                        />
                        {/* Rooftop penthouse */}
                        <polygon points="127,36 150,26 150,30 127,40" fill="#bfdbfe" />
                        <polygon
                          points="150,26 166,33 166,37 150,30"
                          fill="#60a5fa"
                          opacity="0.7"
                        />
                        {/* Hero front windows */}
                        <rect
                          x="128"
                          y="48"
                          width="8"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        <rect
                          x="139"
                          y="44"
                          width="6"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        <rect
                          x="128"
                          y="63"
                          width="8"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        <rect
                          x="139"
                          y="59"
                          width="6"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        <rect
                          x="128"
                          y="78"
                          width="8"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        <rect
                          x="139"
                          y="74"
                          width="6"
                          height="9"
                          rx="1"
                          fill="#93c5fd"
                          opacity="0.7"
                        />
                        {/* Hero side windows */}
                        <rect
                          x="155"
                          y="46"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        <rect
                          x="162"
                          y="49"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        <rect
                          x="155"
                          y="60"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        <rect
                          x="162"
                          y="63"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        <rect
                          x="155"
                          y="74"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        <rect
                          x="162"
                          y="77"
                          width="4"
                          height="8"
                          rx="0.8"
                          fill="#3b82f6"
                          opacity="0.35"
                        />
                        {/* Front annex block */}
                        <polygon points="158,92 178,84 178,116 158,116" fill="#dbeafe" />
                        <polygon
                          points="178,84 198,92 198,116 178,116"
                          fill="#60a5fa"
                          opacity="0.65"
                        />
                        {/* Subtle greenery & ground line */}
                        <circle cx="77" cy="113" r="4" fill="#99f6e4" opacity="0.75" />
                        <circle cx="82" cy="114" r="3" fill="#5eead4" opacity="0.65" />
                        <circle cx="204" cy="112" r="5" fill="#99f6e4" opacity="0.75" />
                        <circle cx="210" cy="113" r="3.5" fill="#5eead4" opacity="0.65" />
                        <line
                          x1="36"
                          y1="116"
                          x2="218"
                          y2="116"
                          stroke="#bfdbfe"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                      <Avatar
                        initials={initials}
                        color={colorVariant}
                        size="lg"
                        shape="square"
                        src={company.logoUrl ?? undefined}
                        alt={`${company.name} logo`}
                      />
                      <div className="bezent-company-card__info">
                        <h3 className="bezent-company-card__title" title={company.name}>
                          {company.name}
                        </h3>
                        {showLegalName && (
                          <p className="bezent-company-card__legal-name" title={legalName}>
                            {legalName}
                          </p>
                        )}
                        {company.code && (
                          <div className="bezent-company-card__code-row">
                            <span className="bezent-company-card__code">{company.code}</span>
                            <button
                              type="button"
                              className="bezent-company-card__copy-btn"
                              onClick={(e) => handleCopyCode(e, company.id, company.code!)}
                              aria-label={`Copy ${company.code}`}
                              title={
                                copiedCodeId === company.id ? 'Copied' : `Copy ${company.code}`
                              }
                            >
                              <BezentIcon
                                name={copiedCodeId === company.id ? 'check' : 'copy'}
                                size={13}
                              />
                            </button>
                          </div>
                        )}
                        <div className="bezent-company-card__status-row">
                          <Badge variant={isActive ? 'success' : 'neutral'} size="sm" showDot>
                            {isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <Divider />

                    {/* 2x2 metadata grid with circular icon badges */}
                    <div className="bezent-company-card__meta-grid">
                      <div className="bezent-company-card__meta-cell">
                        <span className="bezent-company-card__meta-icon" aria-hidden="true">
                          <BezentIcon name="location" size={16} />
                        </span>
                        <div className="bezent-company-card__meta-text">
                          <span className="bezent-company-card__meta-label">Location</span>
                          <span className="bezent-company-card__meta-value">
                            {locationStr || '—'}
                          </span>
                        </div>
                      </div>

                      <div className="bezent-company-card__meta-cell">
                        <span className="bezent-company-card__meta-icon" aria-hidden="true">
                          <BezentIcon name="accounts" size={16} />
                        </span>
                        <div className="bezent-company-card__meta-text">
                          <span className="bezent-company-card__meta-label">Industry</span>
                          <span className="bezent-company-card__meta-value">{industryLabel}</span>
                        </div>
                      </div>

                      <div className="bezent-company-card__meta-cell">
                        <span className="bezent-company-card__meta-icon" aria-hidden="true">
                          <BezentIcon name="employees" size={16} />
                        </span>
                        <div className="bezent-company-card__meta-text">
                          <span className="bezent-company-card__meta-label">Administrators</span>
                          <span className="bezent-company-card__meta-value">
                            {adminsCount} {adminsCount === 1 ? 'Admin' : 'Admins'}
                          </span>
                        </div>
                      </div>

                      <div className="bezent-company-card__meta-cell">
                        <span className="bezent-company-card__meta-icon" aria-hidden="true">
                          <BezentIcon name="calendar" size={16} />
                        </span>
                        <div className="bezent-company-card__meta-text">
                          <span className="bezent-company-card__meta-label">Created On</span>
                          <span className="bezent-company-card__meta-value">
                            {formattedDate || '—'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Divider />

                    {/* Enabled Applications */}
                    <div className="bezent-company-card__apps-section">
                      <div className="bezent-company-card__apps-header">
                        <span className="bezent-company-card__apps-heading">
                          Enabled Applications
                        </span>
                        {hasAppBadges && (
                          <Badge variant="info" size="sm">
                            {enabledAppsCount}{' '}
                            {enabledAppsCount === 1 ? 'application' : 'applications'}
                          </Badge>
                        )}
                      </div>
                      <div className="bezent-company-card__apps-list">
                        {hasAppBadges ? (
                          <Inline gap="xs" wrap>
                            {company.enabledModules?.includes('hrms') && (
                              <Badge variant="info" size="sm">
                                <BezentIcon name="employees" size={12} />
                                <span>HRMS</span>
                              </Badge>
                            )}
                            {company.enabledModules?.includes('crm') && (
                              <Badge variant="success" size="sm">
                                <BezentIcon name="accounts" size={12} />
                                <span>CRM</span>
                              </Badge>
                            )}
                            {company.enabledModules?.includes('project_management') && (
                              <Badge variant="warning" size="sm">
                                <BezentIcon name="work" size={12} />
                                <span>PM</span>
                              </Badge>
                            )}
                          </Inline>
                        ) : (
                          <span className="bezent-company-card__no-apps">
                            No applications enabled
                          </span>
                        )}
                      </div>
                    </div>

                    <Divider />

                    {/* Footer: quick-jump links + primary CTA */}
                    <div className="bezent-company-card__actions-footer">
                      <div className="bezent-company-card__quick-links">
                        <button
                          type="button"
                          className="bezent-company-card__quick-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickNav(company.id, 'access');
                          }}
                        >
                          <BezentIcon name="lock" size={13} />
                          <span>Access</span>
                        </button>
                        <span className="bezent-company-card__quick-divider" aria-hidden="true" />
                        <button
                          type="button"
                          className="bezent-company-card__quick-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickNav(company.id, 'applications');
                          }}
                        >
                          <BezentIcon name="apps" size={13} />
                          <span>Apps</span>
                        </button>
                        <span className="bezent-company-card__quick-divider" aria-hidden="true" />
                        <button
                          type="button"
                          className="bezent-company-card__quick-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickNav(company.id, 'organization/structure');
                          }}
                        >
                          <BezentIcon name="organization" size={13} />
                          <span>Org Structure</span>
                        </button>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCompanyClick(company.id);
                        }}
                        rightIcon={<BezentIcon name="arrowRight" size={13} />}
                      >
                        Open Workspace
                      </Button>
                    </div>
                  </Stack>
                </Card>
              );
            })}
          </Grid>
        ) : (
          <Table hoverable aria-label="Companies">
            {companiesTableHead}
            <TableBody>
              {sortedCompanies.map((company, index) => {
                const initials = getCompanyInitials(company.name);
                const colorVariant = getCompanyColorVariant(company.name, index);
                const isActive = company.status?.toLowerCase() === 'active';
                const locationStr = company.location || company.country;
                const formattedDate = formatDate(company.createdAt);
                const hasAppBadges =
                  Array.isArray(company.enabledModules) && company.enabledModules.length > 0;

                return (
                  <TableRow key={company.id}>
                    <TableCell>
                      <div className="bezent-table-cell--avatar-meta">
                        <Avatar
                          initials={initials}
                          color={colorVariant}
                          size="sm"
                          src={company.logoUrl ?? undefined}
                          alt={`${company.name} logo`}
                        />
                        <div className="bezent-table-meta-group">
                          <button
                            type="button"
                            className="bezent-table-meta-title"
                            onClick={() => handleCompanyClick(company.id)}
                            aria-label={`Open workspace for ${company.name}`}
                          >
                            {company.name}
                          </button>
                          {company.code && (
                            <span className="bezent-table-meta-subtitle">{company.code}</span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{locationStr || '—'}</TableCell>
                    <TableCell>
                      {hasAppBadges ? (
                        <Inline gap="xs" wrap>
                          {company.enabledModules?.includes('hrms') && (
                            <Badge variant="info" size="sm">
                              HRMS
                            </Badge>
                          )}
                          {company.enabledModules?.includes('crm') && (
                            <Badge variant="success" size="sm">
                              CRM
                            </Badge>
                          )}
                          {company.enabledModules?.includes('project_management') && (
                            <Badge variant="warning" size="sm">
                              PM
                            </Badge>
                          )}
                        </Inline>
                      ) : (
                        <span className="bezent-company-card__no-apps">
                          No applications enabled
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{company.adminsCount ?? 0}</TableCell>
                    <TableCell>
                      <Badge variant={isActive ? 'success' : 'neutral'} size="sm" showDot>
                        {isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell>{formattedDate || '—'}</TableCell>
                    <TableCell align="right" className="bezent-table-col--actions">
                      <Button
                        variant="text"
                        size="sm"
                        onClick={() => handleCompanyClick(company.id)}
                        rightIcon={<BezentIcon name="arrowRight" size={13} />}
                      >
                        Open Workspace
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Stack>

      <Modal
        isOpen={Boolean(createdCompanyModal)}
        onClose={handleCloseCreatedModal}
        size="sm"
        title={
          createdCompanyModal ? (
            <div className="bezent-created-modal__header">
              <div className="bezent-created-modal__icon" aria-hidden="true">
                <BezentIcon name="checkCircle" size={22} />
              </div>
              <div className="bezent-created-modal__title-group">
                <div className="bezent-created-modal__title-row">
                  <span>Company Created</span>
                  <Badge variant="success" size="sm" showDot>
                    Active
                  </Badge>
                </div>
                <p className="bezent-created-modal__subtitle">
                  <strong>{createdCompanyModal.name}</strong> ({createdCompanyModal.code}) is ready
                  to use.
                </p>
              </div>
            </div>
          ) : undefined
        }
        footer={
          createdCompanyModal ? (
            <Inline gap="sm" justify="end">
              <Button variant="secondary" size="sm" onClick={handleCloseCreatedModal}>
                Stay on Companies
              </Button>
              <Button
                variant="primary"
                size="sm"
                rightIcon={<BezentIcon name="arrowRight" size={14} />}
                onClick={() => {
                  const companyId = createdCompanyModal.id;
                  handleCloseCreatedModal();
                  handleCompanyClick(companyId);
                }}
              >
                Open Workspace
              </Button>
            </Inline>
          ) : undefined
        }
      >
        {createdCompanyModal && (
          <Stack gap="md">
            {createdCompanyModal.warning && (
              <Alert variant="warning">{createdCompanyModal.warning}</Alert>
            )}
            <div className="bezent-created-modal__details">
              <div className="bezent-created-modal__details-title">Setup Details</div>
              <div className="bezent-created-modal__grid">
                <div>
                  <div className="bezent-created-modal__label">Legal Name</div>
                  <div className="bezent-created-modal__value">
                    {createdCompanyModal.legalName || '—'}
                  </div>
                </div>
                <div>
                  <div className="bezent-created-modal__label">Industry</div>
                  <div className="bezent-created-modal__value">
                    {createdCompanyModal.industry || '—'}
                  </div>
                </div>
                <div>
                  <div className="bezent-created-modal__label">Location</div>
                  <div className="bezent-created-modal__value">
                    {[createdCompanyModal.city, createdCompanyModal.country]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </div>
                </div>
                <div>
                  <div className="bezent-created-modal__label">Applications</div>
                  <div className="bezent-created-modal__apps">
                    {createdCompanyModal.enabledModules &&
                    createdCompanyModal.enabledModules.length > 0 ? (
                      createdCompanyModal.enabledModules.map((mod) => (
                        <Badge
                          key={mod}
                          variant={mod === 'hrms' ? 'info' : mod === 'crm' ? 'success' : 'warning'}
                          size="sm"
                        >
                          {mod === 'project_management' ? 'PM' : mod.toUpperCase()}
                        </Badge>
                      ))
                    ) : (
                      <span className="bezent-created-modal__value">None</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Stack>
        )}
      </Modal>
    </Page>
  );
}
