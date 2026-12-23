import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../../../platform/toast';
import {
  Actions,
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Grid,
  IconButton,
  Inline,
  Input,
  Label,
  Modal,
  Page,
  PageHeader,
  ProgressBar,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
  Toolbar,
  type BadgeVariant,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { WorkforceInfoPopover } from '../../components/WorkforceInfoPopover';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import { employmentTypeLabel, getAvatarColor } from '../../employees/model/employeeModel';
import {
  DEFAULT_ONBOARDING_COLUMNS,
  exportNewHiresExcel,
  fetchOnboardingColumns,
  fetchOrganizationMasters,
  fetchNewHiresPaginated,
  saveOnboardingColumns,
  transitionCaseStage,
  type OrganizationMasters,
  type OnboardingCaseItem,
  type OnboardingTableColumnConfig,
  type StageCounts,
  type OnboardingStage,
} from '../api/onboardingApi';
import {
  OnboardingFilterPanel,
  type OnboardingFilterState,
  EMPTY_ONBOARDING_FILTER_STATE,
  countActiveOnboardingFilters,
} from '../components/OnboardingFilterPanel';
import { OnboardingBulkImportModal } from '../components/OnboardingBulkImportModal';
import { OnboardingColumnsPopover } from '../components/OnboardingColumnsPopover';
import { OnboardingDetailsModal, OnboardingEditModal } from '../components/OnboardingModals';
import { fetchStageConfigs } from '../../settings/api/onboardingSettingsApi';
import type { OnboardingStageConfig } from '../../settings/types/settings';

const ONBOARDING_COLUMNS_STORAGE_KEY = 'bezent_onboarding_table_columns';

function loadCachedColumns(): OnboardingTableColumnConfig[] {
  try {
    const raw = localStorage.getItem(ONBOARDING_COLUMNS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_ONBOARDING_COLUMNS];
    const parsed = JSON.parse(raw) as OnboardingTableColumnConfig[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...DEFAULT_ONBOARDING_COLUMNS];
    const byKey = new Map(parsed.map((c) => [c.key, c]));
    const merged: OnboardingTableColumnConfig[] = DEFAULT_ONBOARDING_COLUMNS.map((def) => {
      const saved = byKey.get(def.key);
      return saved
        ? { ...def, visible: saved.visible, order: saved.order, width: saved.width }
        : def;
    });
    for (const saved of parsed) {
      if (saved.kind === 'custom' && !merged.some((m) => m.key === saved.key)) {
        merged.push(saved);
      }
    }
    return merged.sort((a, b) => a.order - b.order);
  } catch {
    return [...DEFAULT_ONBOARDING_COLUMNS];
  }
}

interface OnboardingPageProps {
  title?: string;
  onAddNewHire?: () => void;
}

export function OnboardingPage({ title = 'Onboarding', onAddNewHire }: OnboardingPageProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [masters, setMasters] = useState<OrganizationMasters | null>(null);
  const [stageConfigs, setStageConfigs] = useState<OnboardingStageConfig[]>([]);
  const [cases, setCases] = useState<OnboardingCaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Transition Modal State
  const [transitioningCase, setTransitioningCase] = useState<OnboardingCaseItem | null>(null);
  const [targetStageKey, setTargetStageKey] = useState<string>('');
  const [transitionNotes, setTransitionNotes] = useState<string>('');
  const [transitioning, setTransitioning] = useState<boolean>(false);
  const [transitionError, setTransitionError] = useState<string | null>(null);

  // View mode switcher: list vs grid (matching Employee Directory)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);

  // Customizable table columns (default + custom)
  const [isColumnsOpen, setIsColumnsOpen] = useState(false);
  const [tableColumns, setTableColumns] =
    useState<OnboardingTableColumnConfig[]>(loadCachedColumns);
  const visibleColumns = useMemo(
    () => [...tableColumns].filter((c) => c.visible).sort((a, b) => a.order - b.order),
    [tableColumns],
  );

  // Modals: Details, Edit, Bulk Import
  const [detailsCase, setDetailsCase] = useState<OnboardingCaseItem | null>(null);
  const [editingCase, setEditingCase] = useState<OnboardingCaseItem | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Sorting
  const [sortColumn, setSortColumn] = useState<string>('newHire');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Filters & Search
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedFilters, setAppliedFilters] = useState<OnboardingFilterState>(
    EMPTY_ONBOARDING_FILTER_STATE,
  );
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Close menus when clicking outside
  useEffect(() => {
    const handleDocumentClick = () => setActiveActionMenuId(null);
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  const toggleMenu = (id: string) => {
    setActiveActionMenuId((prev) => (prev === id ? null : id));
  };

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const appliedCount = countActiveOnboardingFilters(appliedFilters);
  const hasActiveFilters = appliedCount > 0 || searchQuery !== '';

  // Pagination State
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [counts, setCounts] = useState<StageCounts>({
    all: 0,
    preboarding: 0,
    documents: 0,
    completed: 0,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mastersData, res, configs] = await Promise.all([
        fetchOrganizationMasters().catch(() => null),
        fetchNewHiresPaginated({
          page,
          pageSize,
          stage: activeTab === 'withdrawn' ? 'all' : activeTab,
          search: searchQuery,
          departmentId: appliedFilters.departmentId || undefined,
          departmentIds:
            appliedFilters.departmentIds.length > 0 ? appliedFilters.departmentIds : undefined,
          locationId: appliedFilters.locationId || undefined,
          locationIds:
            appliedFilters.locationIds.length > 0 ? appliedFilters.locationIds : undefined,
          employmentType: appliedFilters.employmentType || undefined,
          status: activeTab === 'withdrawn' ? 'withdrawn' : appliedFilters.status || undefined,
          joiningDateFrom: appliedFilters.joiningDateFrom || undefined,
          joiningDateTo: appliedFilters.joiningDateTo || undefined,
          assignedHr: appliedFilters.assignedHr || undefined,
        }),
        fetchStageConfigs().catch(() => []),
      ]);
      if (mastersData) {
        setMasters(mastersData);
      }
      if (configs && configs.length > 0) {
        setStageConfigs(configs);
      }
      setCases(res.data);
      setTotalItems(res.pagination.totalItems);
      setTotalPages(res.pagination.totalPages);
      setCounts(res.counts);

      if (res.pagination.totalPages > 0 && page > res.pagination.totalPages) {
        setPage(res.pagination.totalPages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load onboarding data');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, activeTab, searchQuery, appliedFilters]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    fetchOnboardingColumns()
      .then((cols) => {
        if (cancelled || !Array.isArray(cols) || cols.length === 0) return;
        setTableColumns(cols);
        try {
          localStorage.setItem(ONBOARDING_COLUMNS_STORAGE_KEY, JSON.stringify(cols));
        } catch {
          // ignore storage quota errors
        }
      })
      .catch(() => {
        // fallback to cached/default columns
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleApplyColumns = async (nextColumns: OnboardingTableColumnConfig[]) => {
    setTableColumns(nextColumns);
    try {
      localStorage.setItem(ONBOARDING_COLUMNS_STORAGE_KEY, JSON.stringify(nextColumns));
    } catch {
      // ignore storage quota errors
    }
    try {
      const saved = await saveOnboardingColumns(nextColumns);
      setTableColumns(saved);
      try {
        localStorage.setItem(ONBOARDING_COLUMNS_STORAGE_KEY, JSON.stringify(saved));
      } catch {
        // ignore storage quota errors
      }
      toast.success('Table columns updated.');
      setIsColumnsOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save column preferences');
    }
  };

  const handleTabChange = (newTabId: string) => {
    setActiveTab(newTabId);
    setPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setAppliedFilters(EMPTY_ONBOARDING_FILTER_STATE);
    setPage(1);
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setPage(1);
  };

  // Navigate directly to standalone Employee Registration wizard
  const handleAddNewHire = () => {
    if (onAddNewHire) {
      onAddNewHire();
    } else {
      navigate('/hrms/workforce/onboarding/registration?from=onboarding');
    }
  };

  const handleRowAction = (item: OnboardingCaseItem) => {
    navigate(`/hrms/workforce/onboarding/registration/${item.id}?from=onboarding`, {
      state: { caseId: item.id, newHire: item, from: 'onboarding' },
    });
  };

  const openTransitionModal = (item: OnboardingCaseItem) => {
    setTransitioningCase(item);
    setTransitionNotes('');
    setTransitionError(null);
    const available = stageConfigs.filter((s) => s.isActive && s.stageKey !== item.stage);
    setTargetStageKey(available[0]?.stageKey || '');
  };

  const closeTransitionModal = () => {
    setTransitioningCase(null);
    setTransitionError(null);
  };

  const handleConfirmTransition = async () => {
    if (!transitioningCase || !targetStageKey) return;
    setTransitioning(true);
    setTransitionError(null);
    try {
      await transitionCaseStage(transitioningCase.id, {
        toStage: targetStageKey,
        notes: transitionNotes.trim() || undefined,
        version: transitioningCase.version ?? 1,
      });
      toast.success(`Stage transition succeeded for ${transitioningCase.fullName}.`);
      closeTransitionModal();
      await loadData();
    } catch (err) {
      setTransitionError(err instanceof Error ? err.message : 'Failed to transition stage');
    } finally {
      setTransitioning(false);
    }
  };

  const targetStageOptions = useMemo(() => {
    if (!transitioningCase) return [];
    return stageConfigs
      .filter((s) => s.isActive && s.stageKey !== transitioningCase.stage)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((s) => ({
        value: s.stageKey,
        label: `${s.name}${s.isRequired ? ' (Required)' : ' (Optional)'}`,
      }));
  }, [stageConfigs, transitioningCase]);

  const getInitials = (name: string): string => {
    const parts = name.trim().split(/\s+/);
    const first = parts[0];
    const second = parts[1];
    if (parts.length >= 2 && first && second && first[0] && second[0]) {
      return `${first[0]}${second[0]}`.toUpperCase();
    }
    return (parts[0]?.[0] || 'U').toUpperCase();
  };

  const formatDate = (dateStr: string | null | undefined): string => {
    if (!dateStr || dateStr.startsWith('1970-01-01') || dateStr === '0000-00-00') return '—';
    try {
      const date = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`);
      if (isNaN(date.getTime()) || date.getUTCFullYear() <= 1970) return '—';
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    } catch {
      return '—';
    }
  };

  const sortedCases = useMemo(() => {
    if (!sortColumn) return cases;
    return [...cases].sort((a, b) => {
      let valA = '';
      let valB = '';
      if (sortColumn === 'newHire') {
        valA = a.fullName || '';
        valB = b.fullName || '';
      } else if (sortColumn === 'department') {
        valA = a.departmentName || '';
        valB = b.departmentName || '';
      } else if (sortColumn === 'location') {
        valA = a.locationName || '';
        valB = b.locationName || '';
      } else if (sortColumn === 'workLocation') {
        valA = a.locationName || '';
        valB = b.locationName || '';
      } else if (sortColumn === 'employment' || sortColumn === 'employmentType') {
        valA = a.employmentType || '';
        valB = b.employmentType || '';
      } else if (sortColumn === 'joiningDate') {
        valA = a.joiningDate || '';
        valB = b.joiningDate || '';
      } else if (sortColumn === 'assignedHr') {
        valA = a.assignedHrName || '';
        valB = b.assignedHrName || '';
      } else if (sortColumn === 'progress') {
        return sortDirection === 'asc'
          ? (a.progress?.percentage ?? 0) - (b.progress?.percentage ?? 0)
          : (b.progress?.percentage ?? 0) - (a.progress?.percentage ?? 0);
      } else if (sortColumn === 'status' || sortColumn === 'stage') {
        valA = a.stage || '';
        valB = b.stage || '';
      } else if (sortColumn.startsWith('custom_')) {
        const customA =
          a.draftPayload &&
          typeof a.draftPayload.customColumns === 'object' &&
          a.draftPayload.customColumns !== null
            ? (a.draftPayload.customColumns as Record<string, unknown>)[sortColumn]
            : '';
        const customB =
          b.draftPayload &&
          typeof b.draftPayload.customColumns === 'object' &&
          b.draftPayload.customColumns !== null
            ? (b.draftPayload.customColumns as Record<string, unknown>)[sortColumn]
            : '';
        valA = String(customA ?? '');
        valB = String(customB ?? '');
      }
      const cmp = valA.localeCompare(valB);
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [cases, sortColumn, sortDirection]);

  const handleExportCsv = async () => {
    try {
      const { blob, fileName } = await exportNewHiresExcel({
        stage: activeTab === 'withdrawn' ? 'all' : activeTab,
        search: searchQuery,
        departmentId: appliedFilters.departmentId || undefined,
        departmentIds:
          appliedFilters.departmentIds.length > 0 ? appliedFilters.departmentIds : undefined,
        locationId: appliedFilters.locationId || undefined,
        locationIds: appliedFilters.locationIds.length > 0 ? appliedFilters.locationIds : undefined,
        employmentType: appliedFilters.employmentType || undefined,
        status: activeTab === 'withdrawn' ? 'withdrawn' : appliedFilters.status || undefined,
        joiningDateFrom: appliedFilters.joiningDateFrom || undefined,
        joiningDateTo: appliedFilters.joiningDateTo || undefined,
        assignedHr: appliedFilters.assignedHr || undefined,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Onboarding Excel report downloaded.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to export onboarding report');
    }
  };

  const renderSortHeader = (column: string, label: string) => {
    const isActive = sortColumn === column;
    const arrow = isActive ? (sortDirection === 'asc' ? '↑' : '↓') : '↑';
    const ariaSort = isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';

    return (
      <TableHeaderCell key={column} aria-sort={ariaSort}>
        <button
          type="button"
          className={`bezent-table-th-sortable ${isActive ? 'bezent-table-th-sortable--active' : ''}`}
          onClick={() => handleSort(column)}
          aria-label={`Sort by ${label} ${isActive && sortDirection === 'asc' ? 'descending' : 'ascending'}`}
        >
          <span>{label}</span>
          <span
            className={`bezent-table-sort-arrow ${isActive ? 'bezent-table-sort-arrow--active' : ''}`}
            aria-hidden="true"
          >
            {arrow}
          </span>
        </button>
      </TableHeaderCell>
    );
  };

  const getStageBadgeProps = (
    stage: OnboardingStage,
    status: string,
  ): { label: string; variant: BadgeVariant } => {
    if (status === 'withdrawn') {
      return { label: 'Withdrawn', variant: 'danger' };
    }
    const cfg = stageConfigs.find((s) => s.stageKey === stage);
    const label = cfg?.name ?? stage.charAt(0).toUpperCase() + stage.slice(1);
    if (cfg?.isTerminal || stage === 'completed') {
      return { label, variant: 'success' };
    }
    if (stage === 'preboarding') {
      return { label, variant: 'info' };
    }
    if (stage === 'documents') {
      return { label, variant: 'warning' };
    }
    return { label, variant: 'neutral' };
  };

  const tabItems = useMemo(() => {
    const withdrawnTab = { id: 'withdrawn', label: 'Withdrawn', count: counts.withdrawn ?? 0 };
    if (stageConfigs.length > 0) {
      const activeConfigs = stageConfigs
        .filter((s) => s.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder);
      return [
        { id: 'all', label: 'All', count: counts.all },
        ...activeConfigs.map((s) => ({
          id: s.stageKey,
          label: s.name,
          count: counts[s.stageKey] ?? 0,
        })),
        withdrawnTab,
      ];
    }
    return [
      { id: 'all', label: 'All', count: counts.all },
      { id: 'preboarding', label: 'Preboarding', count: counts.preboarding },
      { id: 'documents', label: 'Documents', count: counts.documents },
      { id: 'induction', label: 'Induction & Orientation', count: counts.induction ?? 0 },
      { id: 'completed', label: 'Completed', count: counts.completed },
      withdrawnTab,
    ];
  }, [stageConfigs, counts]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 1) return [1];
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (page <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (page >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', page - 1, page, page + 1, '...', totalPages];
  }, [page, totalPages]);

  const resultRangeText = useMemo(() => {
    if (totalItems === 0) return 'Showing 0 of 0 new hires';
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, totalItems);
    return `Showing ${start}–${end} of ${totalItems} new hires`;
  }, [page, pageSize, totalItems]);

  const inProgressCount = useMemo(() => {
    if (stageConfigs.length > 0) {
      return stageConfigs
        .filter((s) => s.isActive && !s.isTerminal && s.stageKey !== 'completed')
        .reduce((sum, s) => sum + (counts[s.stageKey] ?? 0), 0);
    }
    return (counts.preboarding ?? 0) + (counts.documents ?? 0);
  }, [stageConfigs, counts]);

  const totalNewHiresCount = counts.all ?? 0;
  const completedOnboardingCount = counts.completed ?? 0;
  const withdrawnOnboardingCount = counts.withdrawn ?? 0;
  const inProgressOnboardingCount = Math.max(
    0,
    totalNewHiresCount - completedOnboardingCount - withdrawnOnboardingCount,
  );

  return (
    <Page maxWidth="full" gap="lg">
      <div className="employees-directory-page onboarding-directory-page">
        <Stack gap="lg">
          {/* 1. Page Header */}
          <PageHeader
            title={
              <div className="bezent-wf-title-row">
                <h1 className="bezent-page-header__title">{title}</h1>
                <WorkforceInfoPopover
                  label={title}
                  tooltip="Manage new hires from pre-joining through employee creation."
                />
              </div>
            }
          />
          <span className="sr-only" hidden>
            Manage new hires from pre-joining through employee creation.
          </span>

          {/* 2. Onboarding KPI Summary Strip (matching Job Openings KPI design) */}
          <RequestStatStrip
            ariaLabel="Onboarding key metrics"
            stats={[
              {
                label: 'Total New Hires',
                value: totalNewHiresCount,
                tone: 'neutral',
                hint: 'All unique onboarding records including withdrawn',
              },
              {
                label: 'Onboarding in Progress',
                value: inProgressOnboardingCount,
                tone: 'info',
                hint: 'Pre-boarding, Document Collection, and Induction & Orientation',
              },
              {
                label: 'Completed Onboarding',
                value: completedOnboardingCount,
                tone: 'success',
                hint: 'Candidates who completed all mandatory onboarding requirements',
              },
              {
                label: 'Withdrawn',
                value: withdrawnOnboardingCount,
                tone: 'danger',
                hint: 'Candidates whose onboarding process was discontinued',
              },
            ]}
          />

          {error && (
            <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
              {error}
            </Alert>
          )}

          {/* Search & Action Toolbar with Status Filter Tabs */}
          <Toolbar
            left={
              <Inline align="center" gap="sm">
                {/* Compact Search Bar with Icon */}
                <div className="bezent-search-bar">
                  <BezentIcon name="search" size={16} color="var(--text-secondary, #64748b)" />
                  <input
                    type="search"
                    placeholder="Search by name, email, department..."
                    value={searchQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    className="bezent-search-bar__input"
                    aria-label="Search by name, email, department..."
                  />
                </div>

                {/* Filter Toggle Button (Icon-only) */}
                <div className="bezent-filter-anchor">
                  <IconButton
                    label={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
                    variant={appliedCount > 0 || isFilterPanelOpen ? 'solid' : 'ghost'}
                    active={isFilterPanelOpen || appliedCount > 0}
                    tooltipDirection="down"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsFilterPanelOpen((prev) => !prev);
                    }}
                    aria-expanded={isFilterPanelOpen}
                    aria-label={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
                    className={appliedCount > 0 ? 'bezent-btn--filters-active' : ''}
                  >
                    <BezentIcon name="filter" size={16} />
                    {appliedCount > 0 && (
                      <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                        {appliedCount}
                      </span>
                    )}
                  </IconButton>
                  <OnboardingFilterPanel
                    isOpen={isFilterPanelOpen}
                    onClose={() => setIsFilterPanelOpen(false)}
                    appliedFilters={appliedFilters}
                    onApply={(newFilters) => {
                      setAppliedFilters(newFilters);
                      setPage(1);
                    }}
                    masters={masters}
                  />
                </div>

                {/* Reset Button (Icon-only) */}
                <IconButton
                  label="Reset filters"
                  variant="ghost"
                  tooltipDirection="down"
                  onClick={handleResetFilters}
                  disabled={!hasActiveFilters}
                  aria-label="Reset filters"
                >
                  <BezentIcon name="reset" size={16} />
                </IconButton>

                {/* View Mode Toggle: List vs Grid */}
                <div
                  className="bezent-view-toggle"
                  role="group"
                  aria-label="New hires view layout switcher"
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
              </Inline>
            }
            right={
              <Inline align="center" gap="xs">
                <span className="bezent-records-text" hidden>
                  {`${totalItems} New Hires`}
                </span>
                <div className="onb-col-anchor">
                  <IconButton
                    label="Manage Columns"
                    variant={isColumnsOpen ? 'solid' : 'ghost'}
                    tooltipDirection="down"
                    onClick={() => setIsColumnsOpen((prev) => !prev)}
                    aria-expanded={isColumnsOpen}
                    aria-label="Customize table columns"
                  >
                    <BezentIcon name="settings" size={16} />
                  </IconButton>
                  <OnboardingColumnsPopover
                    isOpen={isColumnsOpen}
                    columns={tableColumns}
                    onClose={() => setIsColumnsOpen(false)}
                    onApply={(nextCols) => {
                      void handleApplyColumns(nextCols);
                    }}
                  />
                </div>
                <IconButton
                  label="Export"
                  variant="ghost"
                  tooltipDirection="down"
                  onClick={() => {
                    void handleExportCsv();
                  }}
                >
                  <BezentIcon name="export" size={18} />
                </IconButton>
                <IconButton
                  label="Bulk Import"
                  variant="ghost"
                  tooltipDirection="down"
                  onClick={() => setIsImportOpen(true)}
                >
                  <BezentIcon name="upload" size={18} />
                </IconButton>
                <IconButton
                  label="Add New Hire"
                  variant="solid"
                  tooltipDirection="down"
                  onClick={handleAddNewHire}
                >
                  <BezentIcon name="plusSign" size={18} />
                </IconButton>
              </Inline>
            }
          />

          {/* Dedicated Onboarding Stage Tabs Row */}
          <div className="onb-tabs-row">
            <div
              className="bezent-filter-tabs"
              role="tablist"
              aria-label="Filter new hires by stage"
            >
              {tabItems.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`bezent-filter-tab ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className="bezent-filter-tab-count">{tab.count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Filter Chips (rendered below toolbar without pushing down table when empty) */}
          {appliedCount > 0 && (
            <div className="bezent-active-chips-strip">
              {appliedFilters.departmentId && (
                <span className="bezent-active-filter-chip">
                  <span>{`Department: ${masters?.departments.find((d) => d.id === appliedFilters.departmentId)?.name ?? appliedFilters.departmentId}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove department filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({
                        ...prev,
                        departmentId: '',
                        departmentIds: [],
                      }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              {appliedFilters.locationId && (
                <span className="bezent-active-filter-chip">
                  <span>{`Location: ${masters?.locations.find((l) => l.id === appliedFilters.locationId)?.name ?? appliedFilters.locationId}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove location filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({
                        ...prev,
                        locationId: '',
                        locationIds: [],
                      }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              {appliedFilters.employmentType && (
                <span className="bezent-active-filter-chip">
                  <span>{`Employment: ${appliedFilters.employmentType.replace('_', ' ')}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove employment type filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({ ...prev, employmentType: '' }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              {appliedFilters.status && (
                <span className="bezent-active-filter-chip">
                  <span>{`Status: ${appliedFilters.status.charAt(0).toUpperCase() + appliedFilters.status.slice(1)}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove status filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({ ...prev, status: '' }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              {(appliedFilters.joiningDateFrom || appliedFilters.joiningDateTo) && (
                <span className="bezent-active-filter-chip">
                  <span>{`Joined: ${appliedFilters.joiningDateFrom || 'Start'} to ${appliedFilters.joiningDateTo || 'Present'}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove join date filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({
                        ...prev,
                        joiningDateFrom: '',
                        joiningDateTo: '',
                      }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              {appliedFilters.assignedHr && (
                <span className="bezent-active-filter-chip">
                  <span>{`Assigned HR: ${appliedFilters.assignedHr}`}</span>
                  <button
                    type="button"
                    className="bezent-active-filter-chip__remove"
                    aria-label="Remove assigned HR filter"
                    onClick={() => {
                      setAppliedFilters((prev) => ({ ...prev, assignedHr: '' }));
                      setPage(1);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}

              <button
                type="button"
                className="bezent-active-chips__clear-all"
                onClick={() => {
                  setAppliedFilters(EMPTY_ONBOARDING_FILTER_STATE);
                  setPage(1);
                }}
              >
                Clear all
              </button>
            </div>
          )}

          {/* 4. Table / Content States */}
          {loading ? (
            <div className="bezent-table-card">
              <Table hoverable aria-label="New Hires">
                <TableHead>
                  <TableRow>
                    {visibleColumns.map((col) => (
                      <TableHeaderCell
                        key={col.key}
                        className={col.key === 'actions' ? 'bezent-table-col--actions' : undefined}
                      >
                        {col.label}
                      </TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableSkeleton
                  rows={8}
                  columns={visibleColumns.length}
                  label="Loading new hire records…"
                />
              </Table>
            </div>
          ) : cases.length === 0 ? (
            <EmptyState
              variant="onboarding"
              title={
                searchQuery || activeTab !== 'all' ? 'No matching new hires' : 'No New Hires Found'
              }
              description={
                searchQuery || activeTab !== 'all'
                  ? 'No candidate records match your current filter criteria. Try adjusting your search or tab filter.'
                  : 'Get started by creating your first onboarding case for a new hire.'
              }
              primaryAction={
                !searchQuery && activeTab === 'all'
                  ? {
                      label: 'Add New Hire',
                      onClick: handleAddNewHire,
                    }
                  : undefined
              }
            />
          ) : (
            <>
              {viewMode === 'grid' ? (
                <Grid columns={3} gap="md" aria-label="New Hires Grid View">
                  {sortedCases.map((item) => {
                    const isMenuOpen = activeActionMenuId === item.id;
                    const avatarColor = getAvatarColor(item.id || item.fullName);
                    const initials = getInitials(item.fullName);
                    const badgeInfo = getStageBadgeProps(item.stage, item.status);
                    const isCompleted = item.stage === 'completed';

                    return (
                      <Card
                        key={item.id}
                        variant="default"
                        padding="md"
                        hoverable
                        onClick={() => handleRowAction(item)}
                      >
                        <CardBody>
                          <Stack gap="sm">
                            {/* Top: Avatar + Name & Email + Context Action */}
                            <Inline justify="between" align="start">
                              <Inline align="center" gap="sm">
                                <Avatar
                                  initials={initials}
                                  size="md"
                                  color={avatarColor}
                                  alt={item.fullName}
                                />
                                <Stack gap="none">
                                  <span className="bezent-table-meta-title">{item.fullName}</span>
                                  <span
                                    className="bezent-table-meta-subtitle"
                                    title={
                                      item.email && !/^stage\.test\./i.test(item.email)
                                        ? item.email
                                        : undefined
                                    }
                                  >
                                    {item.email && !/^stage\.test\./i.test(item.email)
                                      ? item.email
                                      : '—'}
                                  </span>
                                </Stack>
                              </Inline>
                              <div className="bezent-table-row-actions">
                                <IconButton
                                  label={
                                    isCompleted
                                      ? 'View Profile'
                                      : item.stage === 'preboarding'
                                        ? 'Start Registration'
                                        : 'Continue Registration'
                                  }
                                  variant="ghost"
                                  tooltipDirection="left"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRowAction(item);
                                  }}
                                  aria-label={
                                    isCompleted
                                      ? `View profile of ${item.fullName}`
                                      : `${item.stage === 'preboarding' ? 'Start' : 'Continue'} registration for ${item.fullName}`
                                  }
                                >
                                  <BezentIcon name={isCompleted ? 'eye' : 'edit'} size={16} />
                                </IconButton>
                                {!isCompleted && item.status === 'active' && (
                                  <IconButton
                                    label="Transition Stage"
                                    variant="ghost"
                                    tooltipDirection="left"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openTransitionModal(item);
                                    }}
                                    aria-label={`Transition stage for ${item.fullName}`}
                                  >
                                    <BezentIcon name="arrowRight" size={16} />
                                  </IconButton>
                                )}
                              </div>
                            </Inline>

                            {/* Middle: Designation & Department */}
                            <Stack gap="none">
                              <span className="bezent-table-meta-title">
                                {item.designationName || 'New Hire'}
                              </span>
                              <span className="bezent-table-meta-subtitle">
                                {item.departmentName || '—'}
                              </span>
                            </Stack>

                            {/* Location & Progress */}
                            <Inline justify="between" align="center">
                              <span className="bezent-table-meta-subtitle">
                                {item.assignedHrName
                                  ? `HR: ${item.assignedHrName}`
                                  : 'HR: Unassigned'}
                              </span>
                              <Badge variant="neutral" size="sm">
                                {`${item.progress?.percentage ?? 0}%`}
                              </Badge>
                            </Inline>

                            {/* Footer: Stage Badge + Joined Date */}
                            <Inline justify="between" align="center">
                              <span
                                className={`bezent-status-pill bezent-status-pill--${badgeInfo.variant} bezent-status-pill--sm`}
                              >
                                <span className="bezent-status-pill__dot" aria-hidden="true" />
                                <span className="bezent-status-pill__label">{badgeInfo.label}</span>
                              </span>
                              <span className="bezent-table-meta-dim">
                                {formatDate(item.joiningDate)}
                              </span>
                            </Inline>
                          </Stack>
                        </CardBody>
                      </Card>
                    );
                  })}
                </Grid>
              ) : (
                <div className="bezent-table-card">
                  <Table hoverable aria-label="New Hires">
                    <colgroup>
                      {visibleColumns.map((col) => (
                        <col key={col.key} width={col.width ? `${col.width}px` : undefined} />
                      ))}
                    </colgroup>
                    <TableHead>
                      <TableRow>
                        {visibleColumns.map((col) =>
                          col.key === 'actions' ? (
                            <TableHeaderCell key="actions" className="bezent-table-col--actions">
                              {col.label}
                            </TableHeaderCell>
                          ) : (
                            renderSortHeader(
                              col.key,
                              col.key === 'newHire' && totalItems !== undefined
                                ? `${col.label} (${totalItems})`
                                : col.label,
                            )
                          ),
                        )}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {sortedCases.map((item) => {
                        const isMenuOpen = activeActionMenuId === item.id;
                        const avatarColor = getAvatarColor(item.id || item.fullName);
                        const initials = getInitials(item.fullName);
                        const badgeInfo = getStageBadgeProps(item.stage, item.status);
                        const isCompleted = item.stage === 'completed';
                        const pct = item.progress?.percentage ?? 0;
                        const pendingAlerts =
                          (item.progress?.pendingDocumentsCount ?? 0) +
                          (item.progress?.overdueTasksCount ?? 0);

                        return (
                          <TableRow key={item.id} className={isMenuOpen ? 'is-menu-open' : ''}>
                            {visibleColumns.map((col) => {
                              if (col.key === 'newHire') {
                                return (
                                  <TableCell key={col.key}>
                                    <div className="bezent-table-cell--avatar-meta">
                                      <Avatar
                                        initials={initials}
                                        color={avatarColor}
                                        size="md"
                                        alt={item.fullName}
                                      />
                                      <div className="bezent-table-meta-group">
                                        <button
                                          type="button"
                                          className="bezent-table-meta-title"
                                          onClick={() => setDetailsCase(item)}
                                          aria-label={`View onboarding details for ${item.fullName}`}
                                        >
                                          {item.fullName}
                                        </button>
                                        <span
                                          className="bezent-table-meta-subtitle"
                                          title={
                                            item.email && !/^stage\.test\./i.test(item.email)
                                              ? item.email
                                              : undefined
                                          }
                                        >
                                          {item.candidateCode && (
                                            <span className="onb-id-badge">
                                              {item.candidateCode}
                                            </span>
                                          )}
                                          {item.email && !/^stage\.test\./i.test(item.email)
                                            ? item.email
                                            : '—'}
                                        </span>
                                      </div>
                                    </div>
                                  </TableCell>
                                );
                              }
                              if (col.key === 'department') {
                                return (
                                  <TableCell key={col.key}>{item.departmentName || '—'}</TableCell>
                                );
                              }
                              if (col.key === 'location' || col.key === 'workLocation') {
                                return (
                                  <TableCell key={col.key}>{item.locationName || '—'}</TableCell>
                                );
                              }
                              if (col.key === 'employment' || col.key === 'employmentType') {
                                return (
                                  <TableCell key={col.key}>
                                    {employmentTypeLabel(item.employmentType) || '—'}
                                  </TableCell>
                                );
                              }
                              if (col.key === 'joiningDate') {
                                return (
                                  <TableCell key={col.key}>
                                    {formatDate(item.joiningDate)}
                                  </TableCell>
                                );
                              }
                              if (col.key === 'stage') {
                                return (
                                  <TableCell key={col.key}>
                                    <span
                                      className={`bezent-status-pill bezent-status-pill--${badgeInfo.variant} bezent-status-pill--sm`}
                                    >
                                      <span
                                        className="bezent-status-pill__dot"
                                        aria-hidden="true"
                                      />
                                      <span className="bezent-status-pill__label">
                                        {badgeInfo.label}
                                      </span>
                                    </span>
                                  </TableCell>
                                );
                              }
                              if (col.key === 'progress') {
                                return (
                                  <TableCell key={col.key}>
                                    <div
                                      className="onb-progress-wrap"
                                      title={
                                        pendingAlerts > 0
                                          ? `${item.progress?.pendingDocumentsCount ?? 0} pending doc(s), ${item.progress?.overdueTasksCount ?? 0} overdue task(s)`
                                          : `${pct}% complete`
                                      }
                                    >
                                      <div className="onb-progress-top">
                                        <span>{`${pct}%`}</span>
                                        {pendingAlerts > 0 && (
                                          <Badge variant="warning" size="sm">
                                            {`${pendingAlerts} due`}
                                          </Badge>
                                        )}
                                      </div>
                                      <ProgressBar
                                        value={pct}
                                        size="sm"
                                        variant={pct === 100 ? 'success' : 'primary'}
                                      />
                                    </div>
                                  </TableCell>
                                );
                              }
                              if (col.key === 'assignedHr') {
                                return (
                                  <TableCell key={col.key}>
                                    {item.assignedHrName || 'Unassigned'}
                                  </TableCell>
                                );
                              }
                              if (col.key === 'actions') {
                                return (
                                  <TableCell key={col.key} className="bezent-table-col--actions">
                                    <div className="bezent-table-row-actions">
                                      <IconButton
                                        label={isCompleted ? 'View Details' : 'View / Continue'}
                                        variant="ghost"
                                        tooltipDirection="left"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDetailsCase(item);
                                        }}
                                        aria-label={`View or continue onboarding for ${item.fullName}`}
                                      >
                                        <BezentIcon name="eye" size={16} />
                                      </IconButton>
                                      <IconButton
                                        label="Edit Details"
                                        variant="ghost"
                                        tooltipDirection="left"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingCase(item);
                                        }}
                                        aria-label={`Edit onboarding details for ${item.fullName}`}
                                      >
                                        <BezentIcon name="edit" size={16} />
                                      </IconButton>
                                      {!isCompleted && item.status === 'active' && (
                                        <IconButton
                                          label="Transition Stage"
                                          variant="ghost"
                                          tooltipDirection="left"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openTransitionModal(item);
                                          }}
                                          aria-label={`Transition stage for ${item.fullName}`}
                                        >
                                          <BezentIcon name="arrowRight" size={16} />
                                        </IconButton>
                                      )}
                                    </div>
                                  </TableCell>
                                );
                              }

                              const customMap =
                                item.draftPayload &&
                                typeof item.draftPayload.customColumns === 'object' &&
                                item.draftPayload.customColumns !== null
                                  ? (item.draftPayload.customColumns as Record<string, unknown>)
                                  : {};
                              const rawVal = customMap[col.key];
                              const defaultStr =
                                col.defaultValue !== undefined && col.defaultValue !== null
                                  ? String(col.defaultValue)
                                  : '';
                              let displayVal = '—';
                              if (col.dataType === 'checkbox') {
                                if (
                                  rawVal === true ||
                                  (rawVal === undefined &&
                                    (col.defaultValue === true || col.defaultValue === 'true'))
                                ) {
                                  displayVal = 'Yes';
                                } else if (
                                  rawVal === false ||
                                  col.defaultValue === false ||
                                  col.defaultValue === 'false'
                                ) {
                                  displayVal = 'No';
                                }
                              } else if (col.dataType === 'date') {
                                const dateStr =
                                  rawVal !== undefined &&
                                  rawVal !== null &&
                                  String(rawVal).trim() !== ''
                                    ? String(rawVal)
                                    : defaultStr;
                                displayVal = dateStr ? formatDate(dateStr) : '—';
                              } else {
                                const strVal =
                                  rawVal !== undefined &&
                                  rawVal !== null &&
                                  String(rawVal).trim() !== ''
                                    ? String(rawVal)
                                    : defaultStr;
                                displayVal = strVal || '—';
                              }
                              return <TableCell key={col.key}>{displayVal}</TableCell>;
                            })}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* Pagination Controls */}
              <Toolbar
                align="center"
                left={
                  <span className="bezent-pagination__info" aria-live="polite">
                    {resultRangeText}
                  </span>
                }
                right={
                  <Inline gap="lg" align="center">
                    <Inline gap="xs" align="center">
                      <Label htmlFor="onboarding-page-size" size="sm">
                        Rows per page:
                      </Label>
                      <Select
                        id="onboarding-page-size"
                        size="sm"
                        width="auto"
                        placement="top"
                        value={String(pageSize)}
                        onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                        options={[
                          { value: '25', label: '25' },
                          { value: '50', label: '50' },
                          { value: '100', label: '100' },
                        ]}
                        aria-label="Rows per page"
                      />
                    </Inline>
                    <div className="bezent-pagination">
                      <button
                        type="button"
                        className="bezent-pagination__btn"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        aria-label="Previous page"
                      >
                        ‹
                      </button>
                      {pageNumbers.map((p, idx) =>
                        typeof p === 'number' ? (
                          <button
                            key={p}
                            type="button"
                            className={`bezent-pagination__btn ${p === page ? 'is-active' : ''}`}
                            onClick={() => setPage(p)}
                            aria-current={p === page ? 'page' : undefined}
                          >
                            {p}
                          </button>
                        ) : (
                          <span key={`ellipsis-${idx}`} className="bezent-pagination__ellipsis">
                            …
                          </span>
                        ),
                      )}
                      <button
                        type="button"
                        className="bezent-pagination__btn"
                        disabled={page >= totalPages || totalPages === 0}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        aria-label="Next page"
                      >
                        ›
                      </button>
                    </div>
                  </Inline>
                }
              />
            </>
          )}
        </Stack>
      </div>

      {/* Transition Modal */}
      {transitioningCase && (
        <Modal
          isOpen={Boolean(transitioningCase)}
          onClose={closeTransitionModal}
          title={`Transition Stage: ${transitioningCase.fullName}`}
          description="Move candidate through the dynamic company onboarding workflow."
          size="md"
          footer={
            <Actions align="end" gap="sm">
              <Button
                variant="secondary"
                onClick={closeTransitionModal}
                disabled={transitioning}
                type="button"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleConfirmTransition}
                disabled={transitioning || !targetStageKey}
                type="button"
              >
                {transitioning ? 'Transitioning...' : 'Confirm Transition'}
              </Button>
            </Actions>
          }
        >
          <Stack gap="md">
            {transitionError && <Alert variant="danger">{transitionError}</Alert>}

            <Select
              id="transition-target-stage"
              label="Target Stage *"
              value={targetStageKey}
              onChange={(e) => setTargetStageKey(e.target.value)}
              options={targetStageOptions}
              helperText="Select the stage to transition the candidate to. Required intermediate stages cannot be skipped."
            />

            <Input
              id="transition-notes"
              label="Transition Notes"
              value={transitionNotes}
              maxLength={500}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setTransitionNotes(e.target.value)
              }
              placeholder="Optional notes or audit comments"
            />
          </Stack>
        </Modal>
      )}
      {/* Onboarding Details, Edit & Bulk Import Modals */}
      <OnboardingDetailsModal
        item={detailsCase}
        onClose={() => setDetailsCase(null)}
        onContinueRegistration={handleRowAction}
        onTransitionStage={openTransitionModal}
      />

      <OnboardingEditModal
        item={editingCase}
        masters={masters}
        columns={tableColumns}
        onClose={() => setEditingCase(null)}
        onSaved={() => {
          toast.success('Onboarding details updated.');
          setEditingCase(null);
          void loadData();
        }}
      />

      <OnboardingBulkImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        masters={masters}
        existingEmails={new Set(cases.map((c) => (c.email || '').toLowerCase()).filter(Boolean))}
        onImported={() => {
          toast.success('Bulk onboarding import completed.');
          void loadData();
        }}
      />
    </Page>
  );
}

export default OnboardingPage;
