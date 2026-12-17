import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  Grid,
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
  LocaleDatePicker,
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
import { AttendanceSectionTabs } from '../components/AttendanceSectionTabs';
import { RequestStatStrip } from '../components/RequestStatStrip';
import { AttendanceDateRangeControl } from '../components/AttendanceDateRangeControl';
import {
  RegularizationFilterPanel,
  buildRegularizationFilterChips,
  countActiveRegularizationFilters,
  type RegularizationFilterState,
} from '../components/RegularizationFilterPanel';
import {
  getDemoRegularizationDetail,
  getDemoRegularizationWorkspace,
} from '../model/demoRegularizations';
import {
  fetchRegularizationWorkspace,
  fetchRegularizationDetails,
  checkRegularizationEligibility,
  submitRegularization,
  assignRegularizationReviewer,
  startRegularizationReview,
  requestRegularizationInfo,
  reviewRegularizationDecision,
  bulkRegularizationAction,
  exportRegularizationsCsvBlob,
} from '../api/attendanceApi';
import { fetchEmployees, type EmployeeRecord } from '../../employees/api/employeesApi';
import type {
  RegularizationItemV1,
  RegularizationDetailV1,
  RegularizationSummaryCounters,
  RegularizationFilterV1,
  RegularizationRequestType,
  RegularizationApprovalStatus,
  RegularizationApplicationStatus,
  RegularizationEligibilityCheckResult,
} from '../types/attendance.types';

// Preset date helpers
function getEndOfMonthString(): string {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

function getTodayString(): string {
  return new Date().toISOString().slice(0, 10);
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
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const REQUEST_TYPE_LABELS: Record<RegularizationRequestType, string> = {
  missing_in: 'Missing IN',
  missing_out: 'Missing OUT',
  incorrect_time: 'Incorrect Time',
  status_correction: 'Status Correction',
  worked_hours: 'Worked Hours',
  both_missing: 'Both Punches Missing',
  wrong_direction: 'Wrong Direction',
};

const QUEUE_TABS = [
  { id: 'all', label: 'All Requests' },
  { id: 'manager_queue', label: 'Manager Review Queue' },
  { id: 'hr_queue', label: 'HR Review Queue' },
  { id: 'hr_unassigned', label: 'Unassigned HR Queue' },
];

export function AttendanceRegularizationPage() {
  // 1. Date Range State (defaults to current month)
  const [workdayFrom, setWorkdayFrom] = useState(getStartOfMonthString());
  const [workdayTo, setWorkdayTo] = useState(getEndOfMonthString());

  // 2. Filter State
  const [assignedQueue, setAssignedQueue] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<string>('all');
  const [requestType, setRequestType] = useState<string>('all');
  const [applicationStatus, setApplicationStatus] = useState<string>('all');

  // Progressive Advanced Filters
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [submittedFrom, setSubmittedFrom] = useState('');
  const [submittedTo, setSubmittedTo] = useState('');
  const [assignedTo, setAssignedTo] = useState('all');
  const [departmentId, setDepartmentId] = useState('all');
  const [locationId, setLocationId] = useState('all');
  const [relatedException, setRelatedException] = useState('all');
  const [source, setSource] = useState('all');

  // 3. Pagination State
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // 4. Data State
  const [items, setItems] = useState<RegularizationItemV1[]>([]);
  const [counters, setCounters] = useState<RegularizationSummaryCounters>({
    pendingReview: 0,
    underReview: 0,
    awaitingInfo: 0,
    approvedToday: 0,
    applicationIssues: 0,
    rejectedToday: 0,
  });
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 5. Selection State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // 6. Review Drawer State
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<RegularizationDetailV1 | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'evidence' | 'decision' | 'history'>(
    'overview',
  );
  const [drawerActionLoading, setDrawerActionLoading] = useState(false);
  const [decisionType, setDecisionType] = useState<'approved' | 'rejected' | 'clarify'>('approved');
  const [decisionNotes, setDecisionNotes] = useState('');

  // 7. New Request Modal State
  const [showNewModal, setShowNewModal] = useState(false);
  const [formEmployeeId, setFormEmployeeId] = useState('');
  const [employeesList, setEmployeesList] = useState<EmployeeRecord[]>([]);
  const [formWorkday, setFormWorkday] = useState(getTodayString());
  const [formType, setFormType] = useState<RegularizationRequestType>('missing_out');
  const [formProposedIn, setFormProposedIn] = useState('09:00');
  const [formProposedOut, setFormProposedOut] = useState('18:00');
  const [formProposedStatus, setFormProposedStatus] = useState('half_day');
  const [formClaimedHours, setFormClaimedHours] = useState('8.0');
  const [formDirection, setFormDirection] = useState('IN');
  const [formReason, setFormReason] = useState('');
  const [formAttachments, setFormAttachments] = useState<
    Array<{ name: string; size: string; url?: string }>
  >([]);
  const [formExceptionId, setFormExceptionId] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [eligibilityResult, setEligibilityResult] =
    useState<RegularizationEligibilityCheckResult | null>(null);

  // 8. Bulk Operation Modals State
  const [bulkModalAction, setBulkModalAction] = useState<string | null>(null);
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkResultReport, setBulkResultReport] = useState<{
    succeeded: string[];
    skipped: Array<{ id: string; reason: string }>;
    failed: Array<{ id: string; error: string }>;
  } | null>(null);

  // 9. Export Modal State
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'excel' | 'pdf'>('csv');
  const [exportScope, setExportScope] = useState<'selected' | 'filtered'>('filtered');
  const [exporting, setExporting] = useState(false);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load Table Data & Summary Counters
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filter: RegularizationFilterV1 = {
        workdayFrom,
        workdayTo,
        search: debouncedSearch.trim() || undefined,
        assignedQueue: assignedQueue === 'all' ? undefined : assignedQueue,
        approvalStatus: approvalStatus === 'all' ? undefined : approvalStatus,
        applicationStatus: applicationStatus === 'all' ? undefined : applicationStatus,
        requestType: requestType === 'all' ? undefined : requestType,
        submittedFrom: submittedFrom || undefined,
        submittedTo: submittedTo || undefined,
        assignedTo: assignedTo === 'all' ? undefined : assignedTo,
        departmentId: departmentId === 'all' ? undefined : departmentId,
        locationId: locationId === 'all' ? undefined : locationId,
        relatedException: relatedException === 'all' ? undefined : relatedException,
        source: source === 'all' ? undefined : source,
        page,
        limit: pageSize,
      };

      const live = await fetchRegularizationWorkspace(filter);
      // Nothing recorded yet: show sample requests so the workspace can be reviewed.
      // Local development only: show sample rows when the API has nothing yet.
      const noLiveData =
        import.meta.env.DEV &&
        live.total === 0 &&
        Object.values(live.counters).every((n) => n === 0);
      const res = noLiveData ? getDemoRegularizationWorkspace(filter) : live;
      setItems(res.items);
      setCounters(res.counters);
      setTotalCount(res.total);
      setTotalPages(res.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load regularizations');
    } finally {
      setLoading(false);
    }
  }, [
    workdayFrom,
    workdayTo,
    debouncedSearch,
    assignedQueue,
    approvalStatus,
    applicationStatus,
    requestType,
    submittedFrom,
    submittedTo,
    assignedTo,
    departmentId,
    locationId,
    relatedException,
    source,
    page,
    pageSize,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load Review Drawer Details
  const handleOpenDrawer = useCallback(async (id: string) => {
    setDrawerId(id);
    setDrawerLoading(true);
    setDecisionNotes('');
    try {
      const data = id.startsWith('reg_demo_')
        ? getDemoRegularizationDetail(id)
        : await fetchRegularizationDetails(id);
      setDrawerDetail(data);
    } catch {
      // Gracefully handled in drawer
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  const handleCloseDrawer = () => {
    setDrawerId(null);
    setDrawerDetail(null);
  };

  // Load employee options for New Request modal
  useEffect(() => {
    fetchEmployees({ pageSize: 200 })
      .then((res) => setEmployeesList(res.data || []))
      .catch(() => setEmployeesList([]));
  }, []);

  // Check Eligibility on Form Change
  useEffect(() => {
    if (!showNewModal || !formWorkday || !formEmployeeId) {
      setEligibilityResult(null);
      return;
    }
    let isCancelled = false;
    checkRegularizationEligibility(formEmployeeId, formWorkday, formType)
      .then((res) => {
        if (!isCancelled) setEligibilityResult(res);
      })
      .catch(() => {
        if (!isCancelled) setEligibilityResult(null);
      });
    return () => {
      isCancelled = true;
    };
  }, [showNewModal, formWorkday, formEmployeeId, formType]);

  // Master Checkbox Select-All
  const isAllSelected = useMemo(() => {
    if (items.length === 0) return false;
    return items.every((i) => selectedIds.has(i.id));
  }, [items, selectedIds]);

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  // Counter Click handler
  const handleCounterClick = (targetStatus: string) => {
    setPage(1);
    if (targetStatus === 'application_issues') {
      setApprovalStatus('all');
      setApplicationStatus(applicationStatus === 'failed' ? 'all' : 'failed');
    } else if (targetStatus === 'approved_today') {
      setApprovalStatus(approvalStatus === 'approved' ? 'all' : 'approved');
      setApplicationStatus('all');
    } else if (targetStatus === 'rejected_today') {
      setApprovalStatus(approvalStatus === 'rejected' ? 'all' : 'rejected');
      setApplicationStatus('all');
    } else {
      setApplicationStatus('all');
      setApprovalStatus(approvalStatus === targetStatus ? 'all' : targetStatus);
    }
  };

  // Reset Filters
  const handleResetFilters = () => {
    setAssignedQueue('all');
    setSearch('');
    setApprovalStatus('all');
    setRequestType('all');
    setApplicationStatus('all');
    setSubmittedFrom('');
    setSubmittedTo('');
    setAssignedTo('all');
    setDepartmentId('all');
    setLocationId('all');
    setRelatedException('all');
    setSource('all');
    setPage(1);
  };

  const appliedPanelFilters: RegularizationFilterState = {
    approvalStatus,
    requestType,
    applicationStatus,
    source,
    assignedTo,
    relatedException,
    submittedFrom,
    submittedTo,
  };
  const totalFilterCount = countActiveRegularizationFilters(appliedPanelFilters);
  const hasActiveFilters = Boolean(
    search.trim() ||
    totalFilterCount > 0 ||
    assignedQueue !== 'all' ||
    departmentId !== 'all' ||
    locationId !== 'all',
  );

  const handleApplyPanelFilters = (next: RegularizationFilterState) => {
    setApprovalStatus(next.approvalStatus);
    setRequestType(next.requestType);
    setApplicationStatus(next.applicationStatus);
    setSource(next.source);
    setAssignedTo(next.assignedTo);
    setRelatedException(next.relatedException);
    setSubmittedFrom(next.submittedFrom);
    setSubmittedTo(next.submittedTo);
    setPage(1);
  };

  // Drawer Actions Execution
  const handleDrawerDecision = async () => {
    if (!drawerDetail) return;
    setDrawerActionLoading(true);
    try {
      if (decisionType === 'clarify') {
        await requestRegularizationInfo(
          drawerDetail.id,
          decisionNotes.trim() || 'Please provide clarification.',
        );
      } else {
        await reviewRegularizationDecision(drawerDetail.id, {
          status: decisionType,
          reason: decisionNotes.trim() || undefined,
          remarks: decisionNotes.trim() || undefined,
        });
      }
      await handleOpenDrawer(drawerDetail.id);
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Decision action failed');
    } finally {
      setDrawerActionLoading(false);
    }
  };

  // Quick Action in Overview Tab
  const handleQuickAssign = async (assignee: string | null) => {
    if (!drawerDetail) return;
    setDrawerActionLoading(true);
    try {
      await assignRegularizationReviewer(drawerDetail.id, assignee);
      await handleOpenDrawer(drawerDetail.id);
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to assign reviewer');
    } finally {
      setDrawerActionLoading(false);
    }
  };

  const handleQuickStartReview = async () => {
    if (!drawerDetail) return;
    setDrawerActionLoading(true);
    try {
      await startRegularizationReview(drawerDetail.id);
      await handleOpenDrawer(drawerDetail.id);
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to start review');
    } finally {
      setDrawerActionLoading(false);
    }
  };

  // Bulk Operations Submit
  const handleBulkExecute = async () => {
    if (!bulkModalAction || selectedIds.size === 0) return;
    setBulkSubmitting(true);
    try {
      const res = await bulkRegularizationAction({
        action: bulkModalAction as
          'assign' | 'start_review' | 'request_info' | 'bulk_approve' | 'bulk_reject',
        requestIds: Array.from(selectedIds),
        assignedTo: bulkAssignee || undefined,
        notes: bulkReason || undefined,
        reason: bulkReason || undefined,
      });
      setBulkResultReport(res);
      setSelectedIds(new Set());
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Bulk action failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Submit New Regularization
  const handleCreateSubmit = async (isDraft = false) => {
    setFormError(null);
    if (!formEmployeeId.trim()) {
      setFormError('Employee is required.');
      return;
    }
    if (!formWorkday) {
      setFormError('Workday date is required.');
      return;
    }
    if (!isDraft && !formReason.trim()) {
      setFormError('Reason is required.');
      return;
    }
    setFormSubmitting(true);
    try {
      await submitRegularization({
        employeeId: formEmployeeId.trim(),
        workday: formWorkday,
        requestType: formType,
        proposedCheckIn: formProposedIn || undefined,
        proposedCheckOut: formProposedOut || undefined,
        proposedStatus: formProposedStatus || undefined,
        claimedHours: formClaimedHours ? parseFloat(formClaimedHours) : undefined,
        targetPunchDirection: formDirection || undefined,
        reason: formReason.trim(),
        evidenceAttachments: formAttachments,
        relatedExceptionId: formExceptionId.trim() || undefined,
        isDraft,
      });
      setShowNewModal(false);
      setFormReason('');
      setFormAttachments([]);
      await loadData();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Export Trigger
  const handleExportExecute = async () => {
    setExporting(true);
    try {
      const ids = exportScope === 'selected' ? Array.from(selectedIds) : undefined;
      const blob = await exportRegularizationsCsvBlob(
        {
          workdayFrom,
          workdayTo,
          assignedQueue: assignedQueue === 'all' ? undefined : assignedQueue,
          approvalStatus: approvalStatus === 'all' ? undefined : approvalStatus,
          applicationStatus: applicationStatus === 'all' ? undefined : applicationStatus,
          requestType: requestType === 'all' ? undefined : requestType,
          assignedTo: assignedTo === 'all' ? undefined : assignedTo,
          departmentId: departmentId === 'all' ? undefined : departmentId,
        },
        ids,
      );

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_regularization_${getTodayString()}.${exportFormat === 'excel' ? 'csv' : exportFormat}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setShowExportModal(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  // Semantic Approval Badge with Multi-Stage Queue Awareness
  const renderApprovalBadge = (status: RegularizationApprovalStatus, queue?: string | null) => {
    switch (status) {
      case 'approved':
        return <Badge variant="success">Approved</Badge>;
      case 'rejected':
        return <Badge variant="danger">Rejected</Badge>;
      case 'under_review':
        return <Badge variant="info">Under Review</Badge>;
      case 'awaiting_info':
        return <Badge variant="warning">Awaiting Info</Badge>;
      case 'cancelled':
        return <Badge variant="neutral">Cancelled</Badge>;
      case 'draft':
        return <Badge variant="neutral">Draft</Badge>;
      case 'submitted':
      default:
        if (queue === 'manager_queue') {
          return <Badge variant="warning">Pending Manager</Badge>;
        }
        if (queue === 'hr_queue' || queue === 'hr_unassigned') {
          return <Badge variant="info">Pending HR</Badge>;
        }
        return <Badge variant="warning">Pending Review</Badge>;
    }
  };

  // Semantic Application Badge
  const renderApplicationBadge = (status: RegularizationApplicationStatus) => {
    switch (status) {
      case 'applied':
        return <Badge variant="success">Applied</Badge>;
      case 'failed':
        return <Badge variant="danger">Failed</Badge>;
      case 'blocked':
        return <Badge variant="danger">Blocked</Badge>;
      case 'pending_application':
        return <Badge variant="warning">Pending</Badge>;
      case 'not_applicable':
      default:
        return <Badge variant="neutral">Not Applied</Badge>;
    }
  };

  return (
    <Page>
      {/* 1. Header & Actions Strip */}
      <PageHeader title="Requests" actions={<AttendanceSectionTabs group="requests" />} />

      <Stack gap="md">
        {/* 2. Summary counters (same KPI cards as Workforce overview) */}
        <RequestStatStrip
          ariaLabel="Regularization summary"
          stats={[
            {
              label: 'Pending Review',
              value: counters.pendingReview,
              tone: 'warning',
              onClick: () => handleCounterClick('submitted'),
            },
            {
              label: 'Under Review',
              value: counters.underReview,
              tone: 'info',
              onClick: () => handleCounterClick('under_review'),
            },
            {
              label: 'Awaiting Info',
              value: counters.awaitingInfo,
              tone: 'neutral',
              onClick: () => handleCounterClick('awaiting_info'),
            },
            {
              label: 'Approved Today',
              value: counters.approvedToday,
              tone: 'success',
              onClick: () => handleCounterClick('approved_today'),
            },
            {
              label: 'Application Issues',
              value: counters.applicationIssues,
              tone: 'danger',
              onClick: () => handleCounterClick('application_issues'),
            },
            {
              label: 'Rejected Today',
              value: counters.rejectedToday,
              tone: 'danger',
              onClick: () => handleCounterClick('rejected_today'),
            },
          ]}
        />

        {/* 3. Search, filter, date & queue tabs toolbar */}
        <div className="bezent-directory-toolbar bezent-att-directory-toolbar bezent-att-directory-toolbar--with-tabs">
          <div className="bezent-att-toolbar-left">
            <div className="bezent-att-search">
              <SearchInput
                shape="rounded"
                placeholder="Search by name, employee ID or request ID..."
                aria-label="Search regularization requests"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
              />
            </div>

            <div className="bezent-filter-anchor">
              <Button
                variant={showAdvancedFilters || totalFilterCount > 0 ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                className={totalFilterCount > 0 ? 'bezent-btn--filters-active' : ''}
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                aria-expanded={showAdvancedFilters}
                aria-label={
                  totalFilterCount > 0 ? `Filters (${totalFilterCount} active)` : 'Filters'
                }
                title={totalFilterCount > 0 ? `Filters (${totalFilterCount} active)` : 'Filters'}
              >
                <BezentIcon name="filter" size={16} />
                {totalFilterCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {totalFilterCount}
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
                startDate={workdayFrom}
                endDate={workdayTo}
                onChange={(r) => {
                  setWorkdayFrom(r.startDate);
                  setWorkdayTo(r.endDate);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div className="bezent-att-toolbar-tabs">
            <Tabs
              variant="pills"
              items={QUEUE_TABS}
              activeId={assignedQueue}
              onChange={(tabId) => {
                setAssignedQueue(tabId);
                setPage(1);
              }}
            />
          </div>

          <div className="bezent-directory-toolbar__actions bezent-att-toolbar-actions">
            <span className="bezent-records-badge">
              {totalCount} {totalCount === 1 ? 'Record' : 'Records'}
            </span>

            <IconButton
              label="Export"
              variant="ghost"
              tooltipDirection="down"
              onClick={() => setShowExportModal(true)}
            >
              <BezentIcon name="download" size={18} />
            </IconButton>
            <IconButton
              label="New Request"
              variant="solid"
              tooltipDirection="down"
              onClick={() => {
                setFormEmployeeId('');
                setFormError(null);
                setEligibilityResult(null);
                setFormWorkday(getTodayString());
                setShowNewModal(true);
              }}
            >
              <BezentIcon name="add" size={18} />
            </IconButton>
          </div>
        </div>

        {/* Active Filter Chips Strip */}
        {(search.trim() || totalFilterCount > 0) && (
          <div className="bezent-att-active-chips-bar" aria-label="Active filters">
            {search.trim() && (
              <span className="bezent-att-chip">
                <span>Search: &quot;{search.trim()}&quot;</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove search filter"
                  onClick={() => setSearch('')}
                >
                  ×
                </button>
              </span>
            )}
            {buildRegularizationFilterChips(appliedPanelFilters).map((chip) => (
              <span key={chip.key} className="bezent-att-chip">
                <span>{chip.label}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => {
                    if (chip.key === 'approvalStatus') setApprovalStatus('all');
                    else if (chip.key === 'requestType') setRequestType('all');
                    else if (chip.key === 'applicationStatus') setApplicationStatus('all');
                    else if (chip.key === 'source') setSource('all');
                    else if (chip.key === 'assignedTo') setAssignedTo('all');
                    else if (chip.key === 'relatedException') setRelatedException('all');
                    else if (chip.key === 'submittedDate') {
                      setSubmittedFrom('');
                      setSubmittedTo('');
                    }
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

        {/* 4. Contextual Bulk Action Bar */}
        {selectedIds.size > 0 && (
          <Card padding="sm">
            <Inline justify="between" align="center">
              <Inline gap="md" align="center">
                <Checkbox checked={isAllSelected} onChange={toggleSelectAll} />
                <strong>{selectedIds.size} selected</strong>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds(new Set(items.map((i) => i.id)))}
                >
                  Select all {totalCount}
                </Button>
              </Inline>

              <Inline gap="xs" align="center">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setBulkModalAction('assign');
                    setBulkReason('');
                  }}
                >
                  <BezentIcon name="person" size={14} /> Assign / Reassign
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setBulkModalAction('start_review');
                    setBulkReason('');
                  }}
                >
                  <BezentIcon name="play_arrow" size={14} /> Start Review
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setBulkModalAction('request_info');
                    setBulkReason('');
                  }}
                >
                  <BezentIcon name="chat" size={14} /> Request Info
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setBulkModalAction('bulk_approve');
                    setBulkReason('');
                  }}
                >
                  <BezentIcon name="check" size={14} /> Approve
                </Button>

                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setBulkModalAction('bulk_reject');
                    setBulkReason('');
                  }}
                >
                  <BezentIcon name="close" size={14} /> Reject
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setExportScope('selected');
                    setShowExportModal(true);
                  }}
                >
                  <BezentIcon name="download" size={14} /> Export Selected
                </Button>

                <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                  Clear
                </Button>
              </Inline>
            </Inline>
          </Card>
        )}

        {/* 5. Table & Right-Side Filter Push Drawer */}
        <div
          className={`bezent-att-workspace-layout ${showAdvancedFilters ? 'is-filter-open' : ''}`}
        >
          {showAdvancedFilters && (
            <RegularizationFilterPanel
              isOpen={showAdvancedFilters}
              onClose={() => setShowAdvancedFilters(false)}
              appliedFilters={appliedPanelFilters}
              onApply={handleApplyPanelFilters}
            />
          )}

          <div className="bezent-att-table-container">
            {loading ? (
              <Table compact hoverable className="bezent-table--workspace bezent-table--requests">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell className="bezent-table-col--select">
                      <Checkbox disabled />
                    </TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--employee">
                      Employee
                    </TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--workday">Workday</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--change">Request</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--submitted">
                      Submitted
                    </TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--assigned">
                      Assigned To
                    </TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--approval">Status</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                      Actions
                    </TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableSkeleton rows={8} columns={8} label="Loading regularization workspace..." />
              </Table>
            ) : error ? (
              <Alert variant="danger" title="Error Loading Requests">
                {error}
                <Button variant="secondary" onClick={loadData}>
                  Retry
                </Button>
              </Alert>
            ) : items.length === 0 ? (
              <EmptyState
                variant="attendance"
                title="No Regularization Requests Found"
                description="There are currently no attendance correction requests matching the specified filters."
              />
            ) : (
              <Card padding="none">
                <Table compact hoverable className="bezent-table--workspace bezent-table--requests">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="bezent-table-col--select">
                        <Checkbox checked={isAllSelected} onChange={toggleSelectAll} />
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--employee">
                        Employee
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--workday">
                        Workday
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--change">
                        Request
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--submitted">
                        Submitted
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--assigned">
                        Assigned To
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
                    {items.map((req) => (
                      <TableRow key={req.id}>
                        <TableCell className="bezent-table-col--select">
                          <Checkbox
                            checked={selectedIds.has(req.id)}
                            onChange={() => toggleSelectOne(req.id)}
                          />
                        </TableCell>

                        {/* Employee */}
                        <TableCell className="bezent-table-col--employee">
                          <div className="bezent-table-cell--avatar-meta">
                            <Avatar
                              initials={
                                req.employeeName ? req.employeeName.slice(0, 2).toUpperCase() : 'EM'
                              }
                              alt={req.employeeName}
                              size="sm"
                            />
                            <div className="bezent-table-meta-group">
                              <span className="bezent-table-meta-title" title={req.employeeName}>
                                {req.employeeName}
                              </span>
                              <span className="bezent-table-meta-subtitle">
                                {req.employeeCode}
                                {req.departmentName ? ` · ${req.departmentName}` : ''}
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        {/* Workday */}
                        <TableCell className="bezent-table-col--workday">
                          <span className="bezent-table-meta-title">{formatDate(req.workday)}</span>
                        </TableCell>

                        {/* Request */}
                        <TableCell className="bezent-table-col--change">
                          <span
                            className="bezent-table-meta-title"
                            title={
                              req.relatedExceptionId
                                ? `${req.requestedChange} · ${req.relatedExceptionId}`
                                : req.requestedChange
                            }
                          >
                            {REQUEST_TYPE_LABELS[req.requestType] ?? req.requestType}
                          </span>
                        </TableCell>

                        {/* Submitted */}
                        <TableCell className="bezent-table-col--submitted">
                          <span
                            className="bezent-table-meta-title"
                            title={formatDateTime(req.submittedAt)}
                          >
                            {formatDate(req.submittedAt)}
                          </span>
                        </TableCell>

                        {/* Assigned To */}
                        <TableCell className="bezent-table-col--assigned">
                          {req.assignedToName ? (
                            <span className="bezent-table-meta-title bezent-table-cell--nowrap">
                              {req.assignedToName}
                            </span>
                          ) : (
                            <span className="bezent-table-meta-subtitle">Unassigned</span>
                          )}
                        </TableCell>

                        {/* Status */}
                        <TableCell className="bezent-table-col--approval">
                          {renderApprovalBadge(req.approvalStatus, req.assignedQueue)}
                        </TableCell>

                        {/* Actions (sticky right) */}
                        <TableCell className="bezent-table-col--actions bezent-table-col--sticky-right bezent-att-col--actions-single">
                          <div className="bezent-table-row-actions bezent-att-row-actions">
                            <IconButton
                              label="View details and review"
                              variant="ghost"
                              tooltipDirection="left"
                              onClick={() => handleOpenDrawer(req.id)}
                              aria-label={`View details and review for ${req.employeeName}`}
                            >
                              <BezentIcon name="visibility" size={17} />
                            </IconButton>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

            {/* 6. Pagination Bar */}
            <Inline justify="between" align="center">
              <span className="bezent-card__desc">
                Showing {items.length > 0 ? (page - 1) * pageSize + 1 : 0} –{' '}
                {Math.min(page * pageSize, totalCount)} of {totalCount}{' '}
                {totalCount === 1 ? 'request' : 'requests'}
              </span>

              <Inline gap="sm" align="center">
                <Inline gap="xs" align="center">
                  <span className="bezent-card__desc">Rows per page:</span>
                  <Select
                    value={String(pageSize)}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    <option value="20">20</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                  </Select>
                </Inline>

                <Inline gap="xs" align="center">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <BezentIcon name="chevron_left" size={16} />
                  </Button>
                  <span className="bezent-table-meta-title">
                    {page} / {totalPages}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    <BezentIcon name="chevron_right" size={16} />
                  </Button>
                </Inline>
              </Inline>
            </Inline>
          </div>
        </div>
      </Stack>

      {/* 7. Four-Tab Review Drawer (Regularization Details) */}
      {drawerId && (
        <Modal
          title={`Regularization Details: ${drawerDetail?.requestNumber || drawerId}`}
          isOpen={true}
          onClose={handleCloseDrawer}
          variant="drawer"
          size="drawer"
          className="bezent-reg-drawer"
          headerBottom={
            drawerDetail ? (
              <div>
                <div className="bezent-reg-drawer-header-strip">
                  <Inline gap="sm" align="center">
                    <Avatar
                      initials={
                        drawerDetail.employeeName
                          ? drawerDetail.employeeName.slice(0, 2).toUpperCase()
                          : '?'
                      }
                      alt={drawerDetail.employeeName}
                      size="md"
                    />
                    <Stack gap="none">
                      <strong>{drawerDetail.employeeName}</strong>
                      <span className="bezent-card__desc">
                        {drawerDetail.employeeCode} · {drawerDetail.departmentName || 'Engineering'}
                      </span>
                    </Stack>
                  </Inline>

                  <Inline gap="xs" align="center">
                    {renderApprovalBadge(drawerDetail.approvalStatus, drawerDetail.assignedQueue)}
                    {renderApplicationBadge(drawerDetail.applicationStatus)}
                  </Inline>
                </div>

                <Tabs
                  items={[
                    { id: 'overview', label: 'Overview' },
                    { id: 'evidence', label: 'Evidence' },
                    { id: 'decision', label: 'Decision' },
                    { id: 'history', label: 'History' },
                  ]}
                  activeId={drawerTab}
                  onChange={(tabId) => setDrawerTab(tabId as typeof drawerTab)}
                />
              </div>
            ) : undefined
          }
        >
          {drawerLoading || !drawerDetail ? (
            <LoadingState label="Loading request intelligence..." />
          ) : (
            <Stack gap="md">
              {/* Tab 1: Overview */}
              {drawerTab === 'overview' && (
                <Stack gap="md">
                  {/* Highlighted Before -> After Correction Strip */}
                  <div className="bezent-reg-comparison">
                    <Inline justify="between" align="center">
                      <span className="bezent-table-meta-title">Requested Correction</span>
                      <span className="bezent-card__desc">
                        {formatDate(drawerDetail.workday)} ·{' '}
                        {REQUEST_TYPE_LABELS[drawerDetail.requestType]}
                      </span>
                    </Inline>
                    <div className="bezent-reg-comparison__grid">
                      <div className="bezent-reg-comparison__box">
                        <span className="bezent-card__desc">Recorded</span>
                        <strong>
                          {drawerDetail.recordedCheckIn || drawerDetail.recordedCheckOut
                            ? `${drawerDetail.recordedCheckIn || '—'} – ${drawerDetail.recordedCheckOut || '—'}`
                            : 'No punches recorded'}
                        </strong>
                      </div>
                      <span className="bezent-reg-comparison__arrow" aria-hidden="true">
                        <BezentIcon name="arrowRight" size={16} />
                      </span>
                      <div className="bezent-reg-comparison__box bezent-reg-comparison__box--proposed">
                        <span className="bezent-card__desc">Proposed</span>
                        <strong>
                          {drawerDetail.proposedCheckIn || drawerDetail.proposedCheckOut
                            ? `${drawerDetail.proposedCheckIn || '—'} – ${drawerDetail.proposedCheckOut || '—'}`
                            : drawerDetail.requestedChange}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Clean Vertical Approval Workflow Stepper */}
                  <Card padding="sm">
                    <Stack gap="sm">
                      <Inline justify="between" align="center">
                        <span className="bezent-table-meta-title">Approval Workflow</span>
                        <Badge
                          variant={
                            drawerDetail.approvalStatus === 'approved'
                              ? 'success'
                              : drawerDetail.approvalStatus === 'rejected'
                                ? 'danger'
                                : drawerDetail.approvalStatus === 'cancelled' ||
                                    drawerDetail.approvalStatus === 'draft'
                                  ? 'neutral'
                                  : 'warning'
                          }
                        >
                          {drawerDetail.approvalStatus === 'approved'
                            ? 'Workflow Completed'
                            : drawerDetail.approvalStatus === 'rejected'
                              ? 'Request Rejected'
                              : drawerDetail.approvalStatus === 'cancelled'
                                ? 'Cancelled'
                                : drawerDetail.approvalStatus === 'draft'
                                  ? 'Draft'
                                  : drawerDetail.assignedQueue === 'manager_queue'
                                    ? 'Stage 1 of 2'
                                    : 'Stage 2 of 2'}
                        </Badge>
                      </Inline>

                      <div className="bezent-reg-stepper">
                        {/* Step 1 */}
                        <div className="bezent-reg-step">
                          <div className="bezent-reg-step__rail">
                            <span className="bezent-reg-step__dot bezent-reg-step__dot--done">
                              ✓
                            </span>
                            <span className="bezent-reg-step__line" />
                          </div>
                          <div className="bezent-reg-step__body">
                            <div className="bezent-reg-step__head">
                              <strong>1. Employee Submission</strong>
                              <span className="bezent-card__desc">
                                {formatDateTime(drawerDetail.submittedAt)}
                              </span>
                            </div>
                            <span className="bezent-card__desc">
                              Source: {drawerDetail.source.toUpperCase()}
                            </span>
                          </div>
                        </div>

                        {/* Step 2 */}
                        {(() => {
                          const isMgrPending =
                            drawerDetail.assignedQueue === 'manager_queue' &&
                            drawerDetail.approvalStatus === 'submitted';
                          const isMgrRejected =
                            drawerDetail.approvalStatus === 'rejected' &&
                            drawerDetail.assignedQueue === 'manager_queue';
                          const isCancelledEarly = drawerDetail.approvalStatus === 'cancelled';
                          const dotClass = isMgrRejected
                            ? 'bezent-reg-step__dot--danger'
                            : isMgrPending
                              ? 'bezent-reg-step__dot--active'
                              : isCancelledEarly
                                ? ''
                                : 'bezent-reg-step__dot--done';
                          return (
                            <div className="bezent-reg-step">
                              <div className="bezent-reg-step__rail">
                                <span className={`bezent-reg-step__dot ${dotClass}`}>
                                  {isMgrRejected
                                    ? '✕'
                                    : isMgrPending || isCancelledEarly
                                      ? '2'
                                      : '✓'}
                                </span>
                                <span className="bezent-reg-step__line" />
                              </div>
                              <div className="bezent-reg-step__body">
                                <div className="bezent-reg-step__head">
                                  <strong>2. Manager Review</strong>
                                  <span className="bezent-card__desc">
                                    {drawerDetail.assignedToName || 'Reporting Manager'}
                                  </span>
                                </div>
                                <span className="bezent-card__desc">
                                  {isMgrPending
                                    ? 'Awaiting Manager decision'
                                    : isMgrRejected
                                      ? 'Rejected at Stage 1'
                                      : isCancelledEarly
                                        ? 'Closed before completion'
                                        : 'Stage 1 Approved'}
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Step 3 */}
                        {(() => {
                          const isApproved = drawerDetail.approvalStatus === 'approved';
                          const isHrRejected =
                            drawerDetail.approvalStatus === 'rejected' &&
                            drawerDetail.assignedQueue !== 'manager_queue';
                          const isCancelled = drawerDetail.approvalStatus === 'cancelled';
                          const isHrPending =
                            !isCancelled &&
                            !isApproved &&
                            !isHrRejected &&
                            (drawerDetail.assignedQueue === 'hr_queue' ||
                              drawerDetail.assignedQueue === 'hr_unassigned');
                          const dotClass = isApproved
                            ? 'bezent-reg-step__dot--done'
                            : isHrRejected
                              ? 'bezent-reg-step__dot--danger'
                              : isHrPending
                                ? 'bezent-reg-step__dot--active'
                                : '';
                          return (
                            <div className="bezent-reg-step">
                              <div className="bezent-reg-step__rail">
                                <span className={`bezent-reg-step__dot ${dotClass}`}>
                                  {isApproved ? '✓' : isHrRejected ? '✕' : '3'}
                                </span>
                              </div>
                              <div className="bezent-reg-step__body">
                                <div className="bezent-reg-step__head">
                                  <strong>3. HR Final Review & Apply</strong>
                                  <span className="bezent-card__desc">
                                    Application:{' '}
                                    {drawerDetail.applicationStatus === 'not_applicable'
                                      ? 'Not Applicable'
                                      : drawerDetail.applicationStatus.replace(/_/g, ' ')}
                                  </span>
                                </div>
                                <span className="bezent-card__desc">
                                  {isCancelled
                                    ? 'Cancelled'
                                    : isApproved
                                      ? 'Approved & Applied'
                                      : isHrRejected
                                        ? 'Rejected at Stage 2'
                                        : isHrPending
                                          ? 'Awaiting HR validation & apply'
                                          : 'Pending Manager Stage 1'}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </Stack>
                  </Card>

                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-table-meta-title">Request Details</span>
                      <Grid columns={2} gap="sm">
                        <Stack gap="none">
                          <span className="bezent-card__desc">Submitted At</span>
                          <span>{formatDateTime(drawerDetail.submittedAt)}</span>
                        </Stack>
                        <Stack gap="none">
                          <span className="bezent-card__desc">Assigned Reviewer</span>
                          <span>{drawerDetail.assignedToName || 'Unassigned'}</span>
                        </Stack>
                        <Stack gap="none">
                          <span className="bezent-card__desc">Review Queue</span>
                          <strong>
                            {drawerDetail.assignedQueue === 'manager_queue'
                              ? 'Manager Review Queue'
                              : drawerDetail.assignedQueue === 'hr_queue'
                                ? 'HR Review Queue'
                                : drawerDetail.assignedQueue === 'hr_unassigned'
                                  ? 'Unassigned HR Queue'
                                  : drawerDetail.assignedQueue || 'Direct Review'}
                          </strong>
                        </Stack>
                        <Stack gap="none">
                          <span className="bezent-card__desc">Related Exception</span>
                          <span>{drawerDetail.relatedExceptionId || '—'}</span>
                        </Stack>
                      </Grid>
                    </Stack>
                  </Card>

                  {/* Employee Reason */}
                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-table-meta-title">Employee Reason</span>
                      <p className="bezent-card__desc">{drawerDetail.reason}</p>
                    </Stack>
                  </Card>

                  {/* Attachments */}
                  {drawerDetail.evidenceAttachments.length > 0 && (
                    <Card padding="sm">
                      <Stack gap="xs">
                        <span className="bezent-table-meta-title">
                          Attachments ({drawerDetail.evidenceAttachments.length})
                        </span>
                        {drawerDetail.evidenceAttachments.map((att, idx) => (
                          <Inline key={idx} justify="between" align="center">
                            <Inline gap="xs" align="center">
                              <BezentIcon name="attachment" size={16} />
                              <span>{att.name}</span>
                              <span className="bezent-card__desc">({att.size})</span>
                            </Inline>
                            <BezentIcon name="download" size={16} />
                          </Inline>
                        ))}
                      </Stack>
                    </Card>
                  )}

                  {/* Quick Actions (hidden for terminal statuses) */}
                  {drawerDetail.approvalStatus !== 'cancelled' &&
                    drawerDetail.approvalStatus !== 'rejected' &&
                    drawerDetail.approvalStatus !== 'approved' && (
                      <Card padding="sm">
                        <Stack gap="xs">
                          <span className="bezent-table-meta-title">Quick Actions</span>
                          <Inline gap="sm">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={drawerActionLoading}
                              onClick={() => handleQuickAssign('usr_demo_hr_01')}
                            >
                              Assign / Reassign
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={drawerActionLoading}
                              onClick={handleQuickStartReview}
                            >
                              Start Review
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={drawerActionLoading}
                              onClick={() => setDrawerTab('decision')}
                            >
                              Request More Info
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={drawerActionLoading}
                              onClick={() => setDrawerTab('decision')}
                            >
                              Review & Decide
                            </Button>
                          </Inline>
                        </Stack>
                      </Card>
                    )}
                </Stack>
              )}

              {/* Tab 2: Evidence */}
              {drawerTab === 'evidence' && (
                <Stack gap="md">
                  <div className="bezent-reg-comparison">
                    <span className="bezent-table-meta-title">Original vs Proposed Timings</span>
                    <div className="bezent-reg-comparison__grid">
                      <div className="bezent-reg-comparison__box">
                        <span className="bezent-card__desc">Recorded Attendance</span>
                        <strong>
                          {drawerDetail.recordedCheckIn || drawerDetail.recordedCheckOut
                            ? `${drawerDetail.recordedCheckIn || '—'} – ${drawerDetail.recordedCheckOut || '—'}`
                            : 'No punches recorded'}
                        </strong>
                        <span className="bezent-card__desc">
                          Status:{' '}
                          {(drawerDetail.recordedStatus || 'Absent')
                            .replace(/_/g, ' ')
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>
                      </div>
                      <span className="bezent-reg-comparison__arrow" aria-hidden="true">
                        <BezentIcon name="arrowRight" size={16} />
                      </span>
                      <div className="bezent-reg-comparison__box bezent-reg-comparison__box--proposed">
                        <span className="bezent-card__desc">Requested Correction</span>
                        <strong>
                          {drawerDetail.proposedCheckIn || drawerDetail.proposedCheckOut
                            ? `${drawerDetail.proposedCheckIn || '—'} – ${drawerDetail.proposedCheckOut || '—'}`
                            : drawerDetail.requestedChange}
                        </strong>
                        <span className="bezent-card__desc">
                          {REQUEST_TYPE_LABELS[drawerDetail.requestType]}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Punch Timeline */}
                  <Card padding="sm">
                    <Stack gap="xs">
                      <span className="bezent-table-meta-title">Biometric Punch Timeline</span>
                      {drawerDetail.evidenceContext.punchTimeline.length === 0 ? (
                        <span className="bezent-card__desc">
                          No raw biometric or web punch events recorded on this workday.
                        </span>
                      ) : (
                        drawerDetail.evidenceContext.punchTimeline.map((p) => (
                          <Inline key={p.id} justify="between" align="center">
                            <span>{new Date(p.punchTime).toLocaleTimeString()}</span>
                            <Badge variant="neutral">{p.punchType.toUpperCase()}</Badge>
                            <span className="bezent-card__desc">{p.source}</span>
                            <span>{p.workLocation}</span>
                          </Inline>
                        ))
                      )}
                    </Stack>
                  </Card>

                  {/* Shift & Policy Rules */}
                  <Card padding="sm">
                    <Grid columns={2} gap="sm">
                      <Stack gap="none">
                        <span className="bezent-card__desc">Assigned Shift</span>
                        <strong>{drawerDetail.evidenceContext.shiftSchedule?.name || '—'}</strong>
                        {drawerDetail.evidenceContext.shiftSchedule?.name &&
                          !drawerDetail.evidenceContext.shiftSchedule.name.includes('(') && (
                            <span className="bezent-card__desc">
                              {drawerDetail.evidenceContext.shiftSchedule?.startTime} –{' '}
                              {drawerDetail.evidenceContext.shiftSchedule?.endTime}
                            </span>
                          )}
                      </Stack>
                      <Stack gap="none">
                        <span className="bezent-card__desc">Payroll Lock State</span>
                        <strong>
                          {drawerDetail.evidenceContext.payrollLockState.isLocked
                            ? 'Locked for Payroll'
                            : 'Open (Not Locked)'}
                        </strong>
                      </Stack>
                    </Grid>
                  </Card>
                </Stack>
              )}

              {/* Tab 3: Decision */}
              {drawerTab === 'decision' && (
                <Stack gap="md">
                  {drawerDetail.approvalStatus === 'cancelled' ||
                  drawerDetail.approvalStatus === 'rejected' ||
                  drawerDetail.approvalStatus === 'approved' ? (
                    <Alert variant="info" title="Decision Locked">
                      This request is already <strong>{drawerDetail.approvalStatus}</strong> and can
                      no longer be modified.
                    </Alert>
                  ) : (
                    <Card padding="sm">
                      <Stack gap="sm">
                        <span className="bezent-table-meta-title">Reviewer Decision</span>

                        <Inline gap="md">
                          <label>
                            <input
                              type="radio"
                              name="decision"
                              value="approved"
                              checked={decisionType === 'approved'}
                              onChange={() => setDecisionType('approved')}
                            />{' '}
                            <strong>Approve Request</strong>
                          </label>
                          <label>
                            <input
                              type="radio"
                              name="decision"
                              value="rejected"
                              checked={decisionType === 'rejected'}
                              onChange={() => setDecisionType('rejected')}
                            />{' '}
                            <strong>Reject Request</strong>
                          </label>
                          <label>
                            <input
                              type="radio"
                              name="decision"
                              value="clarify"
                              checked={decisionType === 'clarify'}
                              onChange={() => setDecisionType('clarify')}
                            />{' '}
                            <strong>Request More Info</strong>
                          </label>
                        </Inline>

                        <Stack gap="xs">
                          <span className="bezent-card__desc">
                            {decisionType === 'rejected'
                              ? 'Rejection Reason (Mandatory):'
                              : decisionType === 'clarify'
                                ? 'Questions / Clarification Needed from Employee (Mandatory):'
                                : 'Approval Notes / Justification (Optional):'}
                          </span>
                          <Input
                            placeholder="Enter decision rationale or reviewer instructions..."
                            value={decisionNotes}
                            onChange={(e) => setDecisionNotes(e.target.value)}
                          />
                        </Stack>

                        <Inline justify="end">
                          <Button
                            variant={decisionType === 'rejected' ? 'danger' : 'primary'}
                            disabled={drawerActionLoading}
                            onClick={handleDrawerDecision}
                          >
                            {decisionType === 'approved'
                              ? 'Confirm & Apply Approval'
                              : decisionType === 'rejected'
                                ? 'Confirm Rejection'
                                : 'Send Clarification Request'}
                          </Button>
                        </Inline>
                      </Stack>
                    </Card>
                  )}
                </Stack>
              )}

              {/* Tab 4: History */}
              {drawerTab === 'history' && (
                <Card padding="sm">
                  <Stack gap="sm">
                    <span className="bezent-table-meta-title">Audit History</span>
                    {drawerDetail.audits.map((a) => (
                      <Card key={a.id} padding="sm">
                        <Inline justify="between" align="center">
                          <Stack gap="none">
                            <strong>{a.action.toUpperCase()}</strong>
                            <span className="bezent-card__desc">{a.notes}</span>
                          </Stack>
                          <Stack gap="none" align="end">
                            <span>{formatDateTime(a.createdAt)}</span>
                            <span className="bezent-card__desc">By {a.actorName}</span>
                          </Stack>
                        </Inline>
                      </Card>
                    ))}
                  </Stack>
                </Card>
              )}
            </Stack>
          )}
        </Modal>
      )}

      {/* 8. Dynamic New Request Modal */}
      {showNewModal && (
        <Modal
          title="Submit Attendance Regularization Request"
          isOpen={true}
          onClose={() => setShowNewModal(false)}
        >
          <Stack gap="md">
            {formError && <Alert variant="danger">{formError}</Alert>}

            <Grid columns={2} gap="sm">
              <Stack gap="xs">
                <span className="bezent-card__desc">Employee</span>
                <Select
                  value={formEmployeeId}
                  onChange={(e) => setFormEmployeeId(e.target.value)}
                  options={[
                    { value: '', label: 'Select Employee' },
                    ...employeesList.map((emp) => ({
                      value: emp.id,
                      label:
                        `${emp.firstName} ${emp.lastName ?? ''} (${emp.employeeNumber})`.trim(),
                    })),
                  ]}
                />
              </Stack>

              <Stack gap="xs">
                <span className="bezent-card__desc">Workday Date</span>
                <LocaleDatePicker value={formWorkday} onChange={(val) => setFormWorkday(val)} />
              </Stack>
            </Grid>

            <Stack gap="xs">
              <span className="bezent-card__desc">Request Type</span>
              <Select
                value={formType}
                onChange={(e) => setFormType(e.target.value as RegularizationRequestType)}
              >
                <option value="missing_in">Missing IN Punch</option>
                <option value="missing_out">Missing OUT Punch</option>
                <option value="incorrect_time">Incorrect Punch Time</option>
                <option value="status_correction">Attendance Status Correction</option>
                <option value="worked_hours">Worked Hours Discrepancy</option>
                <option value="both_missing">Both IN & OUT Missing</option>
                <option value="wrong_direction">Wrong Punch Direction</option>
              </Select>
            </Stack>

            {/* Dynamic Fields */}
            {(formType === 'missing_in' ||
              formType === 'both_missing' ||
              formType === 'incorrect_time') && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Proposed Check-IN Time</span>
                <Input
                  type="time"
                  value={formProposedIn}
                  onChange={(e) => setFormProposedIn(e.target.value)}
                />
              </Stack>
            )}

            {(formType === 'missing_out' ||
              formType === 'both_missing' ||
              formType === 'incorrect_time') && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Proposed Check-OUT Time</span>
                <Input
                  type="time"
                  value={formProposedOut}
                  onChange={(e) => setFormProposedOut(e.target.value)}
                />
              </Stack>
            )}

            {formType === 'status_correction' && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Proposed Status Classification</span>
                <Select
                  value={formProposedStatus}
                  onChange={(e) => setFormProposedStatus(e.target.value)}
                >
                  <option value="present">Present (Full Day)</option>
                  <option value="half_day">Half Day</option>
                  <option value="on_leave">On Leave</option>
                </Select>
              </Stack>
            )}

            {formType === 'worked_hours' && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Claimed Worked Hours</span>
                <Input
                  type="number"
                  step="0.5"
                  value={formClaimedHours}
                  onChange={(e) => setFormClaimedHours(e.target.value)}
                />
              </Stack>
            )}

            {formType === 'wrong_direction' && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Corrected Punch Direction</span>
                <Select value={formDirection} onChange={(e) => setFormDirection(e.target.value)}>
                  <option value="IN">Treat as Check-IN</option>
                  <option value="OUT">Treat as Check-OUT</option>
                </Select>
              </Stack>
            )}

            {/* Eligibility Preview Banner */}
            {eligibilityResult && (
              <Alert
                variant={eligibilityResult.eligible ? 'success' : 'danger'}
                title={
                  eligibilityResult.eligible
                    ? 'Eligible for Submission'
                    : 'Ineligible for Submission'
                }
              >
                {eligibilityResult.eligible
                  ? 'All 11 enterprise validation rules passed.'
                  : eligibilityResult.reasons.join(' ')}
              </Alert>
            )}

            <Stack gap="xs">
              <span className="bezent-card__desc">Reason for Correction (Mandatory)</span>
              <Input
                placeholder="Explain the missed punch or timing discrepancy..."
                value={formReason}
                onChange={(e) => setFormReason(e.target.value)}
              />
            </Stack>

            <Stack gap="xs">
              <span className="bezent-card__desc">Linked Exception ID (Optional)</span>
              <Input
                placeholder="Optional exception reference"
                value={formExceptionId}
                onChange={(e) => setFormExceptionId(e.target.value)}
              />
            </Stack>

            <Inline justify="end" gap="sm">
              <Button
                variant="secondary"
                disabled={formSubmitting}
                onClick={() => handleCreateSubmit(true)}
              >
                Save Draft
              </Button>
              <Button
                variant="primary"
                disabled={formSubmitting}
                onClick={() => handleCreateSubmit(false)}
              >
                Review & Submit
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* 9. Bulk Action Execution Modal */}
      {bulkModalAction && (
        <Modal
          title={`Bulk Operation: ${bulkModalAction.replace('_', ' ').toUpperCase()}`}
          isOpen={true}
          onClose={() => setBulkModalAction(null)}
        >
          <Stack gap="md">
            <span>
              You have selected <strong>{selectedIds.size}</strong> requests to execute{' '}
              <strong>{bulkModalAction}</strong>.
            </span>

            {bulkModalAction === 'bulk_approve' && (
              <Alert variant="warning" title="Controlled Bulk Approval Safety Gate">
                Per enterprise policy, only low-risk, unlocked, non-conflicting requests will be
                approved. Complex cases (both punches missing, status overrides, locked workdays)
                will be skipped for individual review.
              </Alert>
            )}

            {bulkModalAction === 'assign' && (
              <Stack gap="xs">
                <span className="bezent-card__desc">Assign To Reviewer:</span>
                <Input
                  value={bulkAssignee}
                  onChange={(e) => setBulkAssignee(e.target.value)}
                  placeholder="Reviewer User ID"
                />
              </Stack>
            )}

            <Stack gap="xs">
              <span className="bezent-card__desc">Reason / Notes:</span>
              <Input
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                placeholder="Enter justification..."
              />
            </Stack>

            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setBulkModalAction(null)}>
                Cancel
              </Button>
              <Button
                variant={bulkModalAction === 'bulk_reject' ? 'danger' : 'primary'}
                disabled={bulkSubmitting}
                onClick={handleBulkExecute}
              >
                Confirm Bulk Action
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* 10. Bulk Result Summary Report Modal */}
      {bulkResultReport && (
        <Modal
          title="Bulk Operation Report"
          isOpen={true}
          onClose={() => setBulkResultReport(null)}
        >
          <Stack gap="md">
            <Alert variant="info">
              Succeeded: {bulkResultReport.succeeded.length} | Skipped:{' '}
              {bulkResultReport.skipped.length} | Failed: {bulkResultReport.failed.length}
            </Alert>

            {bulkResultReport.skipped.length > 0 && (
              <Stack gap="xs">
                <strong>Skipped Requests (Safety Enforced):</strong>
                {bulkResultReport.skipped.map((s, idx) => (
                  <span key={idx} className="bezent-card__desc">
                    • Request {s.id}: {s.reason}
                  </span>
                ))}
              </Stack>
            )}

            <Inline justify="end">
              <Button variant="primary" onClick={() => setBulkResultReport(null)}>
                Done
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* 11. Export Modal */}
      {showExportModal && (
        <Modal
          title="Export Regularization Register"
          isOpen={true}
          onClose={() => setShowExportModal(false)}
        >
          <Stack gap="md">
            <Stack gap="xs">
              <span className="bezent-card__desc">Export Scope</span>
              <Inline gap="md">
                <label>
                  <input
                    type="radio"
                    name="scope"
                    value="filtered"
                    checked={exportScope === 'filtered'}
                    onChange={() => setExportScope('filtered')}
                  />{' '}
                  All Filtered Requests ({totalCount})
                </label>
                <label>
                  <input
                    type="radio"
                    name="scope"
                    value="selected"
                    checked={exportScope === 'selected'}
                    onChange={() => setExportScope('selected')}
                    disabled={selectedIds.size === 0}
                  />{' '}
                  Selected Requests ({selectedIds.size})
                </label>
              </Inline>
            </Stack>

            <Stack gap="xs">
              <span className="bezent-card__desc">Export Format</span>
              <Inline gap="md">
                <label>
                  <input
                    type="radio"
                    name="format"
                    value="csv"
                    checked={exportFormat === 'csv'}
                    onChange={() => setExportFormat('csv')}
                  />{' '}
                  CSV (Standard)
                </label>
                <label>
                  <input
                    type="radio"
                    name="format"
                    value="excel"
                    checked={exportFormat === 'excel'}
                    onChange={() => setExportFormat('excel')}
                  />{' '}
                  Excel Spreadsheet
                </label>
              </Inline>
            </Stack>

            <Alert variant="info">
              Export data includes RFC-4180 formula-injection defense and tenant isolation.
            </Alert>

            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setShowExportModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={exporting} onClick={handleExportExecute}>
                Download Register
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}
    </Page>
  );
}
