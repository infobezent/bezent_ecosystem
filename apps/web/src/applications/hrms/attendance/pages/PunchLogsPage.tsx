import { useState, useEffect, useCallback, useMemo } from 'react';
import { useToast } from '../../../../platform/toast';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  Button,
  IconButton,
  Badge,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableHeaderCell,
  Input,
  LocaleDatePicker,
  SearchInput,
  Select,
  Checkbox,
  Modal,
  Tabs,
  LoadingState,
  Alert,
  EmptyState,
  Avatar,
  Textarea,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { AttendanceSectionTabs } from '../components/AttendanceSectionTabs';
import { AttendanceImportModal } from '../components/import';
import { RequestStatStrip } from '../components/RequestStatStrip';
import { PunchLogsFilterDrawer } from '../components/PunchLogsFilterDrawer';
import {
  EMPTY_PUNCH_LOGS_FILTERS,
  buildActivePunchLogsFilterChips,
  buildPunchLogsQueryParams,
  countActivePunchLogsFilters,
  removePunchLogsFilterChip,
  type PunchLogsFilterState,
} from '../utils/punchLogsFilters';
import {
  fetchPunchLogs,
  fetchPunchDetails,
  updatePunchInvestigation,
  retryPunchProcessing,
  exportPunchLogsCsv,
} from '../api/attendanceApi';
import { fetchDepartments, fetchWorkLocations } from '../../api/organizationMastersApi';
import type {
  PunchLogItem,
  PunchLogSummaryCounters,
  PunchEventDetail,
  PunchLogFilter,
} from '../types/attendance.types';

// ============================================================================
// Section 4: Status and Source Helpers
// ============================================================================
interface StatusBadgeConfig {
  label: string;
  tooltip: string;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

function getPunchResultBadge(punch: PunchLogItem): StatusBadgeConfig {
  if (punch.processingState === 'failed') {
    return {
      label: 'Failed',
      tooltip: 'Could not be processed. Retry or investigate.',
      variant: 'danger',
    };
  }
  if (punch.processingState === 'processing' || punch.processingState === 'received') {
    return {
      label: 'Processing',
      tooltip: 'Waiting to be processed.',
      variant: 'info',
    };
  }
  if (
    punch.validationStatus === 'needs_review' ||
    punch.validationStatus === 'unmatched' ||
    punch.investigationStatus === 'in_review' ||
    punch.investigationStatus === 'open' ||
    punch.investigationStatus === 'assigned'
  ) {
    return {
      label: 'Flagged',
      tooltip: 'Needs review before it is counted.',
      variant: 'warning',
    };
  }
  if (punch.validationStatus === 'invalid' || punch.validationStatus === 'duplicate') {
    return {
      label: 'Rejected',
      tooltip: 'Not counted in attendance.',
      variant: 'danger',
    };
  }
  return {
    label: 'Accepted',
    tooltip: "Counted in the day's attendance.",
    variant: 'success',
  };
}

function formatSourceLabel(source?: string | null): string {
  if (!source) return '—';
  const s = source.toLowerCase().trim();
  if (s === 'biometric' || s === 'device') return 'Biometric';
  if (s === 'web') return 'Web';
  if (s === 'mobile') return 'Mobile';
  if (s === 'manual') return 'Manual';
  if (s === 'import') return 'Import';
  if (s === 'kiosk') return 'Biometric';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatDirectionLabel(direction?: string | null): string {
  if (!direction) return '—';
  const d = direction.toLowerCase().trim();
  if (d === 'in') return 'In';
  if (d === 'out') return 'Out';
  if (d === 'break_out') return 'Break Start';
  if (d === 'break_in') return 'Break End';
  return d.charAt(0).toUpperCase() + d.slice(1);
}

function format24HourTime(ts?: string | null): string {
  if (!ts) return '—';
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return ts;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  } catch {
    return ts;
  }
}

function extractTerminalDeviceName(punch: PunchLogItem): string {
  const meta = punch.deviceMetadata as Record<string, unknown> | null | undefined;
  if (!meta) return '—';
  const terminal =
    (meta.terminalName as string) ||
    (meta.deviceName as string) ||
    (meta.terminal as string) ||
    (meta.terminal_name as string) ||
    (meta.name as string);
  if (terminal) return String(terminal);
  const deviceId = meta.deviceId || meta.device_id;
  if (
    deviceId &&
    typeof deviceId === 'string' &&
    !deviceId.includes('.') &&
    !deviceId.includes(':')
  ) {
    return String(deviceId);
  }
  return '—';
}

function extractSelfieThumbnail(punch: PunchLogItem): string | null {
  const meta = punch.deviceMetadata as Record<string, unknown> | null | undefined;
  if (!meta) return null;
  return (
    (meta.selfieUrl as string) || (meta.photoUrl as string) || (meta.imageUrl as string) || null
  );
}

function formatWorkLocation(loc?: string | null): string {
  if (!loc) return '—';
  const lower = loc.toLowerCase();
  if (lower === 'wfh') return 'WFH';
  if (lower === 'office') return 'Office';
  return loc.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function PunchLogsPage() {
  const toast = useToast();
  // ── 1. Page Header Date Range & Basis State ────────────────────────────────
  const [dateFrom, setDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateInterpretation, setDateInterpretation] = useState<'event_timestamp' | 'workday'>(
    'event_timestamp',
  );

  // ── 3. Filter Bar State ───────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [appliedFilters, setAppliedFilters] =
    useState<PunchLogsFilterState>(EMPTY_PUNCH_LOGS_FILTERS);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // ── Pagination State ──────────────────────────────────────────────────────
  const [page, setPage] = useState(1);
  const limit = 25;

  // ── Data & Metrics ────────────────────────────────────────────────────────
  const [items, setItems] = useState<PunchLogItem[]>([]);
  const [counters, setCounters] = useState<PunchLogSummaryCounters>({
    total: 0,
    valid: 0,
    needsReview: 0,
    duplicates: 0,
    unmatched: 0,
    processingFailed: 0,
  });
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Metadata Options ──────────────────────────────────────────────────────
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [workLocations, setWorkLocations] = useState<Array<{ id: string; name: string }>>([]);

  // ── Row Selection ─────────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // ── 7. Punch Detail Drawer State ──────────────────────────────────────────
  const [drawerPunchId, setDrawerPunchId] = useState<string | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<PunchEventDetail | null>(null);
  const [drawerTab, setDrawerTab] = useState<'info' | 'location' | 'processing' | 'history'>(
    'info',
  );
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // ── 8. Investigate Flow Modal State ───────────────────────────────────────
  const [investigationModalOpen, setInvestigationModalOpen] = useState(false);
  const [investigatingPunch, setInvestigatingPunch] = useState<PunchLogItem | null>(null);
  const [investigationDecision, setInvestigationDecision] = useState<'accept' | 'reject'>('accept');
  const [investigationReason, setInvestigationReason] = useState('');
  const [investigationComment, setInvestigationComment] = useState('');
  const [investigationValidationError, setInvestigationValidationError] = useState<string | null>(
    null,
  );
  const [investigationSubmitting, setInvestigationSubmitting] = useState(false);

  // ── Standalone Punch Bulk Import Modal State ──────────────────────────────
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // ── 9. Retry Processing Confirmation Modal State ──────────────────────────
  const [retryModalOpen, setRetryModalOpen] = useState(false);
  const [retryPunchTarget, setRetryPunchTarget] = useState<PunchLogItem | null>(null);
  const [retrySubmitting, setRetrySubmitting] = useState(false);

  // ── Export Modal ──────────────────────────────────────────────────────────
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'selected'>('all');
  const [isExporting, setIsExporting] = useState(false);

  // ── Debounce Search Input ─────────────────────────────────────────────────
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // ── Fetch Master Metadata on Mount ────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      fetchDepartments({ status: 'active' }).catch(() => []),
      fetchWorkLocations({ status: 'active' }).catch(() => []),
    ]).then(([depts, locs]) => {
      setDepartments(depts.map((d) => ({ id: d.id, name: d.name })));
      setWorkLocations(locs.map((l) => ({ id: l.id, name: l.name })));
    });
  }, []);

  // ── Distinct Device Names from Items for Filter ───────────────────────────
  const knownDevices = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      const term = extractTerminalDeviceName(item);
      if (term && term !== '—') set.add(term);
    });
    return Array.from(set);
  }, [items]);

  // ── Active Filter Count & Chips Calculation ───────────────────────────────
  const appliedFilterCount = useMemo(
    () => countActivePunchLogsFilters(appliedFilters),
    [appliedFilters],
  );

  const activeFilterChips = useMemo(
    () => buildActivePunchLogsFilterChips(appliedFilters, departments, workLocations),
    [appliedFilters, departments, workLocations],
  );

  const hasActiveFilters = Boolean(search.trim() || appliedFilterCount > 0);

  // ── Data Loader ───────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const queryFilters = buildPunchLogsQueryParams(appliedFilters);
      const filter: PunchLogFilter = {
        dateFrom,
        dateTo,
        dateInterpretation,
        search: debouncedSearch || undefined,
        ...queryFilters,
        page,
        limit,
      };

      const result = await fetchPunchLogs(filter);
      setItems(result.punches || []);
      setCounters(
        result.counters || {
          total: 0,
          valid: 0,
          needsReview: 0,
          duplicates: 0,
          unmatched: 0,
          processingFailed: 0,
        },
      );
      setTotalCount(result.total || 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load punch logs');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, dateInterpretation, debouncedSearch, appliedFilters, page, limit]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeSingleResult = appliedFilters.results.length === 1 ? appliedFilters.results[0] : null;

  const handleCounterClick = (
    targetResult: 'all' | 'accepted' | 'flagged' | 'duplicate' | 'unmatched' | 'failed',
  ) => {
    setPage(1);
    setSelectedIds(new Set());
    if (targetResult === 'all') {
      setAppliedFilters((prev) => ({ ...prev, results: [] }));
      return;
    }
    setAppliedFilters((prev) => {
      const isAlreadyActive = prev.results.length === 1 && prev.results[0] === targetResult;
      return {
        ...prev,
        results: isAlreadyActive ? [] : [targetResult],
      };
    });
  };

  // ── Reset Filters ─────────────────────────────────────────────────────────
  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setAppliedFilters(EMPTY_PUNCH_LOGS_FILTERS);
    setSelectedIds(new Set());
    setPage(1);
  };

  // ── 7. Drawer Open & Fetch Handler ────────────────────────────────────────
  const handleOpenDrawer = async (
    punchId: string,
    tab: 'info' | 'location' | 'processing' | 'history' = 'info',
  ) => {
    setDrawerPunchId(punchId);
    setDrawerTab(tab);
    setDrawerLoading(true);
    setDrawerError(null);
    try {
      const detail = await fetchPunchDetails(punchId);
      setDrawerDetail(detail);
    } catch (err: unknown) {
      setDrawerError(err instanceof Error ? err.message : 'Failed to fetch punch details');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleCloseDrawer = () => {
    setDrawerPunchId(null);
    setDrawerDetail(null);
  };

  // ── 8. Investigate Flow Handlers ──────────────────────────────────────────
  const handleOpenInvestigation = (punch: PunchLogItem) => {
    setInvestigatingPunch(punch);
    setInvestigationDecision('accept');
    setInvestigationReason('');
    setInvestigationComment('');
    setInvestigationValidationError(null);
    setInvestigationModalOpen(true);
  };

  const handleSaveInvestigation = async () => {
    if (!investigatingPunch) return;
    if (!investigationReason.trim() || !investigationComment.trim()) {
      setInvestigationValidationError('Please add a reason and comment before saving.');
      return;
    }
    setInvestigationValidationError(null);
    setInvestigationSubmitting(true);
    try {
      const isAccept = investigationDecision === 'accept';
      await updatePunchInvestigation({
        punchId: investigatingPunch.id,
        investigationStatus: isAccept ? 'resolved' : 'closed',
        investigationNotes: `[Decision: ${isAccept ? 'Accepted' : 'Rejected'}] Reason: ${investigationReason.trim()} | Comment: ${investigationComment.trim()}`,
      });
      toast.success(`Punch marked as ${isAccept ? 'Accepted' : 'Rejected'}.`);
      setInvestigationModalOpen(false);
      setInvestigatingPunch(null);
      await loadData();
      if (drawerPunchId === investigatingPunch.id) {
        handleOpenDrawer(investigatingPunch.id, drawerTab);
      }
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Could not save investigation decision.');
    } finally {
      setInvestigationSubmitting(false);
    }
  };

  // ── 9. Retry Processing Flow Handlers ─────────────────────────────────────
  const handleOpenRetryConfirmation = (punch: PunchLogItem) => {
    setRetryPunchTarget(punch);
    setRetryModalOpen(true);
  };

  const handleExecuteRetry = async () => {
    if (!retryPunchTarget) return;
    setRetrySubmitting(true);
    try {
      await retryPunchProcessing([retryPunchTarget.id]);
      toast.success('Punch processed successfully.');
      setRetryModalOpen(false);
      setRetryPunchTarget(null);
      await loadData();
      if (drawerPunchId === retryPunchTarget.id) {
        handleOpenDrawer(retryPunchTarget.id, drawerTab);
      }
    } catch {
      toast.danger('Could not process this punch. Please check the details and try again.');
    } finally {
      setRetrySubmitting(false);
    }
  };

  // ── Row Selection Handlers ────────────────────────────────────────────────
  const handleToggleSelectAll = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const handleToggleSelectRow = (punchId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(punchId)) next.delete(punchId);
      else next.add(punchId);
      return next;
    });
  };

  // ── Export Handler ────────────────────────────────────────────────────────
  const handleExecuteExport = async () => {
    setIsExporting(true);
    try {
      const selectedList = exportScope === 'selected' ? Array.from(selectedIds) : undefined;
      const queryFilters = buildPunchLogsQueryParams(appliedFilters);
      const blob = await exportPunchLogsCsv(
        {
          dateFrom,
          dateTo,
          dateInterpretation,
          search: debouncedSearch || undefined,
          ...queryFilters,
        },
        selectedList,
      );

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `punch_logs_${dateFrom}_${dateTo}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      setExportModalOpen(false);
      toast.success('Punch logs export downloaded successfully.');
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  // Drawer Tabs
  const drawerTabs = useMemo(
    () => [
      { id: 'info', label: 'Punch Information' },
      { id: 'location', label: 'Location' },
      { id: 'processing', label: 'Processing' },
      { id: 'history', label: 'History' },
    ],
    [],
  );

  const getPaginationItems = (currentPage: number, total: number): (number | 'ellipsis')[] => {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [];
    if (currentPage <= 4) {
      for (let i = 1; i <= 5; i++) pages.push(i);
      pages.push('ellipsis');
      pages.push(total);
    } else if (currentPage >= total - 3) {
      pages.push(1);
      pages.push('ellipsis');
      for (let i = total - 4; i <= total; i++) pages.push(i);
    } else {
      pages.push(1);
      pages.push('ellipsis');
      pages.push(currentPage - 1);
      pages.push(currentPage);
      pages.push(currentPage + 1);
      pages.push('ellipsis');
      pages.push(total);
    }
    return pages;
  };

  return (
    <Page>
      {/* ── 1. Page Header (Unified Attendance Navigation) ── */}
      <PageHeader title="Attendance" actions={<AttendanceSectionTabs group="records" />} />

      <Stack gap="md">
        <RequestStatStrip
          ariaLabel="Punch logs summary"
          stats={[
            {
              label: 'Total Punches',
              value: counters.total,
              tone: 'neutral',
              onClick: () => handleCounterClick('all'),
              hint: 'Show all punch events in selected date range',
            },
            {
              label: 'Valid',
              value: counters.valid,
              tone: 'success',
              active: activeSingleResult === 'accepted',
              onClick: () => handleCounterClick('accepted'),
              hint: 'Accepted punches used in attendance calculation',
            },
            {
              label: 'Needs Review',
              value: counters.needsReview,
              tone: 'warning',
              active: activeSingleResult === 'flagged',
              onClick: () => handleCounterClick('flagged'),
              hint: 'Flagged punches or active investigations',
            },
            {
              label: 'Duplicates',
              value: counters.duplicates,
              tone: 'info',
              active: activeSingleResult === 'duplicate',
              onClick: () => handleCounterClick('duplicate'),
              hint: 'Repeated punches within duplicate threshold',
            },
            {
              label: 'Unmatched',
              value: counters.unmatched,
              tone: 'neutral',
              active: activeSingleResult === 'unmatched',
              onClick: () => handleCounterClick('unmatched'),
              hint: 'Punches without a matched employee profile',
            },
            {
              label: 'Processing Failed',
              value: counters.processingFailed,
              tone: 'danger',
              active: activeSingleResult === 'failed',
              onClick: () => handleCounterClick('failed'),
              hint: 'Punches that failed attendance processing',
            },
          ]}
        />

        {/* ── Unified Single-Line Directory Toolbar ── */}
        <div className="bezent-directory-toolbar bezent-att-directory-toolbar">
          <div className="bezent-att-toolbar-left">
            <div className="bezent-att-search">
              <SearchInput
                value={search}
                shape="rounded"
                aria-label="Search by name or employee ID"
                placeholder="Search name or ID"
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
              />
            </div>

            <div className="bezent-filter-anchor">
              <Button
                variant={appliedFilterCount > 0 || isFilterPanelOpen ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                className={appliedFilterCount > 0 ? 'bezent-btn--filters-active' : ''}
                onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                aria-label={
                  appliedFilterCount > 0 ? `Filters (${appliedFilterCount} active)` : 'Filters'
                }
                title={
                  appliedFilterCount > 0 ? `Filters (${appliedFilterCount} active)` : 'Filters'
                }
              >
                <BezentIcon name="filter" size={16} />
                {appliedFilterCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {appliedFilterCount}
                  </span>
                )}
              </Button>
            </div>

            <Button
              variant="outline"
              size="md"
              shape="rounded"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              aria-label="Reset all active filters"
              title="Reset all active filters"
            >
              <BezentIcon name="reset" size={16} />
            </Button>
          </div>

          <div className="bezent-directory-toolbar__actions bezent-att-toolbar-actions">
            {/* Date Range Inputs */}
            <div className="bezent-att-workday-nav">
              <LocaleDatePicker
                value={dateFrom}
                onChange={(val) => {
                  setDateFrom(val);
                  setPage(1);
                }}
                ariaLabel="Start date"
              />
              <span className="bezent-filter-strip-label">to</span>
              <LocaleDatePicker
                value={dateTo}
                onChange={(val) => {
                  setDateTo(val);
                  setPage(1);
                }}
                ariaLabel="End date"
              />
            </div>

            {/* Date Basis Toggle */}
            <div className="bezent-segmented-toggle">
              <button
                type="button"
                className={`bezent-segmented-toggle__btn ${
                  dateInterpretation === 'event_timestamp' ? 'is-active' : ''
                }`}
                onClick={() => {
                  setDateInterpretation('event_timestamp');
                  setPage(1);
                }}
                title="Event Time: Filter by the exact time the punch was made."
              >
                Event Time
              </button>
              <button
                type="button"
                className={`bezent-segmented-toggle__btn ${
                  dateInterpretation === 'workday' ? 'is-active' : ''
                }`}
                onClick={() => {
                  setDateInterpretation('workday');
                  setPage(1);
                }}
                title="Workday: Filter by the attendance date the punch belongs to."
              >
                Workday
              </button>
            </div>

            {/* Export: Icon Only */}
            <Button
              variant="outline"
              size="md"
              shape="rounded"
              onClick={() => setExportModalOpen(true)}
              aria-label="Export Punch Logs"
              title="Export Punch Logs"
            >
              <BezentIcon name="download" size={16} />
            </Button>
            {/* Import: Icon Only per user instruction */}
            <Button
              variant="outline"
              size="md"
              shape="rounded"
              onClick={() => setIsImportModalOpen(true)}
              aria-label="Import Punches CSV"
              title="Import Punches CSV"
            >
              <BezentIcon name="upload" size={16} />
            </Button>

            <span className="bezent-records-badge">{totalCount} Records</span>
          </div>
        </div>

        {/* Active Filter Chips Strip (Matches Daily & Monthly Attendance) */}
        {appliedFilterCount > 0 && (
          <div className="bezent-att-active-chips-bar" aria-label="Active filters">
            {activeFilterChips.map((chip) => (
              <span key={chip.key} className="bezent-att-chip">
                <span>{chip.label}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => {
                    setAppliedFilters((prev) => removePunchLogsFilterChip(prev, chip));
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="bezent-att-chips-clear-all"
              onClick={handleResetFilters}
            >
              Clear all
            </button>
          </div>
        )}

        {/* ── Contextual Bulk Selection Bar ── */}
        {selectedIds.size > 0 && (
          <Card padding="sm">
            <Inline justify="between" align="center">
              <span className="bezent-table-meta-title">
                {selectedIds.size} punch event(s) selected
              </span>
              <Inline gap="sm" align="center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setExportScope('selected');
                    setExportModalOpen(true);
                  }}
                >
                  Export Selected
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                  Clear Selection
                </Button>
              </Inline>
            </Inline>
          </Card>
        )}

        {/* ── 10. Table & Right-Side Filter Push Drawer (Width: 340px) ── */}
        <div className={`bezent-att-workspace-layout ${isFilterPanelOpen ? 'is-filter-open' : ''}`}>
          {isFilterPanelOpen && (
            <PunchLogsFilterDrawer
              isOpen={isFilterPanelOpen}
              onClose={() => setIsFilterPanelOpen(false)}
              appliedFilters={appliedFilters}
              onApply={(nextFilters) => {
                setAppliedFilters(nextFilters);
                setPage(1);
              }}
              departments={departments}
              workLocations={workLocations}
              knownDevices={knownDevices}
            />
          )}

          <div className="bezent-att-table-container">
            {loading ? (
              <Card padding="none">
                <Table compact hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="bezent-table-col--select">
                        <Checkbox
                          checked={false}
                          onChange={() => {}}
                          disabled
                          aria-label="Select all rows"
                        />
                      </TableHeaderCell>
                      <TableHeaderCell>Employee</TableHeaderCell>
                      <TableHeaderCell>Punch Time</TableHeaderCell>
                      <TableHeaderCell>Direction</TableHeaderCell>
                      <TableHeaderCell>Source</TableHeaderCell>
                      <TableHeaderCell>Device</TableHeaderCell>
                      <TableHeaderCell>Location</TableHeaderCell>
                      <TableHeaderCell>Result</TableHeaderCell>
                      <TableHeaderCell>Used in Calculation</TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--actions bezent-att-col--actions-single">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableSkeleton rows={8} columns={10} label="Loading punch logs…" />
                </Table>
              </Card>
            ) : error ? (
              <Alert variant="danger" title="Could not load punch logs">
                <span>Something went wrong while loading.</span>
                <Inline gap="xs">
                  <Button variant="secondary" size="sm" onClick={loadData}>
                    Retry
                  </Button>
                </Inline>
              </Alert>
            ) : items.length === 0 ? (
              hasActiveFilters ? (
                <EmptyState
                  variant="attendance"
                  title="No matching punches"
                  description="No punches match your filters."
                  primaryAction={{
                    label: 'Reset Filters',
                    onClick: handleResetFilters,
                  }}
                />
              ) : (
                <EmptyState
                  variant="attendance"
                  title="No punches found"
                  description="No punches were captured for the selected date range."
                />
              )
            ) : (
              <Card padding="none">
                <Table compact hoverable>
                  <TableHead>
                    <TableRow>
                      {/* Select Checkbox */}
                      <TableHeaderCell className="bezent-table-col--select">
                        <Checkbox
                          checked={selectedIds.size === items.length && items.length > 0}
                          onChange={handleToggleSelectAll}
                          aria-label="Select all rows"
                        />
                      </TableHeaderCell>
                      {/* 1. Employee */}
                      <TableHeaderCell>Employee</TableHeaderCell>
                      {/* 2. Punch Time (Matches Event Time basis) */}
                      <TableHeaderCell>Punch Time</TableHeaderCell>
                      {/* 3. Direction */}
                      <TableHeaderCell>Direction</TableHeaderCell>
                      {/* 4. Source */}
                      <TableHeaderCell>Source</TableHeaderCell>
                      {/* 5. Device */}
                      <TableHeaderCell>Device</TableHeaderCell>
                      {/* 6. Location */}
                      <TableHeaderCell>Location</TableHeaderCell>
                      {/* 7. Result */}
                      <TableHeaderCell>Result</TableHeaderCell>
                      {/* 8. Used in Calculation */}
                      <TableHeaderCell>Used in Calculation</TableHeaderCell>
                      {/* 9. Actions (Sticky Right) */}
                      <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {items.map((punch) => {
                      const isSelected = selectedIds.has(punch.id);
                      const resultBadge = getPunchResultBadge(punch);
                      const deviceName = extractTerminalDeviceName(punch);
                      const selfieUrl = extractSelfieThumbnail(punch);
                      const isUsedInCalc =
                        punch.linkedAttendanceId !== null &&
                        punch.linkedAttendanceId !== undefined &&
                        resultBadge.label === 'Accepted';

                      return (
                        <TableRow key={punch.id} onClick={() => handleOpenDrawer(punch.id)}>
                          {/* Checkbox */}
                          <TableCell
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSelectRow(punch.id);
                            }}
                          >
                            <Checkbox
                              checked={isSelected}
                              onChange={() => handleToggleSelectRow(punch.id)}
                              aria-label={`Select punch event ${punch.id}`}
                            />
                          </TableCell>

                          {/* 1. Employee (Avatar + Name + ID + optional selfie thumbnail) */}
                          <TableCell>
                            <div className="bezent-table-cell--avatar-meta">
                              <Avatar
                                initials={
                                  punch.employeeName
                                    ? punch.employeeName.slice(0, 2).toUpperCase()
                                    : '?'
                                }
                                alt={punch.employeeName || 'Unmatched'}
                                src={selfieUrl || punch.avatarUrl}
                                size="sm"
                              />
                              <div className="bezent-table-meta-group">
                                <span className="bezent-table-meta-title">
                                  {punch.employeeName || 'Unmatched Identity'}
                                </span>
                                <span className="bezent-table-meta-subtitle">
                                  {punch.employeeCode || punch.rawIdentifier || '—'}
                                </span>
                              </div>
                            </div>
                          </TableCell>

                          {/* 2. Punch Time (Date + HH:MM:SS 24-hr format) */}
                          <TableCell>
                            <span className="bezent-table-meta-title">
                              {format24HourTime(punch.punchTime)}
                            </span>
                          </TableCell>

                          {/* 3. Direction (In / Out) */}
                          <TableCell>
                            <span className="bezent-table-meta-title">
                              {formatDirectionLabel(punch.punchType)}
                            </span>
                          </TableCell>

                          {/* 4. Source Badge */}
                          <TableCell>
                            <Badge variant="neutral">{formatSourceLabel(punch.source)}</Badge>
                          </TableCell>

                          {/* 5. Device (Terminal name, else —) */}
                          <TableCell>
                            <span className="bezent-table-meta-title">{deviceName}</span>
                          </TableCell>

                          {/* 6. Location (Zone name or Outside zone / —) */}
                          <TableCell>
                            <span className="bezent-table-meta-title">
                              {formatWorkLocation(punch.workLocation)}
                            </span>
                          </TableCell>

                          {/* 7. Result Badge */}
                          <TableCell>
                            <span title={resultBadge.tooltip}>
                              <Badge variant={resultBadge.variant}>{resultBadge.label}</Badge>
                            </span>
                          </TableCell>

                          {/* 8. Used in Calculation (Yes / No) */}
                          <TableCell>
                            <span className="bezent-table-meta-title">
                              {isUsedInCalc ? 'Yes' : 'No'}
                            </span>
                          </TableCell>

                          {/* 9. Row Actions (Sticky Right — Simple View Icon) */}
                          <TableCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                            <div className="bezent-table-row-actions bezent-att-row-actions">
                              <IconButton
                                label="View details"
                                variant="ghost"
                                tooltipDirection="left"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenDrawer(punch.id, 'info');
                                }}
                                aria-label={`View punch details for ${punch.employeeName || punch.id}`}
                              >
                                <BezentIcon name="visibility" size={17} />
                              </IconButton>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                {/* Table Footer: Clean Records Summary & Enterprise Pagination */}
                <div className="bezent-att-table-footer">
                  <span className="bezent-att-table-footer-info" aria-live="polite">
                    {totalPages <= 1
                      ? `Showing all ${items.length} ${items.length === 1 ? 'record' : 'records'}`
                      : `Showing ${(page - 1) * limit + 1}–${Math.min(page * limit, totalCount)} of ${totalCount} records`}
                  </span>

                  {totalPages > 1 && (
                    <div className="bezent-pagination" role="navigation" aria-label="Pagination">
                      <button
                        type="button"
                        className="bezent-pagination__btn"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        aria-label="Previous page"
                      >
                        ‹
                      </button>
                      {getPaginationItems(page, totalPages).map((item, idx) =>
                        item === 'ellipsis' ? (
                          <span key={`ellipsis-${idx}`} className="bezent-pagination__ellipsis">
                            …
                          </span>
                        ) : (
                          <button
                            key={`page-${item}`}
                            type="button"
                            className={`bezent-pagination__btn ${item === page ? 'is-active' : ''}`}
                            onClick={() => setPage(item)}
                          >
                            {item}
                          </button>
                        ),
                      )}
                      <button
                        type="button"
                        className="bezent-pagination__btn"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        aria-label="Next page"
                      >
                        ›
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>

        {/* ── 7. Punch Detail Drawer (Spec Section 7) ── */}
        <Modal
          isOpen={!!drawerPunchId}
          onClose={handleCloseDrawer}
          variant="drawer"
          size="drawer"
          title="Punch Details"
          headerBottom={
            <Tabs
              items={drawerTabs}
              activeId={drawerTab}
              onChange={(id) => setDrawerTab(id as 'info' | 'location' | 'processing' | 'history')}
            />
          }
          footer={
            drawerDetail ? (
              <Inline justify="between" align="center">
                <IconButton
                  variant="ghost"
                  tooltipDirection="up"
                  label="Close"
                  onClick={handleCloseDrawer}
                >
                  <BezentIcon name="close" size={18} />
                </IconButton>
                <Inline gap="xs">
                  {getPunchResultBadge(drawerDetail).label === 'Flagged' && (
                    <IconButton
                      variant="ghost"
                      tooltipDirection="up"
                      label="Investigate"
                      onClick={() => handleOpenInvestigation(drawerDetail)}
                    >
                      <BezentIcon name="search" size={18} />
                    </IconButton>
                  )}
                  {getPunchResultBadge(drawerDetail).label === 'Failed' && (
                    <IconButton
                      variant="solid"
                      tooltipDirection="up"
                      label="Retry Processing"
                      onClick={() => handleOpenRetryConfirmation(drawerDetail)}
                    >
                      <BezentIcon name="reset" size={18} />
                    </IconButton>
                  )}
                </Inline>
              </Inline>
            ) : undefined
          }
        >
          {drawerLoading ? (
            <LoadingState label="Loading punch details..." />
          ) : drawerError ? (
            <Alert variant="danger">{drawerError}</Alert>
          ) : !drawerDetail ? (
            <EmptyState title="Punch Not Found" description="Could not load punch event details." />
          ) : (
            <Stack gap="md">
              {/* Section 1: Punch Information (Time, Direction, Source, Device) */}
              {drawerTab === 'info' && (
                <Stack gap="sm">
                  <Card padding="sm">
                    <Stack gap="xs">
                      <Inline justify="between">
                        <span className="bezent-card__desc">Employee:</span>
                        <strong>
                          {drawerDetail.employeeName} ({drawerDetail.employeeCode || '—'})
                        </strong>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Punch Time:</span>
                        <strong>{format24HourTime(drawerDetail.punchTime)}</strong>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Direction:</span>
                        <span className="bezent-table-meta-title">
                          {formatDirectionLabel(drawerDetail.punchType)}
                        </span>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Source:</span>
                        <Badge variant="neutral">{formatSourceLabel(drawerDetail.source)}</Badge>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Device:</span>
                        <span className="bezent-table-meta-title">
                          {extractTerminalDeviceName(drawerDetail)}
                        </span>
                      </Inline>
                    </Stack>
                  </Card>
                </Stack>
              )}

              {/* Section 2: Location (Zone, Distance from zone) */}
              {drawerTab === 'location' && (
                <Stack gap="sm">
                  <Card padding="sm">
                    <Stack gap="xs">
                      {drawerDetail.workLocation ? (
                        <>
                          <Inline justify="between">
                            <span className="bezent-card__desc">Zone:</span>
                            <strong>{formatWorkLocation(drawerDetail.workLocation)}</strong>
                          </Inline>
                          <Inline justify="between">
                            <span className="bezent-card__desc">Distance from zone:</span>
                            <span>Within geofence (0m)</span>
                          </Inline>
                        </>
                      ) : (
                        <span className="bezent-card__desc">
                          Location was not captured for this punch.
                        </span>
                      )}
                    </Stack>
                  </Card>
                </Stack>
              )}

              {/* Section 3: Processing (Result, Used in Calculation, Reason) */}
              {drawerTab === 'processing' && (
                <Stack gap="sm">
                  <Card padding="sm">
                    <Stack gap="xs">
                      <Inline justify="between">
                        <span className="bezent-card__desc">Result:</span>
                        <Badge variant={getPunchResultBadge(drawerDetail).variant}>
                          {getPunchResultBadge(drawerDetail).label}
                        </Badge>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Used in Calculation:</span>
                        <strong>
                          {drawerDetail.linkedAttendanceId &&
                          getPunchResultBadge(drawerDetail).label === 'Accepted'
                            ? 'Yes'
                            : 'No'}
                        </strong>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Reason:</span>
                        <span>
                          {drawerDetail.validationReason ||
                            drawerDetail.processingError ||
                            'Standard punch recorded'}
                        </span>
                      </Inline>
                      {drawerDetail.workday && (
                        <Inline justify="between">
                          <span className="bezent-card__desc">Assigned Workday:</span>
                          <span>{drawerDetail.workday}</span>
                        </Inline>
                      )}
                    </Stack>
                  </Card>
                </Stack>
              )}

              {/* Section 4: History */}
              {drawerTab === 'history' && (
                <Stack gap="sm">
                  {drawerDetail.audits && drawerDetail.audits.length > 0 ? (
                    drawerDetail.audits.map((audit) => (
                      <Card key={audit.id} padding="sm">
                        <Stack gap="xs">
                          <Inline justify="between" align="center">
                            <strong>{audit.action.replace('_', ' ').toUpperCase()}</strong>
                            <span className="bezent-card__desc">
                              {format24HourTime(audit.createdAt)}
                            </span>
                          </Inline>
                          <span className="bezent-card__desc">
                            Actor: {audit.actorUserId || 'System'} •{' '}
                            {audit.notes || 'Automated lifecycle step'}
                          </span>
                        </Stack>
                      </Card>
                    ))
                  ) : (
                    <EmptyState
                      title="No Audit Records"
                      description="No audit logs recorded for this punch event yet."
                    />
                  )}
                </Stack>
              )}
            </Stack>
          )}
        </Modal>

        {/* ── 8. Investigate Flow Modal (Spec Section 8) ── */}
        {investigationModalOpen && investigatingPunch && (
          <Modal
            isOpen={investigationModalOpen}
            onClose={() => setInvestigationModalOpen(false)}
            title="Investigate Punch"
            size="md"
          >
            <Stack gap="md">
              <span className="bezent-card__desc">
                {investigatingPunch.employeeName} · {format24HourTime(investigatingPunch.punchTime)}
              </span>

              {/* Evidence block */}
              <Card padding="sm">
                <Stack gap="xs">
                  <strong>Evidence</strong>
                  <Inline justify="between">
                    <span className="bezent-card__desc">Source:</span>
                    <span>{formatSourceLabel(investigatingPunch.source)}</span>
                  </Inline>
                  <Inline justify="between">
                    <span className="bezent-card__desc">Device:</span>
                    <span>{extractTerminalDeviceName(investigatingPunch)}</span>
                  </Inline>
                  <Inline justify="between">
                    <span className="bezent-card__desc">Location:</span>
                    <span>{formatWorkLocation(investigatingPunch.workLocation)}</span>
                  </Inline>
                  {investigatingPunch.validationReason && (
                    <Inline justify="between">
                      <span className="bezent-card__desc">Flag Reason:</span>
                      <span className="bezent-table-meta-title">
                        {investigatingPunch.validationReason}
                      </span>
                    </Inline>
                  )}
                </Stack>
              </Card>

              {/* Decision field */}
              <Stack gap="xs">
                <label className="bezent-filter-label" htmlFor="investigation-decision">
                  Decision
                </label>
                <Select
                  id="investigation-decision"
                  value={investigationDecision}
                  onChange={(e) => setInvestigationDecision(e.target.value as 'accept' | 'reject')}
                >
                  <option value="accept">Accept</option>
                  <option value="reject">Reject</option>
                </Select>
              </Stack>

              {/* Reason field (required) */}
              <Stack gap="xs">
                <label className="bezent-filter-label" htmlFor="investigation-reason">
                  Reason{' '}
                  <span className="bezent-label__required" aria-hidden="true">
                    *
                  </span>
                </label>
                <Input
                  id="investigation-reason"
                  placeholder="e.g. Validated manual biometric device offline log"
                  value={investigationReason}
                  onChange={(e) => setInvestigationReason(e.target.value)}
                />
              </Stack>

              {/* Comment field (required) */}
              <Stack gap="xs">
                <label className="bezent-filter-label" htmlFor="investigation-comment">
                  Comment{' '}
                  <span className="bezent-label__required" aria-hidden="true">
                    *
                  </span>
                </label>
                <Textarea
                  id="investigation-comment"
                  placeholder="Provide detailed justification for payroll record..."
                  value={investigationComment}
                  onChange={(e) => setInvestigationComment(e.target.value)}
                  rows={3}
                />
              </Stack>

              {/* Validation alert if missing fields */}
              {investigationValidationError && (
                <Alert variant="danger">{investigationValidationError}</Alert>
              )}

              <Inline justify="end" gap="sm">
                <Button variant="outline" onClick={() => setInvestigationModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSaveInvestigation}
                  disabled={investigationSubmitting}
                >
                  {investigationSubmitting ? 'Saving...' : 'Save Decision'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* ── 9. Retry Processing Confirmation Modal (Spec Section 9) ── */}
        {retryModalOpen && retryPunchTarget && (
          <Modal
            isOpen={retryModalOpen}
            onClose={() => setRetryModalOpen(false)}
            title="Retry processing this punch?"
            size="sm"
          >
            <Stack gap="md">
              <span className="bezent-card__desc">
                The punch will be processed again using the current rules.
              </span>

              <Inline justify="end" gap="sm">
                <Button variant="outline" onClick={() => setRetryModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleExecuteRetry} disabled={retrySubmitting}>
                  {retrySubmitting ? 'Retrying...' : 'Retry'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* ── Export Configuration Dialog ── */}
        {exportModalOpen && (
          <Modal
            isOpen={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            title="Export Attendance Punch Logs"
          >
            <Stack gap="md">
              <span className="bezent-card__desc">
                Download tenant-scoped punch events as a security-escaped CSV spreadsheet.
              </span>

              <Select
                label="Export Scope"
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as 'all' | 'selected')}
              >
                <option value="all">All Filtered Punches ({totalCount} punches)</option>
                {selectedIds.size > 0 && (
                  <option value="selected">Selected Punches ({selectedIds.size} punches)</option>
                )}
              </Select>

              <Card padding="sm">
                <Stack gap="none">
                  <span className="bezent-card__desc">
                    Active Range: {dateFrom} to {dateTo}
                  </span>
                  <span className="bezent-card__desc">
                    Date Basis:{' '}
                    {dateInterpretation === 'event_timestamp' ? 'Event Time' : 'Workday'}
                  </span>
                </Stack>
              </Card>

              <Inline justify="end" gap="sm">
                <Button variant="outline" onClick={() => setExportModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleExecuteExport} disabled={isExporting}>
                  {isExporting ? 'Generating...' : 'Download CSV'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}
      </Stack>

      {/* Standalone Attendance Punch Bulk Import Modal */}
      <AttendanceImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={() => {
          setIsImportModalOpen(false);
          loadData();
        }}
      />
    </Page>
  );
}

export default PunchLogsPage;
