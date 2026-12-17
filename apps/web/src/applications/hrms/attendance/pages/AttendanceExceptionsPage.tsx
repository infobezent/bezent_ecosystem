import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableHeaderCell,
  Button,
  IconButton,
  Select,
  Input,
  SearchInput,
  Checkbox,
  Badge,
  Avatar,
  Modal,
  Tabs,
  Alert,
  LoadingState,
  EmptyState,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  fetchExceptionCases,
  fetchExceptionDetails,
  assignExceptionCase,
  updateExceptionCaseStatus,
  overrideExceptionCaseSeverity,
  verifyAndResolveExceptionCase,
  bulkExceptionCaseAction,
  exportExceptionsCsv,
} from '../api/attendanceApi';
import { RequestStatStrip } from '../components/RequestStatStrip';
import {
  RequestFilterPanel,
  buildRequestFilterChips,
  countActiveRequestFilters,
  type RequestFilterField,
  type RequestFilterValues,
} from '../components/RequestFilterPanel';
import { AttendanceDateRangeControl } from '../components/AttendanceDateRangeControl';
import type {
  AttendanceExceptionCaseItem,
  ExceptionCaseDetail,
  ExceptionSummaryCounters,
  ExceptionFilter,
  ExceptionType,
  ExceptionSeverity,
  ExceptionStatus,
} from '../types/attendance.types';

// Preset date calculations
function getTodayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function getLast7DaysString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 6);
  return d.toISOString().slice(0, 10);
}

function getStartOfMonthString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function formatDate(val?: string | Date | null): string {
  if (!val) return '—';
  const d = typeof val === 'string' ? new Date(val) : val;
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

function formatDateTime(val?: string | Date | null): string {
  if (!val) return '—';
  const d = typeof val === 'string' ? new Date(val) : val;
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const EXCEPTION_SOURCE_LABELS: Record<string, string> = {
  engine: 'Engine',
  biometric: 'Biometric',
  web: 'Web',
  mobile: 'Mobile',
  kiosk: 'Kiosk',
  import: 'Import',
  leave_system: 'Leave',
  od_system: 'On-Duty',
  regularization_system: 'Regularization',
};

function formatTimeOnly(timeStr?: string | null): string {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':');
  if (h === undefined || m === undefined) return timeStr;
  const numH = parseInt(h, 10);
  const ampm = numH >= 12 ? 'PM' : 'AM';
  const formattedH = numH % 12 || 12;
  return `${formattedH}:${m} ${ampm}`;
}

const EXCEPTION_TYPE_LABELS: Record<ExceptionType, string> = {
  missing_in: 'Missing IN',
  missing_out: 'Missing OUT',
  late_arrival: 'Late Arrival',
  early_exit: 'Early Exit',
  insufficient_hours: 'Insufficient Hours',
  shift_mismatch: 'Shift Mismatch',
  duplicate_punch: 'Duplicate Punch',
  unmatched_employee: 'Unmatched Employee',
  invalid_punch: 'Invalid Punch',
  device_sync_failure: 'Device Sync Failure',
  leave_conflict: 'Leave Conflict',
  on_duty_conflict: 'On-Duty Conflict',
  regularization_conflict: 'Regularization Conflict',
};

const EXCEPTION_FILTER_DEFAULTS: RequestFilterValues = {
  status: 'active',
  severity: 'all',
  type: 'all',
  source: 'all',
  assignment: 'all',
  pendingReason: 'all',
  interpretation: 'workday',
};

const EXCEPTION_FILTER_FIELDS: RequestFilterField[] = [
  {
    key: 'status',
    label: 'Status',
    hint: 'Lifecycle',
    options: [
      { value: 'active', label: 'Active cases' },
      { value: 'open', label: 'Open' },
      { value: 'assigned', label: 'Assigned' },
      { value: 'in_review', label: 'In review' },
      { value: 'pending_action', label: 'Pending action' },
      { value: 'resolved', label: 'Resolved' },
      { value: 'closed', label: 'Closed' },
      { value: 'all', label: 'All statuses' },
    ],
  },
  {
    key: 'severity',
    label: 'Severity',
    hint: 'Priority',
    options: [
      { value: 'all', label: 'All severities' },
      { value: 'critical', label: 'Critical' },
      { value: 'high', label: 'High' },
      { value: 'medium', label: 'Medium' },
      { value: 'low', label: 'Low' },
    ],
  },
  {
    key: 'type',
    label: 'Exception Type',
    hint: 'Classification',
    options: [
      { value: 'all', label: 'All types' },
      ...Object.entries(EXCEPTION_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    ],
  },
  {
    key: 'source',
    label: 'Source',
    hint: 'Capture Channel',
    options: [
      { value: 'all', label: 'All sources' },
      { value: 'engine', label: 'Attendance engine' },
      { value: 'biometric', label: 'Biometric device' },
      { value: 'web', label: 'Web punch' },
      { value: 'mobile', label: 'Mobile punch' },
      { value: 'kiosk', label: 'Kiosk' },
      { value: 'import', label: 'Import' },
      { value: 'leave_system', label: 'Leave system' },
      { value: 'od_system', label: 'On-duty system' },
      { value: 'regularization_system', label: 'Regularization' },
    ],
  },
  {
    key: 'assignment',
    label: 'Assignment',
    hint: 'Ownership',
    options: [
      { value: 'all', label: 'All assignments' },
      { value: 'unassigned', label: 'Unassigned only' },
      { value: 'assigned_to_me', label: 'Assigned to me' },
    ],
  },
  {
    key: 'pendingReason',
    label: 'Pending Reason',
    hint: 'Blocker',
    options: [
      { value: 'all', label: 'All reasons' },
      { value: 'Awaiting employee regularization', label: 'Awaiting regularization' },
      { value: 'Awaiting manager approval', label: 'Awaiting approval' },
      { value: 'Awaiting hardware sync', label: 'Awaiting device sync' },
      { value: 'Awaiting employee clarification', label: 'Awaiting clarification' },
    ],
  },
  {
    key: 'interpretation',
    label: 'Date Basis',
    hint: 'Axis',
    options: [
      { value: 'workday', label: 'Attendance workday' },
      { value: 'detected_at', label: 'Detection timestamp' },
    ],
  },
];

export function AttendanceExceptionsPage() {
  const [searchParams] = useSearchParams();

  // Date State
  const initialDateFrom = searchParams.get('dateFrom') || searchParams.get('date') || '';
  const initialDateTo = searchParams.get('dateTo') || searchParams.get('date') || '';
  const urlPreset = searchParams.get('datePreset') as
    'today' | 'yesterday' | 'last7' | 'this_month' | 'all' | 'custom' | null;
  const initialPreset = urlPreset || (initialDateFrom ? 'custom' : 'this_month');

  const [datePreset, setDatePreset] = useState<
    'today' | 'yesterday' | 'last7' | 'this_month' | 'all' | 'custom'
  >(() => initialPreset);
  const [dateFrom, setDateFrom] = useState(() =>
    initialPreset === 'all' ? '' : initialDateFrom || getStartOfMonthString(),
  );
  const [dateTo, setDateTo] = useState(() =>
    initialPreset === 'all' ? '' : initialDateTo || getTodayString(),
  );
  const [dateInterpretation, setDateInterpretation] = useState<'workday' | 'detected_at'>(
    () => (searchParams.get('dateInterpretation') as 'workday' | 'detected_at') || 'workday',
  );

  // Filters State
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || 'active');
  const [severityFilter, setSeverityFilter] = useState(() => searchParams.get('severity') || 'all');
  const [typeFilter, setTypeFilter] = useState(
    () => searchParams.get('type') || searchParams.get('exceptionType') || 'all',
  );
  const [sourceFilter, setSourceFilter] = useState(() => searchParams.get('source') || 'all');
  const [assignmentFilter, setAssignmentFilter] = useState(
    () => searchParams.get('assignment') || 'all',
  );
  const [departmentFilter, setDepartmentFilter] = useState(
    () => searchParams.get('departmentId') || '',
  );
  const [pendingActionReasonFilter, setPendingActionReasonFilter] = useState('all');

  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Sync state when URL searchParams update
  useEffect(() => {
    const pStatus = searchParams.get('status');
    if (pStatus !== null && pStatus !== statusFilter) setStatusFilter(pStatus);

    const pType = searchParams.get('type') || searchParams.get('exceptionType');
    if (pType !== null && pType !== typeFilter) setTypeFilter(pType);

    const pSev = searchParams.get('severity');
    if (pSev !== null && pSev !== severityFilter) {
      setSeverityFilter(pSev);
    }

    const pDatePreset = searchParams.get('datePreset') as
      'today' | 'yesterday' | 'last7' | 'this_month' | 'all' | 'custom' | null;
    if (pDatePreset && pDatePreset !== datePreset) {
      handleDatePresetChange(pDatePreset);
    }
  }, [searchParams]);

  // Pagination & Sorting
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [sortBy] = useState<ExceptionFilter['sortBy']>('severity');
  const [sortOrder] = useState<'asc' | 'desc'>('asc');

  // Data State
  const [items, setItems] = useState<AttendanceExceptionCaseItem[]>([]);
  const [counters, setCounters] = useState<ExceptionSummaryCounters>({
    activeCases: 0,
    critical: 0,
    highPriority: 0,
    unassigned: 0,
    pendingAction: 0,
    resolvedToday: 0,
  });
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selection & Bulk
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Drawer State
  const [drawerCaseId, setDrawerCaseId] = useState<string | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<ExceptionCaseDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'evidence' | 'actions' | 'history'>(
    'overview',
  );

  // Action Modals State
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignTargetCaseIds, setAssignTargetCaseIds] = useState<string[]>([]);
  const [assigneeUser, setAssigneeUser] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);

  const [pendingActionModalOpen, setPendingActionModalOpen] = useState(false);
  const [pendingActionCaseIds, setPendingActionCaseIds] = useState<string[]>([]);
  const [pendingReason, setPendingReason] = useState('Awaiting employee regularization');
  const [pendingAwaitedFrom, setPendingAwaitedFrom] = useState('employee');
  const [pendingNotes, setPendingNotes] = useState('');
  const [isMarkingPending, setIsMarkingPending] = useState(false);

  const [severityModalOpen, setSeverityModalOpen] = useState(false);
  const [severityCaseId, setSeverityCaseId] = useState<string | null>(null);
  const [newSeverity, setNewSeverity] = useState<ExceptionSeverity>('high');
  const [severityReason, setSeverityReason] = useState('');
  const [isOverridingSeverity, setIsOverridingSeverity] = useState(false);
  const [reopenConfirmCaseId, setReopenConfirmCaseId] = useState<string | null>(null);
  const [isReopening, setIsReopening] = useState(false);

  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [resolveCaseId, setResolveCaseId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolveFeedback, setResolveFeedback] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'filtered' | 'selected'>('filtered');
  const [isExporting, setIsExporting] = useState(false);

  // Search Debouncing
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Date Preset Handling
  const handleDatePresetChange = (
    preset: 'today' | 'yesterday' | 'last7' | 'this_month' | 'all' | 'custom',
  ) => {
    setDatePreset(preset);
    setPage(1);
    const today = getTodayString();
    switch (preset) {
      case 'today':
        setDateFrom(today);
        setDateTo(today);
        break;
      case 'yesterday': {
        const y = getYesterdayString();
        setDateFrom(y);
        setDateTo(y);
        break;
      }
      case 'last7':
        setDateFrom(getLast7DaysString());
        setDateTo(today);
        break;
      case 'this_month':
        setDateFrom(getStartOfMonthString());
        setDateTo(today);
        break;
      case 'all':
        setDateFrom('');
        setDateTo('');
        break;
      case 'custom':
        break;
    }
  };

  // Main Data Fetch
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filter: ExceptionFilter = {
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        dateInterpretation,
        status: statusFilter,
        severity: severityFilter === 'all' ? undefined : severityFilter,
        exceptionType: typeFilter === 'all' ? undefined : typeFilter,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        assignment: assignmentFilter === 'all' ? undefined : assignmentFilter,
        departmentId: departmentFilter || undefined,
        pendingActionReason:
          pendingActionReasonFilter === 'all' ? undefined : pendingActionReasonFilter,
        search: debouncedSearch || undefined,
        page,
        limit: pageSize,
        sortBy,
        sortOrder,
      };

      const res = await fetchExceptionCases(filter);
      setItems(res.items);
      setCounters(res.counters);
      setTotalCount(res.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load exception cases');
    } finally {
      setLoading(false);
    }
  }, [
    dateFrom,
    dateTo,
    dateInterpretation,
    statusFilter,
    severityFilter,
    typeFilter,
    sourceFilter,
    assignmentFilter,
    departmentFilter,
    pendingActionReasonFilter,
    debouncedSearch,
    page,
    pageSize,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Drawer Detail Fetch
  const openDrawer = useCallback(async (caseId: string) => {
    setDrawerCaseId(caseId);
    setDrawerLoading(true);
    setDrawerError(null);
    try {
      const detail = await fetchExceptionDetails(caseId);
      setDrawerDetail(detail);
    } catch (err: unknown) {
      setDrawerError(err instanceof Error ? err.message : 'Failed to load case details');
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  const closeDrawer = () => {
    setDrawerCaseId(null);
    setDrawerDetail(null);
  };

  const appliedPanelFilters: RequestFilterValues = {
    status: statusFilter,
    severity: severityFilter,
    type: typeFilter,
    source: sourceFilter,
    assignment: assignmentFilter,
    pendingReason: pendingActionReasonFilter,
    interpretation: dateInterpretation,
  };
  const activeFilterCount = countActiveRequestFilters(
    appliedPanelFilters,
    EXCEPTION_FILTER_DEFAULTS,
  );
  const hasActiveFilters = Boolean(
    search.trim() || activeFilterCount > 0 || departmentFilter || datePreset !== 'this_month',
  );

  const handleApplyPanelFilters = (v: RequestFilterValues) => {
    setStatusFilter(v.status ?? 'active');
    setSeverityFilter(v.severity ?? 'all');
    setTypeFilter(v.type ?? 'all');
    setSourceFilter(v.source ?? 'all');
    setAssignmentFilter(v.assignment ?? 'all');
    setPendingActionReasonFilter(v.pendingReason ?? 'all');
    setDateInterpretation((v.interpretation as 'workday' | 'detected_at') ?? 'workday');
    setPage(1);
  };

  // Reset Filters
  const handleResetFilters = () => {
    handleDatePresetChange('this_month');
    setDateInterpretation('workday');
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('active');
    setSeverityFilter('all');
    setTypeFilter('all');
    setSourceFilter('all');
    setAssignmentFilter('all');
    setDepartmentFilter('');
    setPendingActionReasonFilter('all');
    setPage(1);
    setSelectedIds(new Set());
  };

  // Counter Click Handling
  const handleCounterClick = (
    target: 'active' | 'critical' | 'high' | 'unassigned' | 'pending_action' | 'resolved',
  ) => {
    setPage(1);
    if (target === 'active') {
      setStatusFilter('active');
      setSeverityFilter('all');
      setAssignmentFilter('all');
    } else if (target === 'critical') {
      setStatusFilter('active');
      setSeverityFilter('critical');
    } else if (target === 'high') {
      setStatusFilter('active');
      setSeverityFilter('high');
    } else if (target === 'unassigned') {
      setStatusFilter('active');
      setAssignmentFilter('unassigned');
    } else if (target === 'pending_action') {
      setStatusFilter('pending_action');
    } else if (target === 'resolved') {
      setStatusFilter('resolved');
    }
  };

  // Selection Handling
  const handleToggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  // Workflow Handlers
  const handleExecuteAssign = async () => {
    if (!assignTargetCaseIds.length) return;
    setIsAssigning(true);
    try {
      if (assignTargetCaseIds.length === 1 && assignTargetCaseIds[0]) {
        await assignExceptionCase(assignTargetCaseIds[0], {
          assignedTo: assigneeUser || undefined,
          notes: assignNotes || undefined,
        });
      } else {
        await bulkExceptionCaseAction({
          exceptionIds: assignTargetCaseIds,
          action: 'assign',
          assignedTo: assigneeUser || undefined,
          notes: assignNotes || undefined,
        });
      }
      setAssignModalOpen(false);
      setSelectedIds(new Set());
      await loadData();
      if (drawerCaseId && assignTargetCaseIds.includes(drawerCaseId)) {
        await openDrawer(drawerCaseId);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Assignment failed');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleExecutePendingAction = async () => {
    if (!pendingActionCaseIds.length) return;
    setIsMarkingPending(true);
    try {
      if (pendingActionCaseIds.length === 1 && pendingActionCaseIds[0]) {
        await updateExceptionCaseStatus(pendingActionCaseIds[0], {
          status: 'pending_action',
          pendingActionReason: pendingReason,
          pendingActionAwaitedFrom: pendingAwaitedFrom,
          notes: pendingNotes || undefined,
        });
      } else {
        await bulkExceptionCaseAction({
          exceptionIds: pendingActionCaseIds,
          action: 'mark_pending_action',
          pendingActionReason: pendingReason,
          pendingActionAwaitedFrom: pendingAwaitedFrom,
          notes: pendingNotes || undefined,
        });
      }
      setPendingActionModalOpen(false);
      setSelectedIds(new Set());
      await loadData();
      if (drawerCaseId && pendingActionCaseIds.includes(drawerCaseId)) {
        await openDrawer(drawerCaseId);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setIsMarkingPending(false);
    }
  };

  const handleStartReview = async (caseId: string) => {
    try {
      await updateExceptionCaseStatus(caseId, {
        status: 'in_review',
        notes: 'Review started by operator',
      });
      await loadData();
      if (drawerCaseId === caseId) await openDrawer(caseId);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to start review');
    }
  };

  const handleExecuteSeverityOverride = async () => {
    if (!severityCaseId || !severityReason.trim()) return;
    setIsOverridingSeverity(true);
    try {
      await overrideExceptionCaseSeverity(severityCaseId, {
        severity: newSeverity,
        reason: severityReason.trim(),
      });
      setSeverityModalOpen(false);
      await loadData();
      if (drawerCaseId === severityCaseId) await openDrawer(severityCaseId);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Severity override failed');
    } finally {
      setIsOverridingSeverity(false);
    }
  };

  const handleExecuteResolve = async () => {
    if (!resolveCaseId) return;
    setIsResolving(true);
    setResolveFeedback(null);
    try {
      await verifyAndResolveExceptionCase(resolveCaseId, resolutionNotes);
      setResolveModalOpen(false);
      await loadData();
      if (drawerCaseId === resolveCaseId) await openDrawer(resolveCaseId);
    } catch (err: unknown) {
      setResolveFeedback(err instanceof Error ? err.message : 'Resolution failed');
    } finally {
      setIsResolving(false);
    }
  };

  const handleCloseCase = async (caseId: string) => {
    try {
      await updateExceptionCaseStatus(caseId, {
        status: 'closed',
        notes: 'Case closed by operator',
      });
      await loadData();
      if (drawerCaseId === caseId) await openDrawer(caseId);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to close case');
    }
  };

  const handleReopenCase = async (caseId: string) => {
    setIsReopening(true);
    try {
      await updateExceptionCaseStatus(caseId, {
        status: 'open',
        notes: 'Case reopened for re-investigation',
      });
      setReopenConfirmCaseId(null);
      await loadData();
      if (drawerCaseId === caseId) await openDrawer(caseId);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to reopen case');
    } finally {
      setIsReopening(false);
    }
  };

  const handleExecuteExport = async () => {
    setIsExporting(true);
    try {
      const selected = exportScope === 'selected' ? Array.from(selectedIds) : undefined;
      const blob = await exportExceptionsCsv(
        {
          dateFrom,
          dateTo,
          dateInterpretation,
          status: statusFilter,
          severity: severityFilter === 'all' ? undefined : severityFilter,
          exceptionType: typeFilter === 'all' ? undefined : typeFilter,
          source: sourceFilter === 'all' ? undefined : sourceFilter,
          assignedTo: assignmentFilter === 'all' ? undefined : assignmentFilter,
          departmentId: departmentFilter || undefined,
          search: debouncedSearch || undefined,
        },
        selected,
      );
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-exceptions-${getTodayString()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setExportModalOpen(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Export generation failed');
    } finally {
      setIsExporting(false);
    }
  };

  // Severity & Status Badges
  const renderSeverityBadge = (sev: ExceptionSeverity) => {
    switch (sev) {
      case 'critical':
        return <Badge variant="danger">Critical</Badge>;
      case 'high':
        return <Badge variant="warning">High</Badge>;
      case 'medium':
        return <Badge variant="info">Medium</Badge>;
      case 'low':
        return <Badge variant="neutral">Low</Badge>;
    }
  };

  const renderStatusBadge = (st: ExceptionStatus) => {
    switch (st) {
      case 'open':
        return <Badge variant="warning">Open</Badge>;
      case 'assigned':
        return <Badge variant="info">Assigned</Badge>;
      case 'in_review':
        return <Badge variant="info">In Review</Badge>;
      case 'pending_action':
        return <Badge variant="warning">Pending Action</Badge>;
      case 'resolved':
        return <Badge variant="success">Resolved</Badge>;
      case 'closed':
        return <Badge variant="neutral">Closed</Badge>;
    }
  };

  // Drawer Tabs
  const drawerTabs = useMemo(
    () => [
      { id: 'overview', label: 'Overview' },
      { id: 'evidence', label: 'Evidence' },
      { id: 'actions', label: 'Actions' },
      { id: 'history', label: 'History' },
    ],
    [],
  );

  return (
    <Page>
      {/* ── Compact Header ── */}
      <PageHeader title="Exceptions" />

      <Stack gap="md">
        <RequestStatStrip
          ariaLabel="Exception summary"
          stats={[
            {
              label: 'Active',
              value: counters.activeCases,
              tone: 'info',
              onClick: () => handleCounterClick('active'),
              hint: 'Open, assigned, in review or pending action',
            },
            {
              label: 'Critical',
              value: counters.critical,
              tone: 'danger',
              onClick: () => handleCounterClick('critical'),
              hint: 'Active cases with critical impact',
            },
            {
              label: 'High priority',
              value: counters.highPriority,
              tone: 'warning',
              onClick: () => handleCounterClick('high'),
              hint: 'Active cases with high priority',
            },
            {
              label: 'Unassigned',
              value: counters.unassigned,
              tone: 'neutral',
              onClick: () => handleCounterClick('unassigned'),
              hint: 'Active cases with no reviewer',
            },
            {
              label: 'Pending action',
              value: counters.pendingAction,
              tone: 'warning',
              onClick: () => handleCounterClick('pending_action'),
              hint: 'Awaiting employee, manager or technical action',
            },
            {
              label: 'Resolved today',
              value: counters.resolvedToday,
              tone: 'success',
              onClick: () => handleCounterClick('resolved'),
              hint: 'Resolved today',
            },
          ]}
        />

        {/* ── Filter toolbar (Attendance Records / Requests pattern) ── */}
        <div className="bezent-directory-toolbar bezent-att-directory-toolbar">
          <div className="bezent-att-toolbar-left">
            <div className="bezent-att-search">
              <SearchInput
                placeholder="Search employee, ID or case"
                aria-label="Search employee, ID or case"
                shape="rounded"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
              />
            </div>

            <div className="bezent-filter-anchor">
              <Button
                variant={activeFilterCount > 0 || isFilterPanelOpen ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                className={activeFilterCount > 0 ? 'bezent-btn--filters-active' : ''}
                onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                aria-expanded={isFilterPanelOpen}
                aria-label={
                  activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'
                }
                title={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'}
              >
                <BezentIcon name="filter" size={16} />
                {activeFilterCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {activeFilterCount}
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

            <div className="bezent-att-toolbar-date">
              <AttendanceDateRangeControl
                startDate={dateFrom}
                endDate={dateTo}
                onChange={(r) => {
                  setDatePreset('custom');
                  setDateFrom(r.startDate);
                  setDateTo(r.endDate);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div className="bezent-directory-toolbar__actions bezent-att-toolbar-actions">
            <span className="bezent-records-badge">
              {totalCount} {totalCount === 1 ? 'Case' : 'Cases'}
            </span>

            <IconButton
              label="Export"
              variant="ghost"
              tooltipDirection="down"
              onClick={() => setExportModalOpen(true)}
            >
              <BezentIcon name="download" size={18} />
            </IconButton>
          </div>
        </div>

        {/* Active Filter Chips Strip */}
        {(search.trim() || activeFilterCount > 0 || Boolean(departmentFilter)) && (
          <div className="bezent-att-active-chips-bar" aria-label="Active filters">
            {search.trim() && (
              <span className="bezent-att-chip">
                <span>Search: &quot;{search.trim()}&quot;</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove search filter"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                  }}
                >
                  ×
                </button>
              </span>
            )}
            {departmentFilter && (
              <span className="bezent-att-chip">
                <span>Department: {departmentFilter}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove department filter"
                  onClick={() => {
                    setDepartmentFilter('');
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            )}
            {buildRequestFilterChips(
              EXCEPTION_FILTER_FIELDS,
              appliedPanelFilters,
              EXCEPTION_FILTER_DEFAULTS,
            ).map((chip) => (
              <span key={chip.key} className="bezent-att-chip">
                <span>{chip.label}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => {
                    if (chip.key === 'status') setStatusFilter('active');
                    else if (chip.key === 'severity') setSeverityFilter('all');
                    else if (chip.key === 'type') setTypeFilter('all');
                    else if (chip.key === 'source') setSourceFilter('all');
                    else if (chip.key === 'assignment') setAssignmentFilter('all');
                    else if (chip.key === 'pendingReason') setPendingActionReasonFilter('all');
                    else if (chip.key === 'interpretation') setDateInterpretation('workday');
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

        {/* ── Contextual Bulk Operations Bar ── */}
        {selectedIds.size > 0 && (
          <Card padding="sm">
            <Inline justify="between" align="center" wrap gap="sm">
              <Inline gap="sm" align="center">
                <Badge variant="info">{selectedIds.size} selected</Badge>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAssignTargetCaseIds(Array.from(selectedIds));
                    setAssignModalOpen(true);
                  }}
                >
                  <BezentIcon name="person_add" size={16} /> Assign / Reassign
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPendingActionCaseIds(Array.from(selectedIds));
                    setPendingActionModalOpen(true);
                  }}
                >
                  <BezentIcon name="pending_actions" size={16} /> Mark Pending Action
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setExportScope('selected');
                    setExportModalOpen(true);
                  }}
                >
                  <BezentIcon name="file_download" size={16} /> Export Selected
                </Button>
              </Inline>

              <Button variant="secondary" onClick={() => setSelectedIds(new Set())}>
                Clear Selection
              </Button>
            </Inline>
          </Card>
        )}

        {/* ── Exceptions Table & Right-Side Filter Push Drawer ── */}
        <div className={`bezent-att-workspace-layout ${isFilterPanelOpen ? 'is-filter-open' : ''}`}>
          {isFilterPanelOpen && (
            <RequestFilterPanel
              isOpen={isFilterPanelOpen}
              onClose={() => setIsFilterPanelOpen(false)}
              title="Filter Exceptions"
              fields={EXCEPTION_FILTER_FIELDS}
              appliedValues={appliedPanelFilters}
              defaults={EXCEPTION_FILTER_DEFAULTS}
              onApply={handleApplyPanelFilters}
            />
          )}

          <div className="bezent-att-table-container">
            {loading ? (
              <Card padding="none">
                <Table compact hoverable className="bezent-table--workspace bezent-table--requests">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="bezent-table-col--select">
                        <Checkbox
                          disabled
                          checked={false}
                          onChange={() => {}}
                          aria-label="Select all cases on visible page"
                        />
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--employee">
                        Employee
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--workday">
                        Workday
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--change">
                        Exception
                      </TableHeaderCell>
                      <TableHeaderCell>Severity</TableHeaderCell>
                      <TableHeaderCell>Source</TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--assigned">
                        Assigned To
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--submitted">
                        Detected
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--approval">
                        Status
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableSkeleton rows={8} columns={10} label="Loading exception cases..." />
                </Table>
              </Card>
            ) : error ? (
              <Alert variant="danger">{error}</Alert>
            ) : items.length === 0 ? (
              <EmptyState
                variant="attendance"
                title="No Exception Cases Found"
                description="There are currently no attendance anomalies or exceptions matching your filter criteria."
                primaryAction={{
                  label: 'Clear Filters',
                  onClick: handleResetFilters,
                }}
              />
            ) : (
              <Card padding="none">
                <Table compact hoverable className="bezent-table--workspace bezent-table--requests">
                  <TableHead>
                    <TableRow>
                      {/* Row Selection Checkbox */}
                      <TableHeaderCell className="bezent-table-col--select">
                        <Checkbox
                          checked={selectedIds.size === items.length && items.length > 0}
                          onChange={handleSelectAllVisible}
                          aria-label="Select all cases on visible page"
                        />
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--employee">
                        Employee
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--workday">
                        Workday
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--change">
                        Exception
                      </TableHeaderCell>
                      <TableHeaderCell>Severity</TableHeaderCell>
                      <TableHeaderCell>Source</TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--assigned">
                        Assigned To
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--submitted">
                        Detected
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--approval">
                        Status
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((item) => {
                      const isSelected = selectedIds.has(item.id);
                      const assigneeName = item.assignedToName || item.assignedTo;
                      return (
                        <TableRow key={item.id} onClick={() => openDrawer(item.id)}>
                          {/* Checkbox */}
                          <TableCell
                            className="bezent-table-col--select"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Checkbox
                              checked={isSelected}
                              onChange={() => handleToggleSelectRow(item.id)}
                              aria-label={`Select exception case ${item.id}`}
                            />
                          </TableCell>

                          {/* 1. Employee */}
                          <TableCell className="bezent-table-col--employee">
                            <div className="bezent-table-cell--avatar-meta">
                              <Avatar
                                initials={
                                  item.employeeName
                                    ? item.employeeName.slice(0, 2).toUpperCase()
                                    : '?'
                                }
                                alt={item.employeeName || 'Unmatched'}
                                size="sm"
                              />
                              <div className="bezent-table-meta-group">
                                <span
                                  className="bezent-table-meta-title bezent-table-cell--nowrap"
                                  title={item.employeeName}
                                >
                                  {item.employeeName}
                                </span>
                                <span className="bezent-table-meta-subtitle">
                                  {item.employeeCode}
                                  {item.departmentName ? ` · ${item.departmentName}` : ''}
                                </span>
                              </div>
                            </div>
                          </TableCell>

                          {/* 2. Workday */}
                          <TableCell className="bezent-table-col--workday">
                            <span className="bezent-table-meta-title">
                              {item.workday ? formatDate(item.workday) : '—'}
                            </span>
                          </TableCell>

                          {/* 3. Exception */}
                          <TableCell className="bezent-table-col--change">
                            <span
                              className="bezent-table-meta-title"
                              title={item.description || item.title}
                            >
                              {EXCEPTION_TYPE_LABELS[item.exceptionType] || item.exceptionType}
                            </span>
                          </TableCell>

                          {/* 4. Severity */}
                          <TableCell>{renderSeverityBadge(item.severity)}</TableCell>

                          {/* 5. Source */}
                          <TableCell>
                            <Badge variant="neutral">
                              {EXCEPTION_SOURCE_LABELS[item.source] ?? item.source}
                            </Badge>
                          </TableCell>

                          {/* 6. Assigned To */}
                          <TableCell className="bezent-table-col--assigned">
                            {assigneeName ? (
                              <span className="bezent-table-meta-title bezent-table-cell--nowrap">
                                {assigneeName}
                              </span>
                            ) : (
                              <span className="bezent-table-meta-subtitle">Unassigned</span>
                            )}
                          </TableCell>

                          {/* 7. Detected */}
                          <TableCell className="bezent-table-col--submitted">
                            <span
                              className="bezent-table-meta-title"
                              title={formatDateTime(item.detectedAt)}
                            >
                              {formatDate(item.detectedAt)}
                            </span>
                          </TableCell>

                          {/* 8. Status */}
                          <TableCell className="bezent-table-col--approval">
                            {renderStatusBadge(item.status)}
                          </TableCell>

                          {/* 9. Actions (Sticky Right — Eye Details Action) */}
                          <TableCell
                            className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="bezent-table-row-actions bezent-att-row-actions">
                              <IconButton
                                label="View exception details"
                                variant="ghost"
                                tooltipDirection="left"
                                onClick={() => openDrawer(item.id)}
                                aria-label={`View exception details for ${item.employeeName || item.id}`}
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
              </Card>
            )}

            {/* Pagination Controls */}
            {totalCount > 0 && (
              <Inline justify="between" align="center">
                <span className="bezent-card__desc">
                  Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of{' '}
                  {totalCount} cases
                </span>
                <Inline gap="xs" align="center">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page * pageSize >= totalCount}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </Inline>
              </Inline>
            )}
          </div>
        </div>

        {/* ── Case Details Drawer (Right-side Modal/Drawer) ── */}
        <Modal
          isOpen={!!drawerCaseId}
          onClose={closeDrawer}
          variant="drawer"
          size="drawer"
          title={
            <Stack gap="xs">
              <Inline gap="sm" align="center">
                <span className="bezent-table-meta-title">
                  {drawerDetail?.title || 'Exception Case Details'}
                </span>
                {drawerDetail && renderSeverityBadge(drawerDetail.severity)}
                {drawerDetail && renderStatusBadge(drawerDetail.status)}
              </Inline>
              <span className="bezent-table-meta-subtitle bezent-att-drawer-subtitle">
                Case ID: {drawerDetail?.id} • Workday: {drawerDetail?.workday || 'N/A'}
              </span>
            </Stack>
          }
          headerBottom={
            <Tabs
              items={drawerTabs}
              activeId={drawerTab}
              onChange={(id) => setDrawerTab(id as 'overview' | 'evidence' | 'actions' | 'history')}
            />
          }
        >
          {drawerLoading ? (
            <LoadingState label="Loading case details..." />
          ) : drawerError ? (
            <Alert variant="danger">{drawerError}</Alert>
          ) : !drawerDetail ? (
            <EmptyState title="Case Not Found" description="Could not load exception details." />
          ) : (
            <Stack gap="md">
              {/* Tab 1: Overview */}
              {drawerTab === 'overview' && (
                <Stack gap="sm">
                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-stat-card__label">CASE INFORMATION</span>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Employee:</span>
                        <strong>
                          {drawerDetail.employeeName} ({drawerDetail.employeeCode})
                        </strong>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Workday:</span>
                        <span>{drawerDetail.workday || 'Unresolved Workday'}</span>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Exception Type:</span>
                        <span>
                          {EXCEPTION_TYPE_LABELS[drawerDetail.exceptionType] ||
                            drawerDetail.exceptionType}
                        </span>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Source:</span>
                        <Badge variant="neutral">{drawerDetail.source.toUpperCase()}</Badge>
                      </Inline>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Detected At:</span>
                        <span>{formatDateTime(drawerDetail.detectedAt)}</span>
                      </Inline>
                      {drawerDetail.relatedRecordSummary && (
                        <Inline justify="between">
                          <span className="bezent-card__desc">Related Record:</span>
                          <Badge variant="info">{drawerDetail.relatedRecordSummary.label}</Badge>
                        </Inline>
                      )}
                    </Stack>
                  </Card>

                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-stat-card__label">ASSIGNMENT & WORKFLOW</span>
                      <Inline justify="between">
                        <span className="bezent-card__desc">Assigned Reviewer:</span>
                        <strong>
                          {drawerDetail.assignedToName || drawerDetail.assignedTo || 'Unassigned'}
                        </strong>
                      </Inline>
                      {drawerDetail.pendingActionReason && (
                        <Inline justify="between">
                          <span className="bezent-card__desc">Pending Reason:</span>
                          <Badge variant="warning">
                            {drawerDetail.pendingActionReason} (Awaited from{' '}
                            {drawerDetail.pendingActionAwaitedFrom})
                          </Badge>
                        </Inline>
                      )}
                      {drawerDetail.resolutionNotes && (
                        <Inline justify="between">
                          <span className="bezent-card__desc">Resolution Notes:</span>
                          <Badge variant="success">{drawerDetail.resolutionNotes}</Badge>
                        </Inline>
                      )}
                    </Stack>
                  </Card>

                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-stat-card__label">DESCRIPTION & ROOT CAUSE</span>
                      <p className="bezent-card__desc">
                        {drawerDetail.description || 'No detailed notes logged.'}
                      </p>
                    </Stack>
                  </Card>
                </Stack>
              )}

              {/* Tab 2: Evidence */}
              {drawerTab === 'evidence' && (
                <Stack gap="sm">
                  <span className="bezent-stat-card__label">SOURCE RECORD CONTEXT</span>
                  {drawerDetail.evidence.dailyLog ? (
                    <Card padding="sm">
                      <Stack gap="xs">
                        <strong>Daily Attendance Record</strong>
                        <Inline justify="between">
                          <span className="bezent-card__desc">Status:</span>
                          <Badge variant="neutral">
                            {drawerDetail.evidence.dailyLog.status.toUpperCase()}
                          </Badge>
                        </Inline>
                        <Inline justify="between">
                          <span className="bezent-card__desc">Check-In:</span>
                          <span>{formatTimeOnly(drawerDetail.evidence.dailyLog.checkInTime)}</span>
                        </Inline>
                        <Inline justify="between">
                          <span className="bezent-card__desc">Check-Out:</span>
                          <span>{formatTimeOnly(drawerDetail.evidence.dailyLog.checkOutTime)}</span>
                        </Inline>
                        <Inline justify="between">
                          <span className="bezent-card__desc">Worked Minutes:</span>
                          <span>{drawerDetail.evidence.dailyLog.workedMinutes} mins</span>
                        </Inline>
                      </Stack>
                    </Card>
                  ) : (
                    <Alert variant="info">
                      No linked daily attendance record for this exception source.
                    </Alert>
                  )}

                  <span className="bezent-stat-card__label">WORKDAY PUNCH TIMELINE</span>
                  {drawerDetail.evidence.punches && drawerDetail.evidence.punches.length > 0 ? (
                    drawerDetail.evidence.punches.map((p) => (
                      <Card key={p.id} padding="sm">
                        <Inline justify="between" align="center">
                          <Inline gap="xs" align="center">
                            <Badge variant={p.punchType === 'in' ? 'success' : 'neutral'}>
                              {p.punchType.toUpperCase()}
                            </Badge>
                            <span className="bezent-table-meta-title">
                              {formatDateTime(p.punchTime)}
                            </span>
                          </Inline>
                          <Badge variant="neutral">{p.source}</Badge>
                        </Inline>
                      </Card>
                    ))
                  ) : (
                    <Alert variant="warning">
                      No hardware or web punch events recorded on this date.
                    </Alert>
                  )}
                </Stack>
              )}

              {/* Tab 3: Actions */}
              {drawerTab === 'actions' && (
                <Stack gap="sm">
                  <span className="bezent-stat-card__label">AVAILABLE WORKFLOW ACTIONS</span>

                  <Card padding="sm">
                    <Stack gap="xs">
                      <strong>Assign / Reassign Reviewer</strong>
                      <p className="bezent-card__desc">
                        Transfer case ownership to an authorized attendance reviewer.
                      </p>
                      <Inline>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<BezentIcon name="person_add" size={15} />}
                          onClick={() => {
                            setAssignTargetCaseIds([drawerDetail.id]);
                            setAssignModalOpen(true);
                          }}
                        >
                          Assign Case
                        </Button>
                      </Inline>
                    </Stack>
                  </Card>

                  {drawerDetail.status !== 'in_review' &&
                    drawerDetail.status !== 'resolved' &&
                    drawerDetail.status !== 'closed' && (
                      <Card padding="sm">
                        <Stack gap="xs">
                          <strong>Start Active Investigation</strong>
                          <p className="bezent-card__desc">
                            Move case to In Review status to indicate investigation is underway.
                          </p>
                          <Inline>
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<BezentIcon name="play_arrow" size={15} />}
                              onClick={() => handleStartReview(drawerDetail.id)}
                            >
                              Start Review
                            </Button>
                          </Inline>
                        </Stack>
                      </Card>
                    )}

                  <Card padding="sm">
                    <Stack gap="xs">
                      <strong>Mark Pending Action</strong>
                      <p className="bezent-card__desc">
                        Pause investigation awaiting employee regularization, manager sign-off, or
                        device sync.
                      </p>
                      <Inline>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<BezentIcon name="pending_actions" size={15} />}
                          onClick={() => {
                            setPendingActionCaseIds([drawerDetail.id]);
                            setPendingActionModalOpen(true);
                          }}
                        >
                          Mark Pending Action
                        </Button>
                      </Inline>
                    </Stack>
                  </Card>

                  <Card padding="sm">
                    <Stack gap="xs">
                      <strong>Override Severity Level</strong>
                      <p className="bezent-card__desc">
                        Escalate or de-escalate case priority with mandatory audit justification.
                      </p>
                      <Inline>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<BezentIcon name="tune" size={15} />}
                          onClick={() => {
                            setSeverityCaseId(drawerDetail.id);
                            setNewSeverity(drawerDetail.severity);
                            setSeverityModalOpen(true);
                          }}
                        >
                          Override Severity
                        </Button>
                      </Inline>
                    </Stack>
                  </Card>

                  {drawerDetail.status !== 'resolved' && drawerDetail.status !== 'closed' && (
                    <Card padding="sm">
                      <Stack gap="xs">
                        <strong>Verify Source & Resolve</strong>
                        <p className="bezent-card__desc">
                          Verifies underlying source records (e.g. punches added, regularization
                          approved) before marking resolved.
                        </p>
                        <Inline>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<BezentIcon name="check_circle" size={15} />}
                            onClick={() => {
                              setResolveCaseId(drawerDetail.id);
                              setResolutionNotes('');
                              setResolveFeedback(null);
                              setResolveModalOpen(true);
                            }}
                          >
                            Verify & Resolve Case
                          </Button>
                        </Inline>
                      </Stack>
                    </Card>
                  )}

                  {drawerDetail.status === 'resolved' && (
                    <Card padding="sm">
                      <Stack gap="xs">
                        <strong>Close Case</strong>
                        <p className="bezent-card__desc">
                          Finalize and archive this resolved exception case.
                        </p>
                        <Inline>
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<BezentIcon name="archive" size={15} />}
                            onClick={() => handleCloseCase(drawerDetail.id)}
                          >
                            Close Case
                          </Button>
                        </Inline>
                      </Stack>
                    </Card>
                  )}

                  {(drawerDetail.status === 'resolved' || drawerDetail.status === 'closed') && (
                    <Card padding="sm">
                      <Stack gap="xs">
                        <strong>Reopen Case</strong>
                        <p className="bezent-card__desc">
                          Reopen case for re-investigation if new discrepancy is found.
                        </p>
                        <Inline>
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<BezentIcon name="refresh" size={15} />}
                            onClick={() => setReopenConfirmCaseId(drawerDetail.id)}
                          >
                            Reopen Case
                          </Button>
                        </Inline>
                      </Stack>
                    </Card>
                  )}
                </Stack>
              )}

              {/* Tab 4: History & Audits */}
              {drawerTab === 'history' && (
                <Stack gap="sm">
                  <span className="bezent-stat-card__label">CASE LIFECYCLE AUDIT TRAIL</span>
                  {drawerDetail.audits && drawerDetail.audits.length > 0 ? (
                    drawerDetail.audits.map((a) => (
                      <Card key={a.id} padding="sm">
                        <Stack gap="none">
                          <Inline justify="between" align="center">
                            <strong>{a.action.replace('_', ' ').toUpperCase()}</strong>
                            <span className="bezent-card__desc">{formatDateTime(a.createdAt)}</span>
                          </Inline>
                          <span className="bezent-card__desc">
                            Actor: {a.actorUserId || 'System'} • {a.notes || 'Action recorded'}
                          </span>
                        </Stack>
                      </Card>
                    ))
                  ) : (
                    <EmptyState
                      title="No Audit Records"
                      description="No lifecycle audits recorded yet."
                    />
                  )}
                </Stack>
              )}
            </Stack>
          )}
        </Modal>

        {/* ── Assign Case Modal ── */}
        <Modal
          isOpen={assignModalOpen}
          onClose={() => setAssignModalOpen(false)}
          title="Assign / Reassign Reviewer"
        >
          <Stack gap="sm">
            <p className="bezent-card__desc">
              Assign {assignTargetCaseIds.length} case(s) to an authorized attendance reviewer.
            </p>
            <Input
              label="Reviewer User ID / Name"
              placeholder="e.g. HR Admin or Manager ID"
              value={assigneeUser}
              onChange={(e) => setAssigneeUser(e.target.value)}
            />
            <Input
              label="Assignment Notes (Optional)"
              placeholder="Provide instructions for the reviewer"
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
            />
            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setAssignModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleExecuteAssign} disabled={isAssigning}>
                {isAssigning ? 'Assigning...' : 'Assign Cases'}
              </Button>
            </Inline>
          </Stack>
        </Modal>

        {/* ── Mark Pending Action Modal ── */}
        <Modal
          isOpen={pendingActionModalOpen}
          onClose={() => setPendingActionModalOpen(false)}
          title="Mark Pending Action"
        >
          <Stack gap="sm">
            <p className="bezent-card__desc">
              Record what external action is awaited before this case can progress.
            </p>
            <Select
              label="Pending Action Reason"
              value={pendingReason}
              onChange={(e) => setPendingReason(e.target.value)}
            >
              <option value="Awaiting employee regularization">
                Awaiting Employee Regularization
              </option>
              <option value="Awaiting manager approval">Awaiting Manager Approval</option>
              <option value="Awaiting hardware sync">Awaiting Hardware Device Sync</option>
              <option value="Awaiting employee clarification">Awaiting Clarification</option>
            </Select>
            <Select
              label="Awaited From"
              value={pendingAwaitedFrom}
              onChange={(e) => setPendingAwaitedFrom(e.target.value)}
            >
              <option value="employee">Employee</option>
              <option value="manager">Reporting Manager</option>
              <option value="hr">HR Operations</option>
              <option value="it">IT / Device Support</option>
            </Select>
            <Input
              label="Notes"
              placeholder="Additional explanation"
              value={pendingNotes}
              onChange={(e) => setPendingNotes(e.target.value)}
            />
            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setPendingActionModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleExecutePendingAction}
                disabled={isMarkingPending}
              >
                {isMarkingPending ? 'Updating...' : 'Mark Pending'}
              </Button>
            </Inline>
          </Stack>
        </Modal>

        {/* ── Reopen Case Confirmation Modal ── */}
        <Modal
          isOpen={!!reopenConfirmCaseId}
          onClose={() => setReopenConfirmCaseId(null)}
          title="Reopen Exception Case"
          size="sm"
        >
          <Stack gap="sm">
            <p className="bezent-card__desc">
              Are you sure you want to reopen this case for re-investigation? Its status will return
              to <strong>Open</strong>.
            </p>
            <Inline justify="end" gap="sm">
              <Button
                variant="secondary"
                onClick={() => setReopenConfirmCaseId(null)}
                disabled={isReopening}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => reopenConfirmCaseId && handleReopenCase(reopenConfirmCaseId)}
                disabled={isReopening}
              >
                {isReopening ? 'Reopening...' : 'Confirm Reopen'}
              </Button>
            </Inline>
          </Stack>
        </Modal>

        {/* ── Override Severity Modal ── */}
        <Modal
          isOpen={severityModalOpen}
          onClose={() => setSeverityModalOpen(false)}
          title="Override Case Severity"
        >
          <Stack gap="sm">
            <p className="bezent-card__desc">
              Overrides the automated rule-based severity. Requires a mandatory reason for audit.
            </p>
            <Select
              label="New Severity Level"
              value={newSeverity}
              onChange={(e) => setNewSeverity(e.target.value as ExceptionSeverity)}
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
            <Input
              label="Mandatory Reason"
              placeholder="e.g. VIP client executive on approved travel"
              value={severityReason}
              onChange={(e) => setSeverityReason(e.target.value)}
            />
            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setSeverityModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleExecuteSeverityOverride}
                disabled={isOverridingSeverity || !severityReason.trim()}
              >
                {isOverridingSeverity ? 'Saving...' : 'Apply Severity Override'}
              </Button>
            </Inline>
          </Stack>
        </Modal>

        {/* ── Verify & Resolve Modal ── */}
        <Modal
          isOpen={resolveModalOpen}
          onClose={() => setResolveModalOpen(false)}
          title="Verify Source & Resolve Exception"
        >
          <Stack gap="sm">
            <p className="bezent-card__desc">
              The system will verify that the underlying condition (e.g. missing punch rectified,
              daily log regularized, or punch mapped) is resolved before transitioning this case.
            </p>
            {resolveFeedback && <Alert variant="danger">{resolveFeedback}</Alert>}
            <Input
              label="Resolution Notes"
              placeholder="e.g. Verified regularization approval #REG-1049"
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
            />
            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setResolveModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleExecuteResolve} disabled={isResolving}>
                {isResolving ? 'Verifying...' : 'Verify & Mark Resolved'}
              </Button>
            </Inline>
          </Stack>
        </Modal>

        {/* ── Export Modal ── */}
        <Modal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          title="Export Attendance Exceptions"
        >
          <Stack gap="sm">
            <Select
              label="Export Universe"
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as 'filtered' | 'selected')}
            >
              <option value="filtered">All Filtered Cases ({totalCount} cases)</option>
              {selectedIds.size > 0 && (
                <option value="selected">Selected Cases ({selectedIds.size} cases)</option>
              )}
            </Select>

            <Card padding="sm">
              <Stack gap="none">
                <span className="bezent-card__desc">
                  Active Range: {dateFrom} to {dateTo}
                </span>
                <span className="bezent-card__desc">Interpretation: {dateInterpretation}</span>
                <span className="bezent-card__desc">
                  Security: Formula injection defense active
                </span>
              </Stack>
            </Card>

            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setExportModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleExecuteExport} disabled={isExporting}>
                {isExporting ? 'Generating...' : 'Download CSV'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      </Stack>
    </Page>
  );
}
