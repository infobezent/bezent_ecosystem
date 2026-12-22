import { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../../../platform/toast';
import { useSearchParams } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Toolbar,
  Card,
  Stack,
  Inline,
  Button,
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
  LoadingState,
  Alert,
  EmptyState,
  Avatar,
  IconButton,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  ATTENDANCE_STATUS_CONFIG,
  getAttendanceStatusConfig,
} from '../utils/attendanceStatusConfig';
import { useAuthorization } from '../../../../platform/auth';
import { AttendanceSectionTabs } from '../components/AttendanceSectionTabs';
import { AttendanceImportModal } from '../components/import';
import { RequestStatStrip } from '../components/RequestStatStrip';
import {
  fetchDailyAttendanceLogV1,
  fetchEmployeeDailyDetail,
  submitManualCorrection,
  recalculateDailyAttendance,
  bulkFinalizeDailyAttendance,
  downloadAttendanceCsv,
  fetchGeneralSettings,
} from '../api/attendanceApi';
import { fetchDepartments, fetchWorkLocations } from '../../api/organizationMastersApi';
import { getAvatarColor } from '../../employees/model/employeeModel';
import type {
  DailyAttendanceItem,
  DailyLogSummaryCounters,
  DailyLogEmployeeDetail,
  AttendanceGeneralSettings,
} from '../types/attendance.types';
import {
  AttendanceFilterPanel,
  type AttendanceFilterState,
  EMPTY_ATTENDANCE_FILTER_STATE,
  countActiveAttendanceFilters,
} from '../components/AttendanceFilterPanel';

export function DailyAttendanceLogPage() {
  const toast = useToast();
  const { can } = useAuthorization();
  const canCorrect = can('hrms.attendance.correct');
  const [searchParams, setSearchParams] = useSearchParams();

  // Helper to update searchParams while preserving existing query parameters
  const updateSearchParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // Primary Filters (initialized from URL search parameters if available)
  const [date, setDate] = useState(
    () => searchParams.get('date') || new Date().toISOString().slice(0, 10),
  );
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '');
  const [appliedFilters, setAppliedFilters] = useState<AttendanceFilterState>(() => ({
    departmentId: searchParams.get('departmentId') || '',
    status: searchParams.get('status') || '',
    shiftRef: searchParams.get('shiftRef') || '',
    locationId: searchParams.get('locationId') || '',
    processingState: searchParams.get('processingState') || '',
    indicator: searchParams.get('indicator') || '',
    punchSource: searchParams.get('punchSource') || '',
  }));
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Sync state when URL searchParams update
  useEffect(() => {
    const pDate = searchParams.get('date');
    if (pDate && pDate !== date) setDate(pDate);

    const nextFilters: AttendanceFilterState = {
      departmentId: searchParams.get('departmentId') || '',
      status: searchParams.get('status') || '',
      shiftRef: searchParams.get('shiftRef') || '',
      locationId: searchParams.get('locationId') || '',
      processingState: searchParams.get('processingState') || '',
      indicator: searchParams.get('indicator') || '',
      punchSource: searchParams.get('punchSource') || '',
    };
    setAppliedFilters((prev) => {
      if (
        prev.departmentId === nextFilters.departmentId &&
        prev.status === nextFilters.status &&
        prev.shiftRef === nextFilters.shiftRef &&
        prev.locationId === nextFilters.locationId &&
        prev.processingState === nextFilters.processingState &&
        prev.indicator === nextFilters.indicator &&
        prev.punchSource === nextFilters.punchSource
      ) {
        return prev;
      }
      return nextFilters;
    });
  }, [searchParams]);

  // Sorting & Pagination
  const [sortBy, setSortBy] = useState<
    'name' | 'code' | 'department' | 'checkIn' | 'checkOut' | 'workedHours' | 'status'
  >('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const limit = 25;

  // Data & State
  const [items, setItems] = useState<DailyAttendanceItem[]>([]);
  const [counters, setCounters] = useState<DailyLogSummaryCounters>({
    scheduled: 0,
    present: 0,
    absent: 0,
    onLeave: 0,
    onDuty: 0,
    pendingReview: 0,
  });
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Auxiliary Options
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [workLocations, setWorkLocations] = useState<Array<{ id: string; name: string }>>([]);
  const [generalSettings, setGeneralSettings] = useState<AttendanceGeneralSettings | null>(null);

  // Row Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Employee Detail Drawer State
  const [drawerEmployeeId, setDrawerEmployeeId] = useState<string | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<DailyLogEmployeeDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'summary' | 'timeline' | 'records' | 'history'>(
    'summary',
  );

  // Edit Attendance / Manual Adjustment Modal State
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<DailyAttendanceItem | null>(null);
  const [manualEmployeeId, setManualEmployeeId] = useState('');
  const [checkInTime, setCheckInTime] = useState('');
  const [checkOutTime, setCheckOutTime] = useState('');
  const [workLocation, setWorkLocation] = useState('office');
  const [correctionReason, setCorrectionReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [manualStatus, setManualStatus] = useState<string>('present');
  const [halfDaySession, setHalfDaySession] = useState<'first_half' | 'second_half'>('first_half');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Finalize Day Bulk Sign-off State
  const [finalizeModalOpen, setFinalizeModalOpen] = useState(false);
  const [finalizingDay, setFinalizingDay] = useState(false);

  // Bulk Operations State
  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  // Standalone Punch Bulk Import Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load auxiliary options on mount
  useEffect(() => {
    fetchDepartments({ status: 'active' })
      .then((depts) => setDepartments(depts.map((d) => ({ id: d.id, name: d.name }))))
      .catch(() => setDepartments([]));

    fetchWorkLocations({ status: 'active' })
      .then((locs) => setWorkLocations(locs.map((l) => ({ id: l.id, name: l.name }))))
      .catch(() => setWorkLocations([]));

    fetchGeneralSettings()
      .then((settings) => setGeneralSettings(settings))
      .catch(() => setGeneralSettings(null));
  }, []);

  // Fetch daily attendance records
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDailyAttendanceLogV1({
        date,
        departmentId: appliedFilters.departmentId || undefined,
        status: appliedFilters.status || undefined,
        search: debouncedSearch || undefined,
        processingState: appliedFilters.processingState || undefined,
        shiftRef: appliedFilters.shiftRef || undefined,
        locationId: appliedFilters.locationId || undefined,
        indicator: appliedFilters.indicator || undefined,
        punchSource: appliedFilters.punchSource || undefined,
        page,
        limit,
        sortBy,
        sortOrder,
      });
      setItems(res.data);
      setCounters(res.counters);
      setTotalCount(res.total);
      setTotalPages(res.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load daily attendance records');
    } finally {
      setLoading(false);
    }
  }, [date, appliedFilters, debouncedSearch, page, limit, sortBy, sortOrder]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Date Navigation Handlers with query persistence (Requirement 5)
  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    updateSearchParams({ date: newDate });
    setPage(1);
  };

  const handlePrevDay = () => {
    const d = new Date(date);
    d.setDate(d.getDate() - 1);
    handleDateChange(d.toISOString().slice(0, 10));
  };

  const handleNextDay = () => {
    const d = new Date(date);
    d.setDate(d.getDate() + 1);
    handleDateChange(d.toISOString().slice(0, 10));
  };

  const handleToday = () => {
    handleDateChange(new Date().toISOString().slice(0, 10));
  };

  // Filter Update and Clear Handlers (Requirement 4 & 5)
  const updateFiltersAndUrl = (newFilters: AttendanceFilterState) => {
    setAppliedFilters(newFilters);
    updateSearchParams({
      departmentId: newFilters.departmentId || undefined,
      status: newFilters.status || undefined,
      shiftRef: newFilters.shiftRef || undefined,
      locationId: newFilters.locationId || undefined,
      processingState: newFilters.processingState || undefined,
      indicator: newFilters.indicator || undefined,
      punchSource: newFilters.punchSource || undefined,
    });
    setPage(1);
  };

  const removeDepartmentFilter = (id: string) => {
    const current = appliedFilters.departmentId.split(',').filter(Boolean);
    const updated = current.filter((x) => x !== id).join(',');
    updateFiltersAndUrl({ ...appliedFilters, departmentId: updated });
  };

  const removeStatusFilter = (st: string) => {
    const current = appliedFilters.status.split(',').filter(Boolean);
    const updated = current.filter((x) => x !== st).join(',');
    updateFiltersAndUrl({ ...appliedFilters, status: updated });
  };

  const removeShiftFilter = (sh: string) => {
    const current = appliedFilters.shiftRef.split(',').filter(Boolean);
    const updated = current.filter((x) => x !== sh).join(',');
    updateFiltersAndUrl({ ...appliedFilters, shiftRef: updated });
  };

  const removeLocationFilter = (locId: string) => {
    const current = appliedFilters.locationId.split(',').filter(Boolean);
    const updated = current.filter((x) => x !== locId).join(',');
    updateFiltersAndUrl({ ...appliedFilters, locationId: updated });
  };

  const activeSingleStatus = (() => {
    const parts = appliedFilters.status
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length === 1 ? parts[0] : null;
  })();

  const handleCounterClick = (
    targetStatus: 'scheduled' | 'present' | 'absent' | 'on_leave' | 'on_duty' | 'pending_review',
  ) => {
    const isAlreadyActive = activeSingleStatus === targetStatus;
    updateFiltersAndUrl({
      ...appliedFilters,
      status: isAlreadyActive ? '' : targetStatus,
    });
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setAppliedFilters(EMPTY_ATTENDANCE_FILTER_STATE);
    updateSearchParams({
      departmentId: undefined,
      status: undefined,
      shiftRef: undefined,
      locationId: undefined,
      processingState: undefined,
      indicator: undefined,
      punchSource: undefined,
      search: undefined,
    });
    setSelectedIds(new Set());
    setPage(1);
  };

  // Open Employee Detail Drawer
  const handleOpenDrawer = async (
    employeeId: string,
    initialTab: 'summary' | 'timeline' | 'records' | 'history' = 'summary',
  ) => {
    setDrawerEmployeeId(employeeId);
    setDrawerTab(initialTab);
    setDrawerLoading(true);
    setDrawerError(null);
    try {
      const detail = await fetchEmployeeDailyDetail(employeeId, date);
      setDrawerDetail(detail);
    } catch (err: unknown) {
      setDrawerError(
        err instanceof Error ? err.message : 'Failed to load employee daily attendance detail',
      );
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleCloseDrawer = () => {
    setDrawerEmployeeId(null);
    setDrawerDetail(null);
  };

  // Manual Adjustment / Edit Attendance Handlers
  const handleOpenManualEntry = (record?: DailyAttendanceItem) => {
    if (record) {
      setSelectedRecord(record);
      setManualEmployeeId(record.employeeId);
      const isHalfDay = record.status === 'half_day';
      const isSecondHalf =
        isHalfDay && Boolean(record.checkInTime && record.checkInTime >= '13:00');
      setHalfDaySession(isSecondHalf ? 'second_half' : 'first_half');
      if (isHalfDay) {
        setCheckInTime(record.checkInTime ?? (isSecondHalf ? '14:00' : '09:00'));
        setCheckOutTime(record.checkOutTime ?? (isSecondHalf ? '18:00' : '13:00'));
      } else if (record.status === 'absent' || record.status === 'on_leave') {
        setCheckInTime(record.checkInTime ?? '');
        setCheckOutTime(record.checkOutTime ?? '');
      } else {
        setCheckInTime(record.checkInTime ?? '09:00');
        setCheckOutTime(record.checkOutTime ?? '18:00');
      }
      setWorkLocation(record.workLocation ?? 'office');
      setManualStatus(record.status ?? 'present');
      setRemarks(record.notes ?? '');
    } else {
      setSelectedRecord(null);
      setManualEmployeeId('');
      setCheckInTime('09:00');
      setCheckOutTime('18:00');
      setWorkLocation('office');
      setManualStatus('present');
      setHalfDaySession('first_half');
      setRemarks('');
    }
    setCorrectionReason('');
    setModalError(null);
    setManualEntryOpen(true);
  };

  const handleManualStatusChange = (newStatus: string) => {
    setManualStatus(newStatus);
    if (newStatus === 'half_day') {
      if (halfDaySession === 'second_half') {
        setCheckInTime('14:00');
        setCheckOutTime('18:00');
      } else {
        setCheckInTime('09:00');
        setCheckOutTime('13:00');
      }
    } else if (
      newStatus === 'present' ||
      newStatus === 'work_from_home' ||
      newStatus === 'on_duty'
    ) {
      setCheckInTime('09:00');
      setCheckOutTime('18:00');
    } else if (newStatus === 'absent' || newStatus === 'on_leave') {
      setCheckInTime('');
      setCheckOutTime('');
    }
  };

  const handleSaveCorrection = async () => {
    if (!manualEmployeeId) {
      setModalError('Please select an employee');
      return;
    }
    if (!correctionReason.trim()) {
      setModalError('Please select a reason before saving.');
      return;
    }

    setSubmittingCorrection(true);
    setModalError(null);
    try {
      const reasonCombined = remarks.trim()
        ? `[${manualStatus.toUpperCase()}] ${correctionReason} — ${remarks.trim()}`
        : `[${manualStatus.toUpperCase()}] ${correctionReason}`;

      await submitManualCorrection({
        employeeId: manualEmployeeId,
        date,
        checkInTime: checkInTime || undefined,
        checkOutTime: checkOutTime || undefined,
        status: manualStatus as 'present' | 'absent' | 'half_day' | 'on_leave' | 'holiday',
        workLocation,
        notes: remarks.trim() || undefined,
        reason: reasonCombined,
      });

      const empName = selectedRecord
        ? `${selectedRecord.firstName} ${selectedRecord.lastName ?? ''}`.trim()
        : 'employee';
      toast.success(`Attendance updated for ${empName}.`);
      setManualEntryOpen(false);
      setSelectedRecord(null);
      await loadData();
      if (drawerEmployeeId === manualEmployeeId) {
        handleOpenDrawer(manualEmployeeId, drawerTab);
      }
    } catch {
      setModalError('Could not update attendance. Please try again.');
    } finally {
      setSubmittingCorrection(false);
    }
  };

  // Recalculate single record
  const handleRecalculateSingle = async (employeeId: string) => {
    try {
      setBulkActionLoading(true);
      await recalculateDailyAttendance({ employeeIds: [employeeId], date });
      toast.success('Attendance recalculated successfully.');
      await loadData();
      if (drawerEmployeeId === employeeId) {
        handleOpenDrawer(employeeId, drawerTab);
      }
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to recalculate attendance.');
    } finally {
      setBulkActionLoading(false);
    }
  };

  // Row Selection Handlers
  const handleToggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.employeeId)));
    }
  };

  const handleToggleSelectRow = (employeeId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  };

  // Bulk Recalculate Selected
  const handleBulkRecalculate = async () => {
    if (selectedIds.size === 0) return;
    setBulkActionLoading(true);
    try {
      const res = await recalculateDailyAttendance({
        employeeIds: Array.from(selectedIds),
        date,
      });
      toast.success(
        `Successfully recalculated ${res.recalculatedCount} records.${res.failures.length > 0 ? ` (${res.failures.length} failures)` : ''}`,
      );
      setSelectedIds(new Set());
      await loadData();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Bulk recalculation failed.');
    } finally {
      setBulkActionLoading(false);
    }
  };

  // Bulk Finalize Selected
  const handleBulkFinalize = async () => {
    if (selectedIds.size === 0) return;
    setBulkActionLoading(true);
    try {
      const res = await bulkFinalizeDailyAttendance({
        employeeIds: Array.from(selectedIds),
        date,
      });
      toast.success(`Successfully finalized ${res.finalizedCount} records.`);
      setSelectedIds(new Set());
      await loadData();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Bulk finalization failed.');
    } finally {
      setBulkActionLoading(false);
    }
  };

  // Format Worked Hours
  const formatWorkedHours = (minutes: number) => {
    if (minutes <= 0) return '—';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  // Shared Status Labels and Codes mapping
  const STATUS_CONFIG = ATTENDANCE_STATUS_CONFIG;

  const renderStatusBadge = (status: string) => {
    const config = getAttendanceStatusConfig(status);
    return (
      <span title={`Code: ${config.code}`}>
        <Badge variant={config.variant}>{config.label}</Badge>
      </span>
    );
  };

  const formatPunchSource = (src?: string | null) => {
    if (!src) return '—';
    const s = src.toLowerCase();
    if (s === 'biometric') return 'Biometric';
    if (s === 'web') return 'Web';
    if (s === 'mobile') return 'Mobile';
    if (s === 'manual') return 'Manual';
    if (s === 'import' || s === 'api') return 'Import';
    return src.charAt(0).toUpperCase() + src.slice(1);
  };

  // Processing State Badge Helper
  const renderReviewStateBadge = (state?: DailyAttendanceItem['processingState']) => {
    switch (state) {
      case 'finalized':
        return <Badge variant="success">Finalized</Badge>;
      case 'pending_review':
        return <Badge variant="warning">Pending Review</Badge>;
      case 'provisional':
        return <Badge variant="info">Provisional</Badge>;
      case 'locked':
        return <Badge variant="neutral">Locked</Badge>;
      case 'incomplete':
      default:
        return <Badge variant="danger">Incomplete</Badge>;
    }
  };

  // Indicators Rendering Helper (Filters out raw duplicate status flags like 'not_checked_in' / 'absent')
  const renderIndicators = (indicators?: string[], status?: string) => {
    if (!indicators || indicators.length === 0) {
      return <span className="bezent-table-meta-subtitle">—</span>;
    }
    const filtered = indicators.filter(
      (ind) =>
        ind !== 'not_checked_in' &&
        ind !== 'absent' &&
        ind !== 'present' &&
        ind !== status &&
        ind !== 'half_day',
    );
    if (filtered.length === 0) {
      return <span className="bezent-table-meta-subtitle">—</span>;
    }
    return (
      <Inline gap="xs" wrap>
        {filtered.map((ind) => {
          let label = ind;
          let variant: 'warning' | 'danger' | 'info' | 'neutral' = 'warning';
          if (ind === 'late') {
            label = 'Late';
            variant = 'warning';
          } else if (ind === 'early_exit') {
            label = 'Early Exit';
            variant = 'warning';
          } else if (ind === 'missing_punch_in') {
            label = 'Missing In';
            variant = 'danger';
          } else if (ind === 'missing_punch_out') {
            label = 'Missing Out';
            variant = 'danger';
          } else if (ind === 'insufficient_hours') {
            label = 'Short Hours';
            variant = 'warning';
          } else if (ind === 'regularized') {
            label = 'Adjusted';
            variant = 'info';
          } else if (ind === 'device_sync_pending') {
            label = 'Sync Pending';
            variant = 'neutral';
          }
          return (
            <Badge key={ind} variant={variant}>
              {label}
            </Badge>
          );
        })}
      </Inline>
    );
  };

  const formatProcessingStateLabel = (state: string) => {
    switch (state) {
      case 'provisional':
        return 'Provisional';
      case 'pending_processing':
        return 'Pending Processing';
      case 'incomplete':
        return 'Incomplete';
      case 'pending_review':
        return 'Pending Review';
      case 'finalized':
        return 'Finalized';
      case 'locked':
        return 'Locked';
      default:
        return state;
    }
  };

  const formatIndicatorLabel = (ind: string) => {
    switch (ind) {
      case 'late':
        return 'Late Arrival';
      case 'early_exit':
        return 'Early Exit';
      case 'missing_punch_in':
        return 'Missed Punch In';
      case 'missing_punch_out':
        return 'Missed Punch Out';
      case 'insufficient_hours':
        return 'Short Hours';
      case 'regularized':
        return 'Adjusted';
      case 'device_sync_pending':
        return 'Sync Pending';
      default:
        return ind;
    }
  };

  const formatShiftName = (shift?: string | null): string => {
    if (!shift) return '—';
    return (
      shift
        .replace(/\s*\(\s*\d{1,2}:\d{2}.*?\)/g, '')
        .replace(/\s+\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}.*$/g, '')
        .trim() || shift
    );
  };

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

  const appliedCount = countActiveAttendanceFilters(appliedFilters);
  const hasActiveFilters = Boolean(search.trim() || appliedCount > 0);
  const isMonthLocked = items.length > 0 && items.every((i) => i.processingState === 'locked');
  const dayOfWeek = (() => {
    try {
      return new Date(`${date}T00:00:00`).getDay();
    } catch {
      return -1;
    }
  })();
  const isWeeklyOffDay = dayOfWeek === 0 || dayOfWeek === 6;
  const isHolidayDay = Boolean(items.length > 0 && items.every((i) => i.status === 'holiday'));

  return (
    <Page>
      {/* ── Page Header ── */}
      <PageHeader title="Attendance" actions={<AttendanceSectionTabs group="records" />} />

      <Stack gap="md">
        {/* Section 8: Locked Month Warning Banner */}
        {isMonthLocked && (
          <Alert
            variant="warning"
            title="This month is locked for payroll. Attendance cannot be edited."
          >
            Attendance records for this pay period have been locked for payroll processing.
          </Alert>
        )}

        <RequestStatStrip
          ariaLabel="Daily attendance summary"
          stats={[
            {
              label: 'Scheduled',
              value: counters.scheduled,
              tone: 'neutral',
              active: activeSingleStatus === 'scheduled',
              onClick: () => handleCounterClick('scheduled'),
              hint: 'Employees scheduled for this workday',
            },
            {
              label: 'Present',
              value: counters.present,
              tone: 'success',
              active: activeSingleStatus === 'present',
              onClick: () => handleCounterClick('present'),
              hint: 'Employees marked present or half day',
            },
            {
              label: 'Absent',
              value: counters.absent,
              tone: 'danger',
              active: activeSingleStatus === 'absent',
              onClick: () => handleCounterClick('absent'),
              hint: 'Employees marked absent',
            },
            {
              label: 'On Leave',
              value: counters.onLeave,
              tone: 'info',
              active: activeSingleStatus === 'on_leave',
              onClick: () => handleCounterClick('on_leave'),
              hint: 'Employees on approved leave',
            },
            {
              label: 'On Duty',
              value: counters.onDuty,
              tone: 'info',
              active: activeSingleStatus === 'on_duty',
              onClick: () => handleCounterClick('on_duty'),
              hint: 'Employees on approved on-duty',
            },
            {
              label: 'Pending Review',
              value: counters.pendingReview,
              tone: 'warning',
              active: activeSingleStatus === 'pending_review',
              onClick: () => handleCounterClick('pending_review'),
              hint: 'Provisional, incomplete or missing-punch records',
            },
          ]}
        />

        {/* ── Unified Single-Line Attendance Toolbar ── */}
        <div className="bezent-directory-toolbar bezent-att-directory-toolbar">
          <div className="bezent-att-toolbar-left">
            {/* 1. Compact Search Bar */}
            <div className="bezent-att-search">
              <SearchInput
                value={search}
                shape="rounded"
                aria-label="Search by name or employee ID"
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                placeholder="Search name or ID"
              />
            </div>

            {/* 2. Filters & Reset (Placed next to Search - Icon Only) */}
            <div className="bezent-filter-anchor">
              <Button
                variant={appliedCount > 0 || isFilterPanelOpen ? 'secondary' : 'outline'}
                size="md"
                shape="rounded"
                className={appliedCount > 0 ? 'bezent-btn--filters-active' : ''}
                onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                aria-label={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
                title={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
              >
                <BezentIcon name="filter" size={16} />
                {appliedCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {appliedCount}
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
            {/* 1. Date Navigation Controls (Swapped to right side) */}
            <div className="bezent-att-workday-nav">
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={handlePrevDay}
                aria-label="Previous workday"
                title="Previous workday"
              >
                <BezentIcon name="chevronLeft" size={14} />
              </Button>
              <LocaleDatePicker
                ariaLabel="Date"
                value={date}
                onChange={(val) => handleDateChange(val)}
              />
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={handleNextDay}
                aria-label="Next workday"
                title="Next workday"
              >
                <BezentIcon name="chevronRight" size={14} />
              </Button>
              <Button variant="outline" size="md" shape="rounded" onClick={handleToday}>
                Today
              </Button>
            </div>

            {/* 2. Export: Icon Only per user instruction */}
            <Button
              variant="outline"
              size="md"
              shape="rounded"
              onClick={() => downloadAttendanceCsv('daily', { date })}
              aria-label="Export Daily Attendance CSV"
              title="Export Daily Attendance CSV"
            >
              <BezentIcon name="download" size={16} />
            </Button>

            {/* 2b. Import: Icon Only per user instruction */}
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
            {/* 3. Manual Entry: Pencil Icon Only per user instruction */}
            {generalSettings?.manualEntryAllowed !== false && (
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={() => handleOpenManualEntry()}
                aria-label="Manual Attendance Entry"
                title="Manual Attendance Entry"
              >
                <BezentIcon name="edit" size={16} />
              </Button>
            )}

            {/* 4. Finalize Day */}
            <Button
              variant="primary"
              size="md"
              shape="rounded"
              disabled={isMonthLocked || (counters.pendingReview === 0 && counters.scheduled === 0)}
              title={
                isMonthLocked
                  ? 'Locked for payroll'
                  : counters.pendingReview === 0 && counters.scheduled === 0
                    ? 'Select a date with pending records to finalize.'
                    : 'Finalize Day'
              }
              onClick={() => setFinalizeModalOpen(true)}
            >
              Finalize Day
            </Button>

            {/* 5. Records Badge */}
            <span className="bezent-records-badge">{totalCount} Records</span>
          </div>
        </div>

        {/* Active Filter Chips Strip (Requirement 4) */}
        {appliedCount > 0 && (
          <div className="bezent-att-active-chips-bar" aria-label="Active filters">
            {appliedFilters.departmentId &&
              appliedFilters.departmentId
                .split(',')
                .filter(Boolean)
                .map((deptId) => {
                  const deptName = departments.find((d) => d.id === deptId)?.name || deptId;
                  return (
                    <span key={`dept-${deptId}`} className="bezent-att-chip">
                      <span>{`Dept: ${deptName}`}</span>
                      <button
                        type="button"
                        className="bezent-att-chip__remove"
                        aria-label={`Remove department ${deptName}`}
                        onClick={() => removeDepartmentFilter(deptId)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}

            {appliedFilters.status &&
              appliedFilters.status
                .split(',')
                .filter(Boolean)
                .map((st) => {
                  const statusLabel =
                    STATUS_CONFIG[st]?.label || getAttendanceStatusConfig(st).label;
                  return (
                    <span key={`status-${st}`} className="bezent-att-chip">
                      <span>{`Status: ${statusLabel}`}</span>
                      <button
                        type="button"
                        className="bezent-att-chip__remove"
                        aria-label={`Remove status ${statusLabel}`}
                        onClick={() => removeStatusFilter(st)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}

            {appliedFilters.shiftRef &&
              appliedFilters.shiftRef
                .split(',')
                .filter(Boolean)
                .map((sh) => {
                  const shiftLabel = formatShiftName(sh);
                  return (
                    <span key={`shift-${sh}`} className="bezent-att-chip">
                      <span>{`Shift: ${shiftLabel}`}</span>
                      <button
                        type="button"
                        className="bezent-att-chip__remove"
                        aria-label={`Remove shift ${shiftLabel}`}
                        onClick={() => removeShiftFilter(sh)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}

            {appliedFilters.locationId &&
              appliedFilters.locationId
                .split(',')
                .filter(Boolean)
                .map((locId) => {
                  const locName = workLocations.find((l) => l.id === locId)?.name || locId;
                  return (
                    <span key={`loc-${locId}`} className="bezent-att-chip">
                      <span>{`Location: ${locName}`}</span>
                      <button
                        type="button"
                        className="bezent-att-chip__remove"
                        aria-label={`Remove location ${locName}`}
                        onClick={() => removeLocationFilter(locId)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}

            {appliedFilters.processingState && (
              <span className="bezent-att-chip">
                <span>{`State: ${formatProcessingStateLabel(appliedFilters.processingState)}`}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove processing state filter"
                  onClick={() => updateFiltersAndUrl({ ...appliedFilters, processingState: '' })}
                >
                  ×
                </button>
              </span>
            )}

            {appliedFilters.indicator && (
              <span className="bezent-att-chip">
                <span>{`Indicator: ${formatIndicatorLabel(appliedFilters.indicator)}`}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove indicator filter"
                  onClick={() => updateFiltersAndUrl({ ...appliedFilters, indicator: '' })}
                >
                  ×
                </button>
              </span>
            )}

            {appliedFilters.punchSource && (
              <span className="bezent-att-chip">
                <span>{`Source: ${formatPunchSource(appliedFilters.punchSource)}`}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove punch source filter"
                  onClick={() => updateFiltersAndUrl({ ...appliedFilters, punchSource: '' })}
                >
                  ×
                </button>
              </span>
            )}

            <button
              type="button"
              className="bezent-att-chips-clear-all"
              onClick={handleResetFilters}
            >
              Clear all
            </button>
          </div>
        )}

        {/* ── Bulk Actions Contextual Toolbar (Requirement 8) ── */}
        {selectedIds.size > 0 && (
          <Card padding="sm">
            <Toolbar
              left={
                <Inline gap="sm" align="center">
                  <strong>
                    {selectedIds.size} of {items.length} filtered records selected
                  </strong>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                    Clear Selection
                  </Button>
                </Inline>
              }
              right={
                <Inline gap="xs" align="center">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canCorrect || bulkActionLoading}
                    onClick={handleBulkRecalculate}
                  >
                    Recalculate Selected
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canCorrect || bulkActionLoading}
                    onClick={handleBulkFinalize}
                  >
                    Finalize Validated
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={bulkActionLoading}
                    onClick={() => {
                      toast.info(`Notification queued for ${selectedIds.size} employees.`);
                    }}
                  >
                    Notify Recipients
                  </Button>
                </Inline>
              }
            />
          </Card>
        )}

        {/* ── Table & Right-Side Filter Push Drawer (Requirement 1, 7 & 8) ── */}
        <div className={`bezent-att-workspace-layout ${isFilterPanelOpen ? 'is-filter-open' : ''}`}>
          {isFilterPanelOpen && (
            <AttendanceFilterPanel
              isOpen={isFilterPanelOpen}
              onClose={() => setIsFilterPanelOpen(false)}
              appliedFilters={appliedFilters}
              onApply={(newFilters) => {
                updateFiltersAndUrl(newFilters);
              }}
              departments={departments}
              workLocations={workLocations}
            />
          )}

          <div className="bezent-att-table-container">
            {loading ? (
              <Card padding="none">
                <Table compact hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="bezent-table-col--select bezent-attendance-col--sticky-checkbox">
                        <Checkbox
                          checked={false}
                          onChange={() => {}}
                          disabled
                          aria-label="Select all"
                        />
                      </TableHeaderCell>
                      <TableHeaderCell className="bezent-attendance-col--sticky-employee">
                        Employee
                      </TableHeaderCell>
                      <TableHeaderCell>Shift</TableHeaderCell>
                      <TableHeaderCell>In</TableHeaderCell>
                      <TableHeaderCell>Out</TableHeaderCell>
                      <TableHeaderCell>Hours</TableHeaderCell>
                      <TableHeaderCell>Break</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Late</TableHeaderCell>
                      <TableHeaderCell>Early Out</TableHeaderCell>
                      <TableHeaderCell>Overtime</TableHeaderCell>
                      <TableHeaderCell>Source</TableHeaderCell>
                      <TableHeaderCell>Remarks</TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableSkeleton rows={8} columns={14} />
                </Table>
              </Card>
            ) : error ? (
              <Alert variant="danger" title="Could not load attendance">
                <Stack gap="xs">
                  <p>Something went wrong while loading.</p>
                  <Button variant="secondary" onClick={loadData}>
                    Retry
                  </Button>
                </Stack>
              </Alert>
            ) : (
              <Card padding="none">
                <Table compact hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="bezent-table-col--select bezent-attendance-col--sticky-checkbox">
                        <Checkbox
                          checked={selectedIds.size === items.length && items.length > 0}
                          onChange={handleToggleSelectAll}
                          aria-label={`Select all ${items.length} filtered`}
                          title={`Select all ${items.length} filtered`}
                        />
                      </TableHeaderCell>
                      <TableHeaderCell
                        className="bezent-attendance-col--sticky-employee"
                        onClick={() => {
                          setSortBy('name');
                          setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                        }}
                      >
                        Employee {sortBy === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                      </TableHeaderCell>
                      <TableHeaderCell>Shift</TableHeaderCell>
                      <TableHeaderCell
                        onClick={() => {
                          setSortBy('checkIn');
                          setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                        }}
                      >
                        In {sortBy === 'checkIn' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                      </TableHeaderCell>
                      <TableHeaderCell
                        onClick={() => {
                          setSortBy('checkOut');
                          setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                        }}
                      >
                        Out {sortBy === 'checkOut' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                      </TableHeaderCell>
                      <TableHeaderCell
                        onClick={() => {
                          setSortBy('workedHours');
                          setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                        }}
                      >
                        Hours {sortBy === 'workedHours' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                      </TableHeaderCell>
                      <TableHeaderCell>Break</TableHeaderCell>
                      <TableHeaderCell
                        onClick={() => {
                          setSortBy('status');
                          setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                        }}
                      >
                        Status {sortBy === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                      </TableHeaderCell>
                      <TableHeaderCell>Late</TableHeaderCell>
                      <TableHeaderCell>Early Out</TableHeaderCell>
                      <TableHeaderCell>Overtime</TableHeaderCell>
                      <TableHeaderCell>Source</TableHeaderCell>
                      <TableHeaderCell>Remarks</TableHeaderCell>
                      <TableHeaderCell className="bezent-table-col--actions bezent-table-col--sticky-right">
                        Actions
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>

                  {items.length === 0 ? (
                    <TableBody>
                      <TableRow>
                        <TableCell colSpan={14}>
                          {hasActiveFilters ? (
                            <EmptyState
                              variant="attendance"
                              title="No matching employees"
                              description="No employees match your filters."
                              primaryAction={{
                                label: 'Reset Filters',
                                onClick: handleResetFilters,
                              }}
                            />
                          ) : isWeeklyOffDay ? (
                            <EmptyState
                              variant="attendance"
                              title={`${date} is a Weekly Off`}
                              description="Attendance is not tracked for this day."
                            />
                          ) : isHolidayDay ? (
                            <EmptyState
                              variant="attendance"
                              title={`${date} is a Holiday`}
                              description="Attendance is not tracked for this day."
                            />
                          ) : (
                            <EmptyState
                              variant="attendance"
                              title="No attendance records"
                              description={`There are no attendance records for ${date}.`}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  ) : (
                    <TableBody>
                      {items.map((item) => {
                        const isSelected = selectedIds.has(item.employeeId);
                        const initials =
                          `${item.firstName?.[0] ?? ''}${item.lastName?.[0] ?? ''}`.toUpperCase() ||
                          'EM';

                        return (
                          <TableRow
                            key={item.employeeId}
                            className={isSelected ? 'bezent-table__row--selected' : ''}
                          >
                            {/* Selection Checkbox (Sticky Left) */}
                            <TableCell className="bezent-table-col--select bezent-attendance-col--sticky-checkbox">
                              <Checkbox
                                checked={isSelected}
                                onChange={() => handleToggleSelectRow(item.employeeId)}
                                aria-label={`Select ${item.firstName}`}
                              />
                            </TableCell>

                            {/* 1. Employee (Sticky Left) */}
                            <TableCell className="bezent-attendance-col--sticky-employee">
                              <div className="bezent-table-cell--avatar-meta">
                                <Avatar
                                  initials={initials}
                                  color={getAvatarColor(item.employeeId)}
                                  size="md"
                                  alt={`${item.firstName} ${item.lastName ?? ''}`}
                                />
                                <div className="bezent-table-meta-group">
                                  <button
                                    type="button"
                                    className="bezent-table-meta-title"
                                    onClick={() => handleOpenDrawer(item.employeeId)}
                                  >
                                    {item.firstName} {item.lastName ?? ''}
                                  </button>
                                  <span className="bezent-table-meta-subtitle">
                                    {item.employeeCode}
                                    {item.departmentName ? ` • ${item.departmentName}` : ''}
                                  </span>
                                </div>
                              </div>
                            </TableCell>

                            {/* 2. Shift */}
                            <TableCell>
                              <span className="bezent-table-meta-subtitle">
                                {formatShiftName(item.shiftName || item.shiftScheduleRef)}
                              </span>
                            </TableCell>

                            {/* 3. In */}
                            <TableCell>
                              <span className="bezent-table-meta-title">
                                {item.checkInTime ? item.checkInTime.slice(0, 5) : '—'}
                              </span>
                            </TableCell>

                            {/* 4. Out */}
                            <TableCell>
                              <span className="bezent-table-meta-title">
                                {item.checkOutTime ? item.checkOutTime.slice(0, 5) : '—'}
                              </span>
                            </TableCell>

                            {/* 5. Hours */}
                            <TableCell>
                              <strong>{formatWorkedHours(item.workedMinutes)}</strong>
                            </TableCell>

                            {/* 6. Break */}
                            <TableCell>
                              {item.breakMinutes && item.breakMinutes > 0 ? (
                                <span className="bezent-table-meta-title">
                                  {item.breakMinutes} min
                                </span>
                              ) : (
                                <span className="bezent-table-meta-subtitle">—</span>
                              )}
                            </TableCell>

                            {/* 7. Status */}
                            <TableCell>{renderStatusBadge(item.status)}</TableCell>

                            {/* 8. Late */}
                            <TableCell>
                              {item.lateMinutes && item.lateMinutes > 0 ? (
                                <span className="bezent-table-meta-title">
                                  {item.lateMinutes} min
                                </span>
                              ) : (
                                <span className="bezent-table-meta-subtitle">—</span>
                              )}
                            </TableCell>

                            {/* 9. Early Out */}
                            <TableCell>
                              {item.earlyMinutes && item.earlyMinutes > 0 ? (
                                <span className="bezent-table-meta-title">
                                  {item.earlyMinutes} min
                                </span>
                              ) : (
                                <span className="bezent-table-meta-subtitle">—</span>
                              )}
                            </TableCell>

                            {/* 10. Overtime */}
                            <TableCell>
                              {(() => {
                                const baseline =
                                  item.scheduledMinutes && item.scheduledMinutes > 0
                                    ? item.scheduledMinutes
                                    : 480;
                                return item.workedMinutes > baseline ? (
                                  <span className="bezent-table-meta-title">
                                    {formatWorkedHours(item.workedMinutes - baseline)}
                                  </span>
                                ) : (
                                  <span className="bezent-table-meta-subtitle">—</span>
                                );
                              })()}
                            </TableCell>

                            {/* 11. Source */}
                            <TableCell>
                              <span className="bezent-table-meta-subtitle">
                                {formatPunchSource(item.punchSource)}
                              </span>
                            </TableCell>

                            {/* 12. Remarks */}
                            <TableCell>
                              <span className="bezent-table-meta-subtitle">
                                {item.notes?.trim() || '—'}
                              </span>
                            </TableCell>

                            {/* 13. Actions — Inline Action Icons */}
                            <TableCell className="bezent-table-col--actions bezent-table-col--sticky-right">
                              <div className="bezent-table-row-actions bezent-att-row-actions">
                                <IconButton
                                  label={isMonthLocked ? 'Locked for payroll' : 'Edit Attendance'}
                                  variant="ghost"
                                  tooltipDirection="left"
                                  disabled={isMonthLocked}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenManualEntry(item);
                                  }}
                                  aria-label={`Edit attendance for ${item.firstName} ${item.lastName}`}
                                >
                                  <BezentIcon name="edit" size={16} />
                                </IconButton>

                                <IconButton
                                  label="View Punches"
                                  variant="ghost"
                                  tooltipDirection="left"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenDrawer(item.employeeId, 'timeline');
                                  }}
                                  aria-label={`View punches for ${item.firstName} ${item.lastName}`}
                                >
                                  <BezentIcon name="clock" size={16} />
                                </IconButton>

                                <IconButton
                                  label={isMonthLocked ? 'Locked for payroll' : 'Regularize'}
                                  variant="ghost"
                                  tooltipDirection="left"
                                  disabled={isMonthLocked}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenDrawer(item.employeeId);
                                  }}
                                  aria-label={`Regularize attendance for ${item.firstName} ${item.lastName}`}
                                >
                                  <BezentIcon name="refresh" size={16} />
                                </IconButton>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  )}
                </Table>

                {/* Table Footer: Clean Records Summary & Enterprise Pagination */}
                {items.length > 0 && (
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
                )}
              </Card>
            )}
          </div>
        </div>

        {/* ── Advanced Employee Detail Drawer (Phase 6) ── */}
        <Modal
          isOpen={Boolean(drawerEmployeeId)}
          onClose={handleCloseDrawer}
          variant="drawer"
          size="drawer"
          title={
            drawerDetail ? (
              <div className="bezent-attendance-drawer-header">
                <div className="bezent-attendance-drawer-header__avatar-wrap">
                  <Avatar
                    initials={`${drawerDetail.employee.firstName[0]}${drawerDetail.employee.lastName?.[0] ?? ''}`}
                    size="md"
                    color={getAvatarColor(
                      drawerDetail.employee.id || drawerDetail.employee.employeeCode,
                    )}
                  />
                  <span
                    className={`bezent-attendance-drawer-header__status-dot bezent-attendance-drawer-header__status-dot--${(drawerDetail.attendanceSummary.status || '').toLowerCase()} ${drawerDetail.attendanceSummary.status === 'present' ? 'is-present' : 'is-absent'}`}
                    title={`Status: ${STATUS_CONFIG[drawerDetail.attendanceSummary.status]?.label || drawerDetail.attendanceSummary.status}`}
                    aria-label={`Status: ${STATUS_CONFIG[drawerDetail.attendanceSummary.status]?.label || drawerDetail.attendanceSummary.status}`}
                  />
                </div>
                <div className="bezent-attendance-drawer-header__meta">
                  <div className="bezent-attendance-drawer-header__title-row">
                    <span className="bezent-attendance-drawer-header__name">
                      {drawerDetail.employee.firstName} {drawerDetail.employee.lastName ?? ''}
                    </span>
                    <span className="bezent-attendance-drawer-header__code">
                      {drawerDetail.employee.employeeCode}
                    </span>
                  </div>
                  <span className="bezent-attendance-drawer-header__sub">
                    {drawerDetail.employee.departmentName ?? 'Department'} •{' '}
                    {formatShiftName(drawerDetail.employee.assignedShift.scheduleRef)} (
                    {drawerDetail.employee.assignedShift.startTime} -{' '}
                    {drawerDetail.employee.assignedShift.endTime})
                  </span>
                </div>
              </div>
            ) : (
              'Employee Attendance Details'
            )
          }
          headerBottom={
            drawerDetail && (
              <div className="bezent-attendance-drawer-tabs">
                <button
                  type="button"
                  className={`bezent-attendance-drawer-tab ${drawerTab === 'summary' ? 'is-active' : ''}`}
                  onClick={() => setDrawerTab('summary')}
                >
                  <span>Summary</span>
                </button>
                <button
                  type="button"
                  className={`bezent-attendance-drawer-tab ${drawerTab === 'timeline' ? 'is-active' : ''}`}
                  onClick={() => setDrawerTab('timeline')}
                >
                  <span>Punches</span>
                  <span className="bezent-attendance-drawer-tab__badge">
                    {drawerDetail.punchTimeline.length}
                  </span>
                </button>
                <button
                  type="button"
                  className={`bezent-attendance-drawer-tab ${drawerTab === 'records' ? 'is-active' : ''}`}
                  onClick={() => setDrawerTab('records')}
                >
                  <span>Requests</span>
                </button>
                <button
                  type="button"
                  className={`bezent-attendance-drawer-tab ${drawerTab === 'history' ? 'is-active' : ''}`}
                  onClick={() => setDrawerTab('history')}
                >
                  <span>History</span>
                </button>
              </div>
            )
          }
          footer={
            drawerDetail && (
              <div className="bezent-attendance-drawer-footer">
                <IconButton
                  variant="ghost"
                  tooltipDirection="up"
                  label="Recalculate workday attendance"
                  disabled={!canCorrect}
                  onClick={() => handleRecalculateSingle(drawerDetail.employee.id)}
                >
                  <BezentIcon name="refresh" size={18} />
                </IconButton>
                <IconButton
                  variant="solid"
                  tooltipDirection="up"
                  label="Adjust employee attendance"
                  onClick={() => {
                    handleOpenManualEntry({
                      id: drawerDetail.attendanceSummary.id,
                      employeeId: drawerDetail.employee.id,
                      employeeCode: drawerDetail.employee.employeeCode,
                      firstName: drawerDetail.employee.firstName,
                      lastName: drawerDetail.employee.lastName,
                      departmentId: null,
                      departmentName: drawerDetail.employee.departmentName,
                      designationId: null,
                      designationName: drawerDetail.employee.designationName,
                      date: drawerDetail.employee.workday,
                      checkInTime: drawerDetail.attendanceSummary.checkInTime,
                      checkOutTime: drawerDetail.attendanceSummary.checkOutTime,
                      status: drawerDetail.attendanceSummary.status,
                      workLocation: 'office',
                      workedMinutes: drawerDetail.attendanceSummary.workedMinutes,
                      lateMinutes: drawerDetail.attendanceSummary.lateMinutes,
                      earlyMinutes: drawerDetail.attendanceSummary.earlyMinutes,
                      isLate: drawerDetail.attendanceSummary.isLate,
                      isEarlyExit: drawerDetail.attendanceSummary.isEarlyExit,
                      isMissingPunch: drawerDetail.attendanceSummary.isMissingPunch,
                      isRegularized: drawerDetail.attendanceSummary.isRegularized,
                      shiftScheduleRef: drawerDetail.employee.assignedShift.scheduleRef,
                      notes: null,
                    });
                  }}
                >
                  <BezentIcon name="edit" size={18} />
                </IconButton>
              </div>
            )
          }
        >
          {drawerLoading ? (
            <LoadingState label="Loading employee daily detail..." />
          ) : drawerError ? (
            <Alert variant="danger">{drawerError}</Alert>
          ) : !drawerDetail ? (
            <EmptyState
              title="Record Not Found"
              description="Employee record could not be loaded."
            />
          ) : (
            <Stack gap="md">
              {/* Section 1 & 2: Employee & Attendance Summary */}
              {drawerTab === 'summary' && (
                <Stack gap="md">
                  {/* Hero Metric Overview Card */}
                  <div className="bezent-attendance-drawer-hero">
                    <div className="bezent-attendance-drawer-hero__left">
                      <span className="bezent-attendance-drawer-hero__eyebrow">
                        Today&apos;s Attendance
                      </span>
                      <div className="bezent-attendance-drawer-hero__hours">
                        {formatWorkedHours(drawerDetail.attendanceSummary.workedMinutes)}
                        <span className="bezent-attendance-drawer-hero__shift-target">
                          / 9h shift
                        </span>
                      </div>
                    </div>
                    <div className="bezent-attendance-drawer-hero__right">
                      {renderStatusBadge(drawerDetail.attendanceSummary.status)}
                    </div>
                  </div>

                  {/* Card 1: Shift & Schedule Tile Grid */}
                  <div className="bezent-attendance-drawer-card">
                    <div className="bezent-attendance-drawer-card__header">
                      <span className="bezent-attendance-drawer-card__title">
                        <BezentIcon name="clock" size={16} />
                        Workday &amp; Shift Assignment
                      </span>
                      <span className="bezent-attendance-drawer-card__date">
                        {drawerDetail.employee.workday}
                      </span>
                    </div>
                    <div className="bezent-attendance-drawer-grid">
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">Assigned Shift</span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {formatShiftName(drawerDetail.employee.assignedShift.scheduleRef)}
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">Shift Window</span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {drawerDetail.employee.assignedShift.startTime} —{' '}
                          {drawerDetail.employee.assignedShift.endTime}
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">
                          Location / Timezone
                        </span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {drawerDetail.employee.locationName ?? 'Office'} (
                          {drawerDetail.employee.timeZone})
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">Workday Date</span>
                        <span className="bezent-attendance-drawer-tile__value font-mono">
                          {drawerDetail.employee.workday}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Attendance Intelligence & Calculations */}
                  <div className="bezent-attendance-drawer-card">
                    <div className="bezent-attendance-drawer-card__header">
                      <span className="bezent-attendance-drawer-card__title">
                        <BezentIcon name="attendance" size={16} />
                        Attendance Calculation Summary
                      </span>
                      {renderReviewStateBadge(drawerDetail.attendanceSummary.processingState)}
                    </div>
                    <div className="bezent-attendance-drawer-grid">
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">First Check In</span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {drawerDetail.attendanceSummary.checkInTime ?? '—'}
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">Last Check Out</span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {drawerDetail.attendanceSummary.checkOutTime ?? '—'}
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">
                          Net Worked Hours
                        </span>
                        <span className="bezent-attendance-drawer-tile__value">
                          <strong>
                            {formatWorkedHours(drawerDetail.attendanceSummary.workedMinutes)}
                          </strong>
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile">
                        <span className="bezent-attendance-drawer-tile__label">
                          Effective Policy
                        </span>
                        <span className="bezent-attendance-drawer-tile__value">
                          {drawerDetail.attendanceSummary.effectivePolicy?.policyName ??
                            'Standard Policy'}{' '}
                          (v{drawerDetail.attendanceSummary.effectivePolicy?.version ?? 1})
                        </span>
                      </div>
                      <div className="bezent-attendance-drawer-tile bezent-attendance-drawer-tile--full-width">
                        <span className="bezent-attendance-drawer-tile__label">
                          Active Indicators
                        </span>
                        <div className="bezent-attendance-drawer-tile__value">
                          {renderIndicators(drawerDetail.attendanceSummary.indicators)}
                        </div>
                      </div>
                    </div>
                  </div>
                </Stack>
              )}

              {/* Section 3: Punch Timeline */}
              {drawerTab === 'timeline' && (
                <Stack gap="sm">
                  <strong>Chronological Punch Events</strong>
                  {drawerDetail.punchTimeline.length === 0 ? (
                    <EmptyState
                      title="No Punches Recorded"
                      description="No physical, biometric, or mobile punches were registered for this employee on this date."
                    />
                  ) : (
                    <div className="bezent-punch-timeline">
                      {drawerDetail.punchTimeline.map((punch, idx) => (
                        <div key={punch.id ?? idx} className="bezent-punch-timeline__item">
                          <span
                            className={`bezent-punch-timeline__dot ${punch.punchType === 'out' ? 'is-out' : ''}`}
                          />
                          <Inline justify="between" align="center">
                            <Inline gap="sm" align="center">
                              <Badge variant={punch.punchType === 'in' ? 'success' : 'neutral'}>
                                {punch.punchType.toUpperCase()}
                              </Badge>
                              <Stack gap="none">
                                <strong>{new Date(punch.punchTime).toLocaleTimeString()}</strong>
                                <span className="bezent-card__desc">
                                  Source: {punch.source} • Location: {punch.workLocation}
                                </span>
                              </Stack>
                            </Inline>
                            {punch.isDuplicate && <Badge variant="warning">Duplicate</Badge>}
                          </Inline>
                          {punch.notes && <p className="bezent-card__desc">{punch.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </Stack>
              )}

              {/* Section 4: Related Records */}
              {drawerTab === 'records' && (
                <Stack gap="sm">
                  <strong>Approved Leaves, On-Duty & Regularization</strong>
                  {drawerDetail.relatedRecords.leave && (
                    <Card padding="sm">
                      <Stack gap="none">
                        <Inline justify="between">
                          <strong>Approved Leave</strong>
                          <Badge variant="info">{drawerDetail.relatedRecords.leave.status}</Badge>
                        </Inline>
                        <span className="bezent-card__desc">
                          {drawerDetail.relatedRecords.leave.startDate} to{' '}
                          {drawerDetail.relatedRecords.leave.endDate}
                        </span>
                        {drawerDetail.relatedRecords.leave.reason && (
                          <p className="bezent-card__desc">
                            {drawerDetail.relatedRecords.leave.reason}
                          </p>
                        )}
                      </Stack>
                    </Card>
                  )}

                  {drawerDetail.relatedRecords.onDuty && (
                    <Card padding="sm">
                      <Stack gap="none">
                        <Inline justify="between">
                          <strong>
                            On-Duty Request: {drawerDetail.relatedRecords.onDuty.odTypeName}
                          </strong>
                          <Badge variant="info">{drawerDetail.relatedRecords.onDuty.status}</Badge>
                        </Inline>
                        <span className="bezent-card__desc">
                          {drawerDetail.relatedRecords.onDuty.startDate} to{' '}
                          {drawerDetail.relatedRecords.onDuty.endDate}
                        </span>
                        <p className="bezent-card__desc">
                          {drawerDetail.relatedRecords.onDuty.reason}
                        </p>
                      </Stack>
                    </Card>
                  )}

                  {drawerDetail.relatedRecords.regularizations.length > 0 && (
                    <Stack gap="xs">
                      <strong>Regularization Requests</strong>
                      {drawerDetail.relatedRecords.regularizations.map((reg) => (
                        <Card key={reg.id} padding="sm">
                          <Stack gap="none">
                            <Inline justify="between">
                              <span>
                                In: {reg.requestedCheckIn || '—'} • Out:{' '}
                                {reg.requestedCheckOut || '—'}
                              </span>
                              <Badge variant="info">{reg.status}</Badge>
                            </Inline>
                            <span className="bezent-card__desc">{reg.reason}</span>
                          </Stack>
                        </Card>
                      ))}
                    </Stack>
                  )}

                  {!drawerDetail.relatedRecords.leave &&
                    !drawerDetail.relatedRecords.onDuty &&
                    drawerDetail.relatedRecords.regularizations.length === 0 && (
                      <EmptyState
                        title="No Related Operational Records"
                        description="No leaves, on-duty requests, or regularization items pertain to this date."
                      />
                    )}
                </Stack>
              )}

              {/* Section 5: History & Actions */}
              {drawerTab === 'history' && (
                <Stack gap="sm">
                  <strong>Calculation Metadata & Provenance</strong>
                  <Card padding="sm">
                    <Stack gap="xs">
                      <Inline justify="between">
                        <span>Period Lock Status</span>
                        <Badge
                          variant={drawerDetail.historyAndActions.isLocked ? 'danger' : 'success'}
                        >
                          {drawerDetail.historyAndActions.isLocked
                            ? 'Period Locked'
                            : 'Open for Edits'}
                        </Badge>
                      </Inline>
                      {drawerDetail.historyAndActions.calculationMetadata && (
                        <pre className="bezent-card__desc">
                          {JSON.stringify(
                            drawerDetail.historyAndActions.calculationMetadata,
                            null,
                            2,
                          )}
                        </pre>
                      )}
                    </Stack>
                  </Card>
                </Stack>
              )}
            </Stack>
          )}
        </Modal>

        {/* ── Edit Attendance / Manual Entry Modal (Spec Section 6) ── */}
        {manualEntryOpen && (
          <Modal
            isOpen={true}
            onClose={() => setManualEntryOpen(false)}
            title={selectedRecord ? 'Edit Attendance' : 'Manual Attendance Entry'}
          >
            <Stack gap="md">
              <p className="bezent-card__desc">
                {selectedRecord
                  ? `${selectedRecord.firstName} ${selectedRecord.lastName ?? ''}`.trim()
                  : 'Employee'}{' '}
                · {date}
              </p>

              {modalError && <Alert variant="danger">{modalError}</Alert>}

              {!selectedRecord && (
                <Select
                  label="Employee"
                  value={manualEmployeeId}
                  onChange={(e) => setManualEmployeeId(e.target.value)}
                >
                  <option value="">Select Employee</option>
                  {items.map((emp) => (
                    <option key={emp.employeeId} value={emp.employeeId}>
                      {emp.firstName} {emp.lastName ?? ''} ({emp.employeeCode})
                    </option>
                  ))}
                </Select>
              )}

              <Select
                label="Status"
                value={manualStatus}
                onChange={(e) => handleManualStatusChange(e.target.value)}
              >
                <option value="present">Present (Full Day · 8h)</option>
                <option value="half_day">Half Day (4h)</option>
                <option value="absent">Absent</option>
                <option value="on_leave">On Leave</option>
                <option value="on_duty">On Duty</option>
                <option value="work_from_home">Work From Home</option>
              </Select>

              {manualStatus === 'half_day' && (
                <Select
                  label="Half Day Session"
                  value={halfDaySession}
                  onChange={(e) => {
                    const sess = e.target.value as 'first_half' | 'second_half';
                    setHalfDaySession(sess);
                    if (sess === 'first_half') {
                      setCheckInTime('09:00');
                      setCheckOutTime('13:00');
                    } else {
                      setCheckInTime('14:00');
                      setCheckOutTime('18:00');
                    }
                  }}
                >
                  <option value="first_half">First Half (09:00 — 13:00 · 4h)</option>
                  <option value="second_half">Second Half (14:00 — 18:00 · 4h)</option>
                </Select>
              )}

              <Inline gap="md">
                <Input
                  label="In Time"
                  type="time"
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                />
                <Input
                  label="Out Time"
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                />
              </Inline>

              <Select
                label="Reason for change (required)"
                value={correctionReason}
                onChange={(e) => {
                  setCorrectionReason(e.target.value);
                  setModalError(null);
                }}
              >
                <option value="">Select a reason</option>
                <option value="System down">System down</option>
                <option value="Weather">Weather</option>
                <option value="Strike">Strike</option>
                <option value="Client site">Client site</option>
                <option value="Forgot to punch">Forgot to punch</option>
                <option value="Other">Other</option>
              </Select>

              <Input
                label="Remarks (optional)"
                placeholder="Additional notes..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />

              <p className="bezent-card__desc">Every change is recorded in the audit log.</p>

              <Inline justify="end" gap="sm">
                <Button variant="outline" onClick={() => setManualEntryOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSaveCorrection}
                  disabled={submittingCorrection}
                >
                  {submittingCorrection ? 'Saving...' : 'Save Changes'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* ── Finalize Day Confirmation Modal (Spec Section 7) ── */}
        {finalizeModalOpen && (
          <Modal
            isOpen={true}
            onClose={() => setFinalizeModalOpen(false)}
            title={`Finalize attendance for ${date}?`}
          >
            <Stack gap="md">
              <p>
                {
                  items.filter(
                    (i) =>
                      i.processingState !== 'locked' &&
                      !i.isMissingPunch &&
                      i.processingState !== 'incomplete',
                  ).length
                }{' '}
                employees will be finalized.{' '}
                {
                  items.filter(
                    (i) =>
                      i.isMissingPunch ||
                      i.processingState === 'incomplete' ||
                      i.processingState === 'pending_review',
                  ).length
                }{' '}
                records with unresolved issues will be skipped.
              </p>

              <Inline justify="end" gap="sm">
                <Button variant="secondary" onClick={() => setFinalizeModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={finalizingDay}
                  onClick={async () => {
                    setFinalizingDay(true);
                    try {
                      const eligible = items.filter(
                        (i) =>
                          i.processingState !== 'locked' &&
                          !i.isMissingPunch &&
                          i.processingState !== 'incomplete',
                      );
                      const skippedCount = items.length - eligible.length;
                      const res = await bulkFinalizeDailyAttendance({
                        employeeIds: eligible.map((i) => i.employeeId),
                        date,
                      });
                      toast.success(
                        `${res.finalizedCount} records finalized. ${skippedCount} skipped.`,
                      );
                      setFinalizeModalOpen(false);
                      await loadData();
                    } catch (err: unknown) {
                      toast.danger(
                        err instanceof Error ? err.message : 'Could not finalize attendance.',
                      );
                      setFinalizeModalOpen(false);
                    } finally {
                      setFinalizingDay(false);
                    }
                  }}
                >
                  {finalizingDay ? 'Finalizing...' : 'Finalize'}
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

export default DailyAttendanceLogPage;
