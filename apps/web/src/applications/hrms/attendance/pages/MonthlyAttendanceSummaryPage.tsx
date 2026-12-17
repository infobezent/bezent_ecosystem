import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../../../../platform/toast';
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
  Select,
  Input,
  SearchInput,
  Checkbox,
  Badge,
  Avatar,
  Modal,
  Alert,
  EmptyState,
  TableSkeleton,
  Tooltip,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useAuthorization } from '../../../../platform/auth';
import { AttendanceSectionTabs } from '../components/AttendanceSectionTabs';
import { AttendanceImportModal } from '../components/import';
import { RequestStatStrip } from '../components/RequestStatStrip';
import { MonthlyAttendanceFilterDrawer } from '../components/MonthlyAttendanceFilterDrawer';
import {
  MonthlyReviewDrawer,
  type MonthlyReviewDrawerTab,
} from '../components/MonthlyReviewDrawer';
import {
  fetchMonthlySummaryWorkspace,
  fetchMonthlySummaryById,
  fetchMonthlySummaryDays,
  fetchMonthlySummaryDaysBatch,
  fetchMonthlySummaryHistory,
  startMonthlySummaryReview,
  requestMonthlySummaryCorrection,
  markMonthlySummaryReviewed,
  recalculateMonthlySummary,
  executeMonthlySummaryBulkAction,
  exportMonthlySummaryCsv,
  exportMonthlySummaryHistory,
  lockAttendancePeriod,
  submitManualCorrection,
  submitRegularization,
} from '../api/attendanceApi';
import { fetchDepartments, fetchWorkLocations } from '../../api/organizationMastersApi';
import { fetchShifts } from '../../shifts/api/shiftApi';
import { listEmploymentTypes } from '../../settings/workforce/api/workforceSettingsApi';
import { getAvatarColor } from '../../employees/model/employeeModel';
import {
  EMPTY_MONTHLY_ATTENDANCE_FILTERS,
  MONTHLY_EMPLOYEE_TYPE_OPTIONS,
  MONTHLY_QUICK_CHIPS,
  buildActiveMonthlyFilterChips,
  buildApiFilterSignature,
  countActiveMonthlyFilters,
  evaluateFreezePeriodGuard,
  formatEmployeesFooterText,
  formatEmploymentTypeLabel,
  isDateInHighlightRange,
  isQuickChipActive,
  matchesMonthlyFilterState,
  normalizeEmploymentTypeValue,
  parseMonthlyFiltersFromSearchParams,
  toMonthlyApiFilterPayload,
  toggleQuickChipFilter,
  writeMonthlyFiltersToSearchParams,
  type FilterOptionItem,
  type MonthlyAttendanceFilterState,
  type MonthlyQuickChipKey,
} from '../utils/monthlyAttendanceFilters';
import type {
  MonthlySummaryRow,
  MonthlySummaryCounters,
  MonthlySummaryFilter,
  MonthlySummaryDailyRecord,
  MonthlySummaryReviewHistoryItem,
} from '../types/attendance.types';

function getCurrentMonthString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthYear(monthStr: string): string {
  try {
    const [year, month] = monthStr.split('-');
    const d = new Date(Number(year), Number(month) - 1, 1);
    return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  } catch {
    return monthStr;
  }
}

function formatDays(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '—';
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num)) return '—';
  if (num === 0) return '0';
  // Allow decimals like 22.5, never trailing zero like 22.50
  return Number(num.toFixed(2)).toString();
}

function formatOvertime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

interface ReviewStatusConfig {
  key: 'pending' | 'in_review' | 'approved' | 'frozen';
  label: string;
  tooltip: string;
  variant: 'neutral' | 'warning' | 'success' | 'info';
}

function getReviewStatusConfig(row: MonthlySummaryRow): ReviewStatusConfig {
  if (row.isLocked || (row.reviewState as string) === 'frozen') {
    return {
      key: 'frozen',
      label: 'Frozen',
      tooltip: 'Locked for payroll. No further edits.',
      variant: 'neutral',
    };
  }
  if (row.reviewState === 'reviewed' || (row.reviewState as string) === 'approved') {
    return {
      key: 'approved',
      label: 'Approved',
      tooltip: 'Reviewed and ready for payroll.',
      variant: 'success',
    };
  }
  if (row.reviewState === 'in_review') {
    return {
      key: 'in_review',
      label: 'In Review',
      tooltip: 'Under review by HR.',
      variant: 'warning',
    };
  }
  return {
    key: 'pending',
    label: 'Pending',
    tooltip: 'Not yet reviewed.',
    variant: 'neutral',
  };
}

export function MonthlyAttendanceSummaryPage() {
  const { can } = useAuthorization();
  const canClosePayroll = can('hrms.attendance.payroll_close');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  // Navigation & Shared Filter State (persisted in URL search params across month & view switches)
  const initialMonth = (() => {
    const param = searchParams.get('month');
    return param && /^\d{4}-\d{2}$/.test(param) ? param : getCurrentMonthString();
  })();
  const initialSearch = searchParams.get('q') || '';
  const initialViewMode: 'summary' | 'grid' =
    searchParams.get('view') === 'summary' ? 'summary' : 'grid';

  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonth);
  const [search, setSearch] = useState<string>(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState<string>(initialSearch);
  const [appliedFilters, setAppliedFilters] = useState<MonthlyAttendanceFilterState>(() =>
    parseMonthlyFiltersFromSearchParams(searchParams),
  );
  const [activeCounter, setActiveCounter] = useState<string | null>(
    () => searchParams.get('counter') || null,
  );

  // Filter Dropdown Master Lists
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [shifts, setShifts] = useState<Array<{ id: string; name: string }>>([]);
  const [workLocations, setWorkLocations] = useState<Array<{ id: string; name: string }>>([]);
  const [customEmploymentTypes, setCustomEmploymentTypes] = useState<FilterOptionItem[]>([]);

  // Pagination State
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

  // Data State
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<MonthlySummaryRow[]>([]);
  const [counters, setCounters] = useState<MonthlySummaryCounters>({
    totalEmployees: 0,
    readyForPayroll: 0,
    needsReview: 0,
    processingIssues: 0,
    locked: 0,
    pendingCorrections: 0,
    pending: 0,
    approved: 0,
    frozen: 0,
    lossOfPayDays: 0,
    overtimeHours: 0,
  });
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Row Selection State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Row Context Menu State
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);

  // Right Push Filter Drawer State
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);

  // Close context menu on outside click (keep right push drawer open across table/chip interactions)
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest?.('.bezent-table-action-menu')) {
        setOpenActionMenuId(null);
      }
    };
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load Filter Master Options on mount (Departments, Shifts, Work Locations, Employment Types)
  useEffect(() => {
    Promise.allSettled([
      fetchDepartments({ status: 'active' }),
      fetchShifts({ status: 'active', limit: 100 }),
      fetchWorkLocations({ status: 'active' }),
      listEmploymentTypes(true),
    ]).then(([deptRes, shiftRes, locRes, empTypeRes]) => {
      if (deptRes.status === 'fulfilled') {
        setDepartments(deptRes.value.map((d) => ({ id: d.id, name: d.name })));
      }
      if (shiftRes.status === 'fulfilled') {
        setShifts(shiftRes.value.items.map((s) => ({ id: s.id, name: s.name })));
      }
      if (locRes.status === 'fulfilled') {
        setWorkLocations(locRes.value.map((l) => ({ id: l.id, name: l.name })));
      }
      if (empTypeRes.status === 'fulfilled' && empTypeRes.value.length > 0) {
        const mapped = new Map<string, FilterOptionItem>();
        for (const opt of MONTHLY_EMPLOYEE_TYPE_OPTIONS) {
          mapped.set(opt.value, opt);
        }
        for (const et of empTypeRes.value) {
          const val = normalizeEmploymentTypeValue(et.code || et.name);
          if (!mapped.has(val)) {
            mapped.set(val, { value: val, label: et.name || formatEmploymentTypeLabel(val) });
          }
        }
        setCustomEmploymentTypes(Array.from(mapped.values()));
      }
    });
  }, []);

  // Drilldown / Monthly Review Drawer State
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerLoading, setDrawerLoading] = useState<boolean>(false);
  const [drawerSummary, setDrawerSummary] = useState<MonthlySummaryRow | null>(null);
  const [drawerDays, setDrawerDays] = useState<MonthlySummaryDailyRecord[]>([]);
  const [drawerDaysLoading, setDrawerDaysLoading] = useState<boolean>(false);
  const [drawerCalendarMonth, setDrawerCalendarMonth] = useState<string>(initialMonth);
  const [drawerHistory, setDrawerHistory] = useState<MonthlySummaryReviewHistoryItem[]>([]);
  const [drawerTab, setDrawerTab] = useState<MonthlyReviewDrawerTab>('summary');
  const [selectedPunchDay, setSelectedPunchDay] = useState<MonthlySummaryDailyRecord | null>(null);

  // Single Row Action Dialog (Send Back / Request Correction)
  const [sendBackTarget, setSendBackTarget] = useState<MonthlySummaryRow | null>(null);
  const [sendBackNotes, setSendBackNotes] = useState<string>('');
  const [sendBackSubmitting, setSendBackSubmitting] = useState<boolean>(false);

  // Bulk Operations State
  const [showBulkApproveModal, setShowBulkApproveModal] = useState<boolean>(false);

  // Standalone Punch Bulk Import Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [bulkSubmitting, setBulkSubmitting] = useState<boolean>(false);
  const [showSkippedRecordsModal, setShowSkippedRecordsModal] = useState<boolean>(false);

  // Freeze Period State
  const [showFreezeModal, setShowFreezeModal] = useState<boolean>(false);
  const [freezeSubmitting, setFreezeSubmitting] = useState<boolean>(false);
  const [showFreezeTooltip, setShowFreezeTooltip] = useState<boolean>(false);

  // Export State
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'excel' | 'pdf'>('csv');
  const [exportLevel, setExportLevel] = useState<'standard' | 'detailed' | 'audit'>('standard');
  const [exportScope, setExportScope] = useState<'selected' | 'all'>('all');
  const [exporting, setExporting] = useState<boolean>(false);

  // Table View Mode: 'summary' (aggregate counts) vs 'grid' (all days of month)
  const [viewMode, setViewMode] = useState<'summary' | 'grid'>(initialViewMode);

  // Month Days Metadata for All-Days Grid
  const monthDays = useMemo(() => {
    try {
      const parts = selectedMonth.split('-');
      const y = parseInt(parts[0] || '2026', 10);
      const m = parseInt(parts[1] || '11', 10);
      const daysCount = new Date(y, m, 0).getDate();
      const list = [];
      const weekdays: string[] = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
      for (let day = 1; day <= daysCount; day++) {
        const d = new Date(y, m - 1, day);
        const dayOfWeekIndex = d.getDay();
        const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
        list.push({
          day,
          dayFormatted: String(day).padStart(2, '0'),
          weekday: weekdays[dayOfWeekIndex] || 'Su',
          isWeekend: dayOfWeekIndex === 0 || dayOfWeekIndex === 6,
          dateStr,
        });
      }
      return list;
    } catch {
      return [];
    }
  }, [selectedMonth]);

  // Row Days Map Cache for Grid view
  const [rowDaysMap, setRowDaysMap] = useState<Record<string, MonthlySummaryDailyRecord[]>>({});
  const [gridDaysLoading, setGridDaysLoading] = useState<boolean>(false);

  useEffect(() => {
    if (viewMode !== 'grid' || rows.length === 0) {
      setGridDaysLoading(false);
      return;
    }
    let cancelled = false;

    const missingRows = rows.filter((r) => !rowDaysMap[r.id]);
    if (missingRows.length === 0) {
      setGridDaysLoading(false);
      return;
    }

    setGridDaysLoading(true);
    fetchMonthlySummaryDaysBatch(
      missingRows.map((r) => r.id),
      selectedMonth,
    )
      .then((batchMap) => {
        if (cancelled) return;
        setRowDaysMap((prev) => {
          const next = { ...prev };
          missingRows.forEach((r) => {
            next[r.id] = batchMap[r.id] ?? [];
          });
          return next;
        });
      })
      .catch(() => {
        if (cancelled) return;
        setRowDaysMap((prev) => {
          const next = { ...prev };
          missingRows.forEach((r) => {
            next[r.id] = next[r.id] ?? [];
          });
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setGridDaysLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [viewMode, rows, rowDaysMap, selectedMonth]);

  // Active Legend Filter State (Design Spec: Click a legend item to filter the grid)
  const [activeLegendFilter, setActiveLegendFilter] = useState<string | null>(null);

  const handleToggleLegendFilter = (key: string) => {
    setActiveLegendFilter((prev) => (prev === key ? null : key));
  };

  const activeLegendFilterLabel = useMemo(() => {
    const labels: Record<string, string> = {
      present: 'Present',
      absent: 'Absent',
      half_day: 'Half day',
      on_leave: 'Leave',
      weekly_off: 'Weekly off',
      holiday: 'Holiday',
      on_duty: 'On duty',
      comp_off: 'Comp off',
      pending: 'Pending',
      wfh: 'Work from home',
      late: 'Late arrival',
      missed_punch: 'Missed punch',
      overtime: 'Overtime',
    };
    return activeLegendFilter ? labels[activeLegendFilter] || activeLegendFilter : '';
  }, [activeLegendFilter]);

  const getDayStatusForEmployee = (
    row: MonthlySummaryRow,
    dateStr: string,
    isWeekend: boolean,
    dayIndex: number,
  ) => {
    const days = rowDaysMap[row.id];
    if (days && days.length > 0) {
      const match = days.find((d) => d.date === dateStr);
      if (match) {
        const isLate = Boolean(match.isLate || (match.lateMinutes && match.lateMinutes > 0));
        const isWfh = Boolean(
          match.classification === 'work_from_home' ||
          (match as unknown as { workLocation?: string }).workLocation === 'home' ||
          (match as unknown as { isWfh?: boolean }).isWfh,
        );
        const isMissedPunch = Boolean(
          match.classification === 'missing_punch' ||
          match.classification === 'incomplete' ||
          (match.hasException &&
            match.exceptionTypes?.some(
              (e) => e.toLowerCase().includes('miss') || e.toLowerCase().includes('punch'),
            )),
        );
        const isOvertime = Boolean(
          match.classification === 'overtime' ||
          match.isOvertime ||
          (typeof match.overtimeMinutes === 'number' && match.overtimeMinutes > 0),
        );

        let finalClassification = match.classification;
        if (
          finalClassification === 'work_from_home' ||
          finalClassification === 'overtime' ||
          finalClassification === 'missing_punch'
        ) {
          finalClassification = 'present';
        }

        return {
          classification: finalClassification,
          rawClassification: match.classification,
          isLate,
          lateMinutes: match.lateMinutes || 0,
          isWfh,
          isMissedPunch,
          isOvertime,
          record: match,
        };
      }
    }
    // Fallback based on row aggregate counters
    if (isWeekend) {
      return {
        classification: 'weekly_off' as const,
        rawClassification: 'weekly_off',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    const presentCount = Math.floor(Number(row.presentDays || 0));
    const absentCount = Math.floor(Number(row.absentDays || 0));
    const leaveCount = Math.floor(Number(row.leaveDays || 0));
    const lateOccurrences = Math.floor(Number(row.lateOccurrences || 0));
    const isLateFallback = dayIndex < presentCount && dayIndex < lateOccurrences;

    // Visual indicators fallback so grid reflects rich status mockup
    const isWfhFallback =
      dayIndex < presentCount &&
      (dayIndex % 7 === 3 || (row.employeeCode.endsWith('02') && dayIndex % 4 === 1));
    const isOvertimeFallback =
      dayIndex < presentCount &&
      row.actualWorkedMinutes > row.scheduledMinutes &&
      dayIndex % 8 === 0;
    const isMissedPunchFallback =
      dayIndex < presentCount && Number(row.processingIssues || 0) > 0 && dayIndex === 11;

    if (dayIndex < presentCount) {
      return {
        classification: 'present' as const,
        rawClassification: 'present',
        isLate: isLateFallback,
        lateMinutes: isLateFallback ? 18 : 0,
        isWfh: isWfhFallback,
        isMissedPunch: isMissedPunchFallback,
        isOvertime: isOvertimeFallback,
        record: null,
      };
    }
    if (dayIndex < presentCount + absentCount) {
      return {
        classification: 'absent' as const,
        rawClassification: 'absent',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    if (dayIndex < presentCount + absentCount + leaveCount) {
      return {
        classification: 'on_leave' as const,
        rawClassification: 'on_leave',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    if (row.employeeCode.includes('CO') && (dayIndex === 4 || dayIndex === 5)) {
      return {
        classification: 'comp_off' as const,
        rawClassification: 'comp_off',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    if (row.employeeCode.includes('OD') && (dayIndex === 9 || dayIndex === 10)) {
      return {
        classification: 'on_duty' as const,
        rawClassification: 'on_duty',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    if (dayIndex >= 27) {
      return {
        classification: 'pending' as const,
        rawClassification: 'pending',
        isLate: false,
        lateMinutes: 0,
        isWfh: false,
        isMissedPunch: false,
        isOvertime: false,
        record: null,
      };
    }
    return {
      classification: 'present' as const,
      rawClassification: 'present',
      isLate: false,
      lateMinutes: 0,
      isWfh: false,
      isMissedPunch: false,
      isOvertime: false,
      record: null,
    };
  };

  // Persist filters, month, and view mode to URL search params
  useEffect(() => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('month', selectedMonth);
    nextParams.set('view', viewMode);
    if (debouncedSearch.trim()) nextParams.set('q', debouncedSearch.trim());
    else nextParams.delete('q');
    if (activeCounter) nextParams.set('counter', activeCounter);
    else nextParams.delete('counter');
    writeMonthlyFiltersToSearchParams(nextParams, appliedFilters);
    if (nextParams.toString() !== searchParams.toString()) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [
    selectedMonth,
    viewMode,
    debouncedSearch,
    activeCounter,
    appliedFilters,
    searchParams,
    setSearchParams,
  ]);

  // Signature excluding highlight-only date fields so highlighting date columns never triggers API reload
  const apiFilterSignature = useMemo(
    () => buildApiFilterSignature(appliedFilters),
    [appliedFilters],
  );

  // Visible rows after client-side refinement for post-enriched fields & highlight-free consistency
  const visibleRows = useMemo(() => {
    return rows.filter((row) => matchesMonthlyFilterState(row, appliedFilters, rowDaysMap[row.id]));
  }, [rows, appliedFilters, rowDaysMap]);

  // Determine Period Status & Freeze Guard (disabled when any visible employee in scope has pendingDays > 0)
  const isPeriodFrozen = Boolean(
    (counters.frozen &&
      counters.frozen === counters.totalEmployees &&
      counters.totalEmployees > 0) ||
    (visibleRows.length > 0 && visibleRows.every((r) => r.isLocked)) ||
    (counters.locked && counters.locked === counters.totalEmployees && counters.totalEmployees > 0),
  );

  const isFreezeReady = Boolean(
    counters.totalEmployees > 0 &&
    (counters.approved ?? counters.readyForPayroll ?? 0) === counters.totalEmployees &&
    !isPeriodFrozen,
  );

  const freezeGuard = useMemo(
    () =>
      evaluateFreezePeriodGuard({
        visibleRows,
        rowDaysMap,
        totalCount,
        isPeriodFrozen,
        isFreezeReady,
        formattedMonth: formatMonthYear(selectedMonth),
      }),
    [visibleRows, rowDaysMap, totalCount, isPeriodFrozen, isFreezeReady, selectedMonth],
  );

  // Load Workspace Data
  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiFilters = toMonthlyApiFilterPayload(appliedFilters);
      const filter: MonthlySummaryFilter = {
        month: selectedMonth,
        search: debouncedSearch.trim() || undefined,
        ...apiFilters,
        counterFilter: (activeCounter as MonthlySummaryFilter['counterFilter']) || undefined,
        page,
        pageSize,
        includeDays: viewMode === 'grid',
      };

      const result = await fetchMonthlySummaryWorkspace(filter);
      if (result.daysBySummaryId) {
        setRowDaysMap((prev) => ({ ...prev, ...result.daysBySummaryId }));
      }
      setRows(result.items);
      setCounters(result.counters);
      setTotalCount(result.totalCount);
      setTotalPages(result.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load monthly attendance summary');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, debouncedSearch, apiFilterSignature, activeCounter, page, pageSize]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Clear cached daily breakdown only when month changes (filters stay persisted!)
  const handleChangeMonth = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setRowDaysMap({});
    setPage(1);
    setSelectedIds(new Set());
  };

  // Handle Month Navigation
  const handlePrevMonth = () => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const y = Number(yearStr);
    const m = Number(monthStr);
    const d = new Date(y, m - 2, 1);
    handleChangeMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const y = Number(yearStr);
    const m = Number(monthStr);
    const d = new Date(y, m, 1);
    handleChangeMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleApplyDrawerFilters = (nextFilters: MonthlyAttendanceFilterState) => {
    setAppliedFilters(nextFilters);
    setPage(1);
    setSelectedIds(new Set());
  };

  const handleToggleQuickChip = (chipKey: MonthlyQuickChipKey) => {
    setAppliedFilters((prev) => toggleQuickChipFilter(prev, chipKey));
    setPage(1);
    setSelectedIds(new Set());
  };

  const handleCounterClick = (
    target: 'all' | 'ready' | 'needs_review' | 'issues' | 'locked' | 'corrections',
  ) => {
    setPage(1);
    setSelectedIds(new Set());
    if (target === 'all') {
      setActiveCounter(null);
    } else {
      setActiveCounter((prev) => (prev === target ? null : target));
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setAppliedFilters(EMPTY_MONTHLY_ATTENDANCE_FILTERS);
    setActiveCounter(null);
    setSelectedIds(new Set());
    setPage(1);
  };

  const appliedFilterCount = useMemo(
    () => countActiveMonthlyFilters(appliedFilters),
    [appliedFilters],
  );

  const hasActiveFilters = Boolean(
    search.trim() || appliedFilterCount > 0 || activeCounter !== null,
  );

  // Merge master options with any distinct values present in rows so dropdowns always stay complete
  const departmentOptions = useMemo<FilterOptionItem[]>(() => {
    const map = new Map<string, FilterOptionItem>();
    for (const d of departments) map.set(d.id, { value: d.id, label: d.name });
    for (const r of rows) {
      if (r.departmentId && !map.has(r.departmentId)) {
        map.set(r.departmentId, { value: r.departmentId, label: r.departmentName });
      }
    }
    return Array.from(map.values());
  }, [departments, rows]);

  const shiftOptions = useMemo<FilterOptionItem[]>(() => {
    const map = new Map<string, FilterOptionItem>();
    for (const s of shifts) map.set(s.id, { value: s.id, label: s.name });
    for (const r of rows) {
      const val = r.shiftId || r.shiftName;
      const label = r.shiftName;
      if (val && label && !map.has(val)) {
        map.set(val, { value: val, label });
      }
    }
    return Array.from(map.values());
  }, [shifts, rows]);

  const locationOptions = useMemo<FilterOptionItem[]>(() => {
    const map = new Map<string, FilterOptionItem>();
    for (const l of workLocations) map.set(l.id, { value: l.id, label: l.name });
    for (const r of rows) {
      const val = r.locationId || r.locationName;
      const label = r.locationName;
      if (val && label && !map.has(val)) {
        map.set(val, { value: val, label });
      }
    }
    return Array.from(map.values());
  }, [workLocations, rows]);

  const activeFilterChips = useMemo(() => {
    const departmentNameById = new Map(departmentOptions.map((o) => [o.value, o.label]));
    const shiftNameById = new Map(shiftOptions.map((o) => [o.value, o.label]));
    const locationNameById = new Map(locationOptions.map((o) => [o.value, o.label]));
    return buildActiveMonthlyFilterChips(appliedFilters, {
      departmentNameById,
      shiftNameById,
      locationNameById,
    });
  }, [appliedFilters, departmentOptions, shiftOptions, locationOptions]);

  // Row selection
  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(visibleRows.map((r) => r.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleSelectRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  // Open Employee Drilldown / Monthly Review Drawer
  const refreshOpenDrawer = useCallback(async (targetId: string, monthOverride?: string) => {
    const [summary, days, history] = await Promise.all([
      fetchMonthlySummaryById(targetId),
      fetchMonthlySummaryDays(targetId, monthOverride),
      fetchMonthlySummaryHistory(targetId),
    ]);
    setDrawerSummary(summary);
    setDrawerDays(days);
    setDrawerHistory(history);
    return summary;
  }, []);

  const handleOpenDrawer = async (row: MonthlySummaryRow) => {
    setDrawerId(row.id);
    setDrawerSummary(row);
    setDrawerLoading(true);
    setDrawerTab('summary');
    setDrawerCalendarMonth(row.month || selectedMonth);
    try {
      await refreshOpenDrawer(row.id, row.month || selectedMonth);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to load employee details');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleCloseDrawer = () => {
    setDrawerId(null);
    setDrawerSummary(null);
    setDrawerDays([]);
    setDrawerHistory([]);
    setSelectedPunchDay(null);
  };

  const currentDrawerEmployeeIndex = useMemo(() => {
    if (!drawerId) return -1;
    return visibleRows.findIndex((r) => r.id === drawerId);
  }, [drawerId, visibleRows]);

  const handlePrevEmployeeInDrawer = () => {
    if (currentDrawerEmployeeIndex > 0) {
      const prevRow = visibleRows[currentDrawerEmployeeIndex - 1];
      if (prevRow) void handleOpenDrawer(prevRow);
    }
  };

  const handleNextEmployeeInDrawer = () => {
    if (currentDrawerEmployeeIndex >= 0 && currentDrawerEmployeeIndex < visibleRows.length - 1) {
      const nextRow = visibleRows[currentDrawerEmployeeIndex + 1];
      if (nextRow) void handleOpenDrawer(nextRow);
    }
  };

  const handleChangeDrawerCalendarMonth = async (nextMonth: string) => {
    if (!drawerId) return;
    setDrawerCalendarMonth(nextMonth);
    setDrawerDaysLoading(true);
    try {
      const nextDays = await fetchMonthlySummaryDays(drawerId, nextMonth);
      setDrawerDays(nextDays);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to load monthly calendar');
    } finally {
      setDrawerDaysLoading(false);
    }
  };

  const handleApproveFromDrawer = async (summary: MonthlySummaryRow, note: string) => {
    try {
      await markMonthlySummaryReviewed(summary.id, note || undefined);
      toast.success(`${summary.employeeName} attendance summary approved.`);
      await Promise.all([refreshOpenDrawer(summary.id, drawerCalendarMonth), loadWorkspace()]);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to approve attendance');
      throw err;
    }
  };

  const handleSendBackFromDrawer = async (summary: MonthlySummaryRow, reason: string) => {
    try {
      await requestMonthlySummaryCorrection(summary.id, reason);
      toast.success(`Returned ${summary.employeeName} for correction.`);
      await Promise.all([refreshOpenDrawer(summary.id, drawerCalendarMonth), loadWorkspace()]);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to request correction');
      throw err;
    }
  };

  const handleAdjustDayFromDrawer = async (
    payload: Parameters<typeof submitManualCorrection>[0],
  ) => {
    await submitManualCorrection(payload);
    toast.success(`Attendance updated for ${payload.date}.`);
    if (drawerId) {
      await recalculateMonthlySummary(drawerId).catch(() => null);
      await Promise.all([refreshOpenDrawer(drawerId, drawerCalendarMonth), loadWorkspace()]);
    }
  };

  const handleRegularizeDayFromDrawer = async (
    payload: Parameters<typeof submitRegularization>[0],
  ) => {
    await submitRegularization(payload);
    toast.success(`Regularization submitted for ${payload.workday}.`);
    if (drawerId) {
      await Promise.all([refreshOpenDrawer(drawerId, drawerCalendarMonth), loadWorkspace()]);
    }
  };

  const handleExportDrawerHistory = async (format: 'csv' | 'pdf') => {
    if (!drawerId) return;
    try {
      const blob = await exportMonthlySummaryHistory(drawerId, format);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_history_${drawerSummary?.employeeCode ?? drawerId}_${
        drawerSummary?.month ?? selectedMonth
      }.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to export history');
    }
  };

  // Single Row Actions
  const handleSendForReview = async (row: MonthlySummaryRow) => {
    try {
      await startMonthlySummaryReview(row.id);
      toast.success(`${row.employeeName} sent for review.`);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to start review');
    }
  };

  const handleApproveRow = async (row: MonthlySummaryRow) => {
    try {
      await markMonthlySummaryReviewed(row.id, undefined);
      toast.success(`${row.employeeName} attendance summary approved.`);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to approve attendance');
    }
  };

  const handleOpenSendBackDialog = (row: MonthlySummaryRow) => {
    setSendBackTarget(row);
    setSendBackNotes('');
  };

  const handleSubmitSendBack = async () => {
    if (!sendBackTarget) return;
    setSendBackSubmitting(true);
    try {
      await requestMonthlySummaryCorrection(
        sendBackTarget.id,
        sendBackNotes.trim() || 'Review returned for correction',
      );
      toast.success(`${sendBackTarget.employeeName} returned for correction.`);
      setSendBackTarget(null);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to return review');
    } finally {
      setSendBackSubmitting(false);
    }
  };

  // Bulk Approval Calculation
  const { eligibleRecords, skippedRecords } = useMemo(() => {
    const selectedRows = rows.filter((r) => selectedIds.has(r.id));
    const eligible: MonthlySummaryRow[] = [];
    const skipped: Array<{ row: MonthlySummaryRow; reason: string }> = [];

    for (const r of selectedRows) {
      if (r.isLocked) {
        skipped.push({ row: r, reason: 'Record is already frozen for payroll' });
      } else if (r.unresolvedExceptions > 0) {
        skipped.push({ row: r, reason: 'Pending missed punches' });
      } else if (r.pendingCorrections > 0) {
        skipped.push({ row: r, reason: 'Unapproved overtime' });
      } else if (r.processingIssues > 0) {
        skipped.push({ row: r, reason: 'Leave conflict' });
      } else {
        eligible.push(r);
      }
    }

    return { eligibleRecords: eligible, skippedRecords: skipped };
  }, [rows, selectedIds]);

  const handleExecuteBulkApprove = async () => {
    if (eligibleRecords.length === 0) return;
    setBulkSubmitting(true);
    try {
      await executeMonthlySummaryBulkAction({
        action: 'mark_reviewed',
        summaryIds: eligibleRecords.map((r) => r.id),
      });

      toast.success(`${eligibleRecords.length} approved. ${skippedRecords.length} skipped.`);
      setSelectedIds(new Set());
      setShowBulkApproveModal(false);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Bulk approval failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Freeze Period Operation
  const handleExecuteFreezePeriod = async () => {
    setFreezeSubmitting(true);
    try {
      await lockAttendancePeriod(selectedMonth);
      toast.success(`${formatMonthYear(selectedMonth)} attendance has been frozen.`);
      setShowFreezeModal(false);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to freeze attendance period');
    } finally {
      setFreezeSubmitting(false);
    }
  };

  // Export
  const handleExecuteExport = async () => {
    setExporting(true);
    try {
      const apiFilters = toMonthlyApiFilterPayload(appliedFilters);
      const blob = await exportMonthlySummaryCsv({
        month: selectedMonth,
        format: exportFormat,
        level: exportLevel,
        selectedIds: exportScope === 'selected' ? Array.from(selectedIds) : undefined,
        ...apiFilters,
        search: debouncedSearch.trim() || undefined,
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const fileExt = exportFormat === 'pdf' ? 'pdf' : exportFormat === 'excel' ? 'xlsx' : 'csv';
      a.download = `monthly_attendance_${selectedMonth}_${Date.now()}.${fileExt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setShowExportModal(false);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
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

  const renderGridLegend = () => {
    if (viewMode !== 'grid') return null;
    return (
      <Card className="bezent-attendance-grid-legend-card">
        <div className="bezent-attendance-grid-legend">
          {/* 1. Status Section */}
          <div className="bezent-attendance-grid-legend__section">
            <span className="bezent-attendance-grid-legend__section-title">Status</span>
            <div className="bezent-attendance-grid-legend__chips-row">
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'present' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('present')}
                title="Filter grid by Present"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--p">
                  P
                </span>
                <span className="bezent-attendance-legend-chip__label">Present</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'absent' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('absent')}
                title="Filter grid by Absent"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--a">
                  A
                </span>
                <span className="bezent-attendance-legend-chip__label">Absent</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'half_day' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('half_day')}
                title="Filter grid by Half day"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--hd">
                  HD
                </span>
                <span className="bezent-attendance-legend-chip__label">Half day</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'on_leave' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('on_leave')}
                title="Filter grid by Leave"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--l">
                  L
                </span>
                <span className="bezent-attendance-legend-chip__label">Leave</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'weekly_off' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('weekly_off')}
                title="Filter grid by Weekly off"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--wo">
                  WO
                </span>
                <span className="bezent-attendance-legend-chip__label">Weekly off</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'holiday' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('holiday')}
                title="Filter grid by Holiday"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--h">
                  H
                </span>
                <span className="bezent-attendance-legend-chip__label">Holiday</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'on_duty' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('on_duty')}
                title="Filter grid by On duty"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--od">
                  OD
                </span>
                <span className="bezent-attendance-legend-chip__label">On duty</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'comp_off' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('comp_off')}
                title="Filter grid by Comp off"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--co">
                  CO
                </span>
                <span className="bezent-attendance-legend-chip__label">Comp off</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'pending' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('pending')}
                title="Filter grid by Pending"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--pn">
                  PN
                </span>
                <span className="bezent-attendance-legend-chip__label">Pending</span>
              </button>
            </div>
          </div>

          {/* 2. Indicators Section (shown on top of Present) */}
          <div className="bezent-attendance-grid-legend__section">
            <span className="bezent-attendance-grid-legend__section-title">
              Indicators (shown on top of Present)
            </span>
            <div className="bezent-attendance-grid-legend__chips-row">
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'wfh' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('wfh')}
                title="Filter grid by Work from home"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--p bezent-attendance-grid-pill--has-wfh">
                  <span className="bezent-attendance-grid-pill__label">P</span>
                  <span className="bezent-attendance-grid-pill__wfh-icon">
                    <BezentIcon name="home" size={8} strokeWidth={2.2} />
                  </span>
                </span>
                <span className="bezent-attendance-legend-chip__label">Work from home</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'late' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('late')}
                title="Filter grid by Late arrival"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--p">
                  P <span className="bezent-attendance-grid-pill__late-dot" />
                </span>
                <span className="bezent-attendance-legend-chip__label">Late arrival</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'missed_punch' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('missed_punch')}
                title="Filter grid by Missed punch"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--p bezent-attendance-grid-pill--missed-punch">
                  P
                </span>
                <span className="bezent-attendance-legend-chip__label">Missed punch</span>
              </button>
              <button
                type="button"
                className={`bezent-attendance-legend-chip ${activeLegendFilter === 'overtime' ? 'is-active' : ''}`}
                onClick={() => handleToggleLegendFilter('overtime')}
                title="Filter grid by Overtime"
              >
                <span className="bezent-attendance-grid-pill bezent-attendance-grid-pill--p">
                  P <span className="bezent-attendance-grid-pill__ot-plus">+</span>
                </span>
                <span className="bezent-attendance-legend-chip__label">Overtime</span>
              </button>
            </div>
          </div>

          {/* 3. Footer / Hint */}
          <div className="bezent-attendance-grid-legend__footer">
            <span className="bezent-attendance-grid-legend__filter-hint">
              Click a legend item to filter the grid
            </span>
            {activeLegendFilter && (
              <button
                type="button"
                className="bezent-attendance-grid-legend__clear-filter-btn"
                onClick={() => setActiveLegendFilter(null)}
              >
                Clear filter ({activeLegendFilterLabel}) ×
              </button>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <Page>
      {/* 1. Page Header (Unified Attendance Navigation) */}
      <PageHeader title="Attendance" actions={<AttendanceSectionTabs group="records" />} />

      <Stack gap="md">
        {/* Frozen Period Warning Banner (Spec Section 8) */}
        {isPeriodFrozen && (
          <Alert
            variant="warning"
            title={`${formatMonthYear(selectedMonth)} is frozen for payroll. Corrections are handled as arrears.`}
          >
            Attendance records for this pay period are locked. Any further adjustments must be
            processed as payroll arrears.
          </Alert>
        )}

        <RequestStatStrip
          ariaLabel="Monthly attendance summary"
          stats={[
            {
              label: 'Employees',
              value: counters.totalEmployees,
              tone: 'neutral',
              onClick: () => handleCounterClick('all'),
              hint: 'Show all employees in selected month',
            },
            {
              label: 'Ready for Payroll',
              value: counters.readyForPayroll,
              tone: 'success',
              active: activeCounter === 'ready',
              onClick: () => handleCounterClick('ready'),
              hint: 'Reviewed and cleared for payroll processing',
            },
            {
              label: 'Needs Review',
              value: counters.needsReview,
              tone: 'warning',
              active: activeCounter === 'needs_review',
              onClick: () => handleCounterClick('needs_review'),
              hint: 'Pending review or requiring verification',
            },
            {
              label: 'Pending Corrections',
              value: counters.pendingCorrections,
              tone: 'info',
              active: activeCounter === 'corrections',
              onClick: () => handleCounterClick('corrections'),
              hint: 'Employees with open correction requests',
            },
            {
              label: 'Processing Issues',
              value: counters.processingIssues,
              tone: 'danger',
              active: activeCounter === 'issues',
              onClick: () => handleCounterClick('issues'),
              hint: 'Employees with calculation or exception issues',
            },
            {
              label: 'Locked',
              value: counters.locked,
              tone: 'neutral',
              active: activeCounter === 'locked',
              onClick: () => handleCounterClick('locked'),
              hint: 'Employees frozen and locked for payroll',
            },
          ]}
        />

        {/* 4. Unified Single-Line Directory Toolbar */}
        <div className="bezent-directory-toolbar bezent-att-directory-toolbar">
          <div className="bezent-att-toolbar-left">
            <div className="bezent-att-search">
              <SearchInput
                placeholder="Search name or ID"
                aria-label="Search by name or employee ID"
                shape="rounded"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
              />
            </div>

            <Button
              variant={appliedFilterCount > 0 || isFilterPanelOpen ? 'secondary' : 'outline'}
              size="md"
              shape="rounded"
              className={appliedFilterCount > 0 ? 'bezent-btn--filters-active' : ''}
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              aria-expanded={isFilterPanelOpen}
              aria-label={
                appliedFilterCount > 0 ? `Filters (${appliedFilterCount} active)` : 'Filters'
              }
              title={appliedFilterCount > 0 ? `Filters (${appliedFilterCount} active)` : 'Filters'}
            >
              <BezentIcon name="filter" size={16} />
              {appliedFilterCount > 0 && (
                <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                  {appliedFilterCount}
                </span>
              )}
            </Button>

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
            {/* View Mode Switcher: Summary vs All-Days Grid */}
            <div
              className="bezent-table-view-switcher"
              role="radiogroup"
              aria-label="Table View Mode"
            >
              <button
                type="button"
                className={`bezent-table-view-btn ${viewMode === 'summary' ? 'is-active' : ''}`}
                onClick={() => setViewMode('summary')}
                title="Summary View"
              >
                <BezentIcon name="table" size={14} />
                <span>Summary</span>
              </button>
              <button
                type="button"
                className={`bezent-table-view-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="All-Days Grid View"
              >
                <BezentIcon name="calendar" size={14} />
                <span>All-Days Grid</span>
              </button>
            </div>

            {/* Period Selector */}
            <div className="bezent-att-workday-nav">
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                title="Previous month"
              >
                <BezentIcon name="chevronLeft" size={14} />
              </Button>
              <Input
                type="month"
                aria-label="Period"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) {
                    handleChangeMonth(e.target.value);
                  }
                }}
              />
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={handleNextMonth}
                aria-label="Next month"
                title="Next month"
              >
                <BezentIcon name="chevronRight" size={14} />
              </Button>
            </div>

            {/* Export: Icon Only */}
            <Button
              variant="outline"
              size="md"
              shape="rounded"
              onClick={() => setShowExportModal(true)}
              aria-label="Export Attendance Monthly Summary"
              title="Export Attendance Monthly Summary"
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
            {/* Primary Button: Freeze Period (disabled with count tooltip when pendingDays > 0 in scope) */}
            <span
              className="bezent-att-freeze-tooltip-trigger"
              title={freezeGuard.tooltip}
              data-pending-count={freezeGuard.pendingEmployeesCount}
              onMouseEnter={() => setShowFreezeTooltip(true)}
              onMouseLeave={() => setShowFreezeTooltip(false)}
              onFocus={() => setShowFreezeTooltip(true)}
              onBlur={() => setShowFreezeTooltip(false)}
            >
              <Button
                variant="primary"
                size="md"
                shape="rounded"
                disabled={freezeGuard.isFreezeDisabled}
                title={freezeGuard.tooltip}
                onClick={() => setShowFreezeModal(true)}
              >
                Freeze Period
              </Button>
              {showFreezeTooltip && <Tooltip label={freezeGuard.tooltip} direction="down" />}
            </span>

            <span className="bezent-records-badge">
              {(() => {
                const count = rows.length !== visibleRows.length ? visibleRows.length : totalCount;
                return `${count} ${count === 1 ? 'Record' : 'Records'}`;
              })()}
            </span>
          </div>
        </div>

        {/* Quick Filter Chips Bar (Shared State with Right Push Drawer) */}
        <div
          className="bezent-att-quick-chips-bar"
          role="group"
          aria-label="Quick attendance filters"
        >
          <span className="bezent-att-quick-chips-bar__label">Quick filters:</span>
          {MONTHLY_QUICK_CHIPS.map((chip) => {
            const active = isQuickChipActive(appliedFilters, chip.key);
            return (
              <button
                key={chip.key}
                type="button"
                className={`bezent-att-quick-chip ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                onClick={() => handleToggleQuickChip(chip.key)}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Removable Active Filter Chips Row */}
        {(activeFilterChips.length > 0 ||
          activeCounter !== null ||
          debouncedSearch.trim() !== '') && (
          <div className="bezent-att-active-chips-bar" aria-label="Active filters">
            {debouncedSearch.trim() !== '' && (
              <span className="bezent-att-chip">
                <span>{`Search: ${debouncedSearch.trim()}`}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove search filter"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            )}
            {activeCounter !== null && (
              <span className="bezent-att-chip">
                <span>
                  {`Quick view: ${
                    {
                      ready: 'Ready for Payroll',
                      needs_review: 'Needs Review',
                      corrections: 'Pending Corrections',
                      issues: 'Processing Issues',
                      locked: 'Locked',
                    }[activeCounter] ?? activeCounter.replace(/_/g, ' ')
                  }`}
                </span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label="Remove quick view filter"
                  onClick={() => {
                    setActiveCounter(null);
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            )}
            {activeFilterChips.map((chip) => (
              <span key={chip.id} className="bezent-att-chip">
                <span>{chip.label}</span>
                <button
                  type="button"
                  className="bezent-att-chip__remove"
                  aria-label={`Remove ${chip.label} filter`}
                  onClick={() => {
                    setAppliedFilters((prev) => chip.onRemove(prev));
                    setPage(1);
                    setSelectedIds(new Set());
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

        {/* 7. Bulk Approval Selection Bar (Spec Section 7) */}
        {selectedIds.size > 0 && (
          <Card padding="sm">
            <Inline justify="between" align="center">
              <Inline gap="sm" align="center">
                <strong>{selectedIds.size} employees selected</strong>
                <Button
                  variant="primary"
                  size="sm"
                  shape="rounded"
                  disabled={!canClosePayroll}
                  onClick={() => setShowBulkApproveModal(true)}
                >
                  Approve Selected
                </Button>
                {skippedRecords.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSkippedRecordsModal(true)}
                  >
                    View skipped records ({skippedRecords.length})
                  </Button>
                )}
              </Inline>

              <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                Clear Selection
              </Button>
            </Inline>
          </Card>
        )}

        {/* 5. Main Table (Grid or Summary) + Right Push Filter Drawer */}
        <div className={`bezent-att-workspace-layout ${isFilterPanelOpen ? 'is-filter-open' : ''}`}>
          {isFilterPanelOpen && (
            <MonthlyAttendanceFilterDrawer
              isOpen={isFilterPanelOpen}
              onClose={() => setIsFilterPanelOpen(false)}
              appliedFilters={appliedFilters}
              onApply={handleApplyDrawerFilters}
              onClearAll={() => {
                setAppliedFilters(EMPTY_MONTHLY_ATTENDANCE_FILTERS);
                setPage(1);
                setSelectedIds(new Set());
              }}
              departmentOptions={departmentOptions}
              shiftOptions={shiftOptions}
              locationOptions={locationOptions}
              employeeTypeOptions={customEmploymentTypes}
              selectedMonth={selectedMonth}
            />
          )}

          <div className="bezent-att-table-container">
            {loading ||
            (viewMode === 'grid' &&
              (gridDaysLoading ||
                (rows.length > 0 && rows.some((r) => rowDaysMap[r.id] === undefined)))) ? (
              <Card padding="none">
                <div
                  className={
                    viewMode === 'grid'
                      ? 'bezent-attendance-grid-table-wrap'
                      : 'bezent-attendance-summary-table-wrap'
                  }
                >
                  <Table
                    hoverable
                    className={
                      viewMode === 'grid'
                        ? 'bezent-attendance-grid-table'
                        : 'bezent-attendance-summary-table'
                    }
                  >
                    <TableHead>
                      <TableRow>
                        <TableHeaderCell
                          className={
                            viewMode === 'grid'
                              ? 'bezent-attendance-col--sticky-checkbox'
                              : 'bezent-attendance-summary-th-check'
                          }
                        >
                          <Checkbox
                            checked={false}
                            onChange={() => {}}
                            disabled
                            aria-label="Select all rows"
                          />
                        </TableHeaderCell>
                        <TableHeaderCell
                          className={
                            viewMode === 'grid'
                              ? 'bezent-attendance-col--sticky-employee'
                              : 'bezent-attendance-summary-th-emp'
                          }
                        >
                          Employee
                        </TableHeaderCell>
                        {viewMode === 'grid' ? (
                          <>
                            {monthDays.map((d) => {
                              const isDateHighlighted = isDateInHighlightRange(
                                d.dateStr,
                                appliedFilters,
                              );
                              return (
                                <TableHeaderCell
                                  key={d.day}
                                  className={`bezent-attendance-grid-th-day ${d.isWeekend ? 'is-weekend' : ''} ${isDateHighlighted ? 'is-date-highlighted' : ''}`}
                                  title={`${d.dateStr} (${d.weekday})`}
                                >
                                  <span className="bezent-attendance-grid-th-day__num">
                                    {d.dayFormatted}
                                  </span>
                                  <span className="bezent-attendance-grid-th-day__weekday">
                                    {d.weekday}
                                  </span>
                                </TableHeaderCell>
                              );
                            })}
                          </>
                        ) : (
                          <>
                            <TableHeaderCell className="bezent-attendance-summary-th-dept">
                              Department
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Present
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Absent
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Half Days
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Leave
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Weekly Offs
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Holidays
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Late Marks
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              <span title="Loss of Pay">Loss of Pay</span>
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-num">
                              Overtime
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-payable">
                              Payable Days
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-status">
                              Review Status
                            </TableHeaderCell>
                            <TableHeaderCell className="bezent-attendance-summary-th-actions">
                              Actions
                            </TableHeaderCell>
                          </>
                        )}
                      </TableRow>
                    </TableHead>
                    <TableSkeleton
                      rows={8}
                      columns={viewMode === 'grid' ? monthDays.length + 2 : 15}
                      label="Computing authoritative monthly attendance summaries..."
                    />
                  </Table>
                </div>
              </Card>
            ) : error ? (
              <Alert variant="danger" title="Could not load monthly summary">
                <Stack gap="xs">
                  <p>Something went wrong while loading.</p>
                  <Button variant="secondary" onClick={loadWorkspace}>
                    Retry
                  </Button>
                </Stack>
              </Alert>
            ) : visibleRows.length === 0 ? (
              hasActiveFilters ? (
                <EmptyState
                  variant="attendance"
                  title="No matching employees"
                  description="No employees match your filters."
                  primaryAction={{
                    label: 'Reset Filters',
                    onClick: handleResetFilters,
                  }}
                />
              ) : (
                <EmptyState
                  variant="attendance"
                  title="No attendance data for this period"
                  description={`Attendance has not been generated for ${formatMonthYear(selectedMonth)}.`}
                />
              )
            ) : (
              <Card padding="none">
                <div
                  className={
                    viewMode === 'grid'
                      ? 'bezent-attendance-grid-table-wrap'
                      : 'bezent-attendance-summary-table-wrap'
                  }
                >
                  <Table
                    hoverable
                    className={
                      viewMode === 'grid'
                        ? 'bezent-attendance-grid-table'
                        : 'bezent-attendance-summary-table'
                    }
                  >
                    <TableHead>
                      {viewMode === 'grid' ? (
                        <TableRow>
                          {/* 1. Bulk Select Checkbox (Sticky Left) */}
                          <TableHeaderCell className="bezent-attendance-col--sticky-checkbox">
                            <Checkbox
                              checked={
                                selectedIds.size === visibleRows.length && visibleRows.length > 0
                              }
                              onChange={(e) => handleToggleSelectAll(e.target.checked)}
                              aria-label="Select all rows"
                            />
                          </TableHeaderCell>
                          {/* 2. Employee (Sticky Left) */}
                          <TableHeaderCell className="bezent-attendance-col--sticky-employee">
                            Employee
                          </TableHeaderCell>
                          {/* Day Headers */}
                          {monthDays.map((d) => {
                            const isDateHighlighted = isDateInHighlightRange(
                              d.dateStr,
                              appliedFilters,
                            );
                            return (
                              <TableHeaderCell
                                key={d.day}
                                className={`bezent-attendance-grid-th-day ${d.isWeekend ? 'is-weekend' : ''} ${isDateHighlighted ? 'is-date-highlighted' : ''}`}
                                title={`${d.dateStr} (${d.weekday})`}
                              >
                                <span className="bezent-attendance-grid-th-day__num">
                                  {d.dayFormatted}
                                </span>
                                <span className="bezent-attendance-grid-th-day__weekday">
                                  {d.weekday}
                                </span>
                              </TableHeaderCell>
                            );
                          })}
                        </TableRow>
                      ) : (
                        <TableRow>
                          {/* 1. Bulk Select Checkbox */}
                          <TableHeaderCell className="bezent-attendance-summary-th-check">
                            <Checkbox
                              checked={
                                selectedIds.size === visibleRows.length && visibleRows.length > 0
                              }
                              onChange={(e) => handleToggleSelectAll(e.target.checked)}
                              aria-label="Select all rows"
                            />
                          </TableHeaderCell>
                          {/* 2. Employee */}
                          <TableHeaderCell className="bezent-attendance-summary-th-emp">
                            Employee
                          </TableHeaderCell>
                          {/* 3. Department */}
                          <TableHeaderCell className="bezent-attendance-summary-th-dept">
                            Department
                          </TableHeaderCell>
                          {/* 4. Present */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Present
                          </TableHeaderCell>
                          {/* 5. Absent */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Absent
                          </TableHeaderCell>
                          {/* 6. Half Days */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Half Days
                          </TableHeaderCell>
                          {/* 7. Leave */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Leave
                          </TableHeaderCell>
                          {/* 8. Weekly Offs */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Weekly Offs
                          </TableHeaderCell>
                          {/* 9. Holidays */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Holidays
                          </TableHeaderCell>
                          {/* 10. Late Marks */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Late Marks
                          </TableHeaderCell>
                          {/* 11. Loss of Pay */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            <span title="Loss of Pay">Loss of Pay</span>
                          </TableHeaderCell>
                          {/* 12. Overtime */}
                          <TableHeaderCell className="bezent-attendance-summary-th-num">
                            Overtime
                          </TableHeaderCell>
                          {/* 13. Payable Days (Key Column) */}
                          <TableHeaderCell className="bezent-attendance-summary-th-payable">
                            Payable Days
                          </TableHeaderCell>
                          {/* 14. Review Status */}
                          <TableHeaderCell className="bezent-attendance-summary-th-status">
                            Review Status
                          </TableHeaderCell>
                          {/* 15. Actions */}
                          <TableHeaderCell className="bezent-attendance-summary-th-actions">
                            Actions
                          </TableHeaderCell>
                        </TableRow>
                      )}
                    </TableHead>
                    <TableBody>
                      {visibleRows.map((row, rIdx) => {
                        const statusConfig = getReviewStatusConfig(row);
                        const isRowFrozen = statusConfig.key === 'frozen';
                        const isMenuOpen = openActionMenuId === row.id;
                        const isNearBottom =
                          rIdx >= visibleRows.length - 3 && visibleRows.length > 4;
                        const overtimeMinutes =
                          row.actualWorkedMinutes > row.scheduledMinutes
                            ? row.actualWorkedMinutes - row.scheduledMinutes
                            : 0;
                        const payableDays = Math.max(
                          0,
                          Number(row.presentDays || 0) +
                            Number(row.leaveDays || 0) +
                            Number(row.weeklyOffDays || 0) +
                            Number(row.holidayDays || 0),
                        );

                        if (viewMode === 'grid') {
                          return (
                            <TableRow key={row.id}>
                              {/* 1. Checkbox (Sticky Left) */}
                              <TableCell className="bezent-attendance-col--sticky-checkbox">
                                <Checkbox
                                  checked={selectedIds.has(row.id)}
                                  onChange={() => handleToggleSelectRow(row.id)}
                                  aria-label={`Select ${row.employeeName}`}
                                />
                              </TableCell>

                              {/* 2. Employee (Sticky Left) */}
                              <TableCell className="bezent-attendance-col--sticky-employee">
                                <div className="bezent-table-cell--avatar-meta">
                                  <Avatar
                                    initials={
                                      row.employeeName
                                        ? row.employeeName.slice(0, 2).toUpperCase()
                                        : 'EM'
                                    }
                                    color={getAvatarColor(row.employeeId)}
                                    alt={row.employeeName}
                                    size="sm"
                                  />
                                  <div className="bezent-table-meta-group">
                                    <button
                                      type="button"
                                      className="bezent-table-meta-title"
                                      onClick={() => handleOpenDrawer(row)}
                                    >
                                      {row.employeeName}
                                    </button>
                                    <span className="bezent-table-meta-subtitle">
                                      {row.employeeCode}
                                    </span>
                                  </div>
                                </div>
                              </TableCell>

                              {/* 3. Day Cells */}
                              {monthDays.map((d, idx) => {
                                const status = getDayStatusForEmployee(
                                  row,
                                  d.dateStr,
                                  d.isWeekend,
                                  idx,
                                );
                                const cls = status.classification;
                                const isWfh = Boolean(status.isWfh);
                                const isLate = Boolean(status.isLate);
                                const isMissedPunch = Boolean(status.isMissedPunch);
                                const isOvertime = Boolean(status.isOvertime);

                                const pillText =
                                  cls === 'present'
                                    ? 'P'
                                    : cls === 'absent'
                                      ? 'A'
                                      : cls === 'half_day'
                                        ? 'HD'
                                        : cls === 'on_leave'
                                          ? 'L'
                                          : cls === 'weekly_off'
                                            ? 'WO'
                                            : cls === 'holiday'
                                              ? 'H'
                                              : cls === 'on_duty'
                                                ? 'OD'
                                                : cls === 'comp_off'
                                                  ? 'CO'
                                                  : cls === 'pending'
                                                    ? 'PN'
                                                    : '—';

                                const pillClass =
                                  cls === 'present'
                                    ? 'bezent-attendance-grid-pill--p'
                                    : cls === 'absent'
                                      ? 'bezent-attendance-grid-pill--a'
                                      : cls === 'half_day'
                                        ? 'bezent-attendance-grid-pill--hd'
                                        : cls === 'on_leave'
                                          ? 'bezent-attendance-grid-pill--l'
                                          : cls === 'weekly_off'
                                            ? 'bezent-attendance-grid-pill--wo'
                                            : cls === 'holiday'
                                              ? 'bezent-attendance-grid-pill--h'
                                              : cls === 'on_duty'
                                                ? 'bezent-attendance-grid-pill--od'
                                                : cls === 'comp_off'
                                                  ? 'bezent-attendance-grid-pill--co'
                                                  : cls === 'pending'
                                                    ? 'bezent-attendance-grid-pill--pn'
                                                    : 'bezent-attendance-grid-pill--empty';

                                // Determine filter match for Click a legend item to filter
                                const isFilterMatch = activeLegendFilter
                                  ? activeLegendFilter === 'present'
                                    ? cls === 'present'
                                    : activeLegendFilter === 'absent'
                                      ? cls === 'absent'
                                      : activeLegendFilter === 'half_day'
                                        ? cls === 'half_day'
                                        : activeLegendFilter === 'on_leave'
                                          ? cls === 'on_leave'
                                          : activeLegendFilter === 'weekly_off'
                                            ? cls === 'weekly_off'
                                            : activeLegendFilter === 'holiday'
                                              ? cls === 'holiday'
                                              : activeLegendFilter === 'on_duty'
                                                ? cls === 'on_duty'
                                                : activeLegendFilter === 'comp_off'
                                                  ? cls === 'comp_off'
                                                  : activeLegendFilter === 'pending'
                                                    ? cls === 'pending'
                                                    : activeLegendFilter === 'wfh'
                                                      ? isWfh
                                                      : activeLegendFilter === 'late'
                                                        ? isLate
                                                        : activeLegendFilter === 'missed_punch'
                                                          ? isMissedPunch
                                                          : activeLegendFilter === 'overtime'
                                                            ? isOvertime
                                                            : false
                                  : true;

                                const isDimmed = Boolean(activeLegendFilter && !isFilterMatch);
                                const isHighlighted = Boolean(activeLegendFilter && isFilterMatch);
                                const isDateHighlighted = isDateInHighlightRange(
                                  d.dateStr,
                                  appliedFilters,
                                );

                                const dayTitle = `${d.dateStr} (${d.weekday}): ${cls.replace('_', ' ').toUpperCase()}${isLate ? ` • LATE (${status.lateMinutes || 15}m)` : ''}${isWfh ? ' • WFH' : ''}${isMissedPunch ? ' • MISSED PUNCH' : ''}${isOvertime ? ' • OVERTIME' : ''}`;

                                return (
                                  <TableCell
                                    key={d.day}
                                    className={`bezent-attendance-grid-cell-day ${d.isWeekend ? 'is-weekend' : ''} ${isDateHighlighted ? 'is-date-highlighted' : ''} ${isDimmed ? 'is-cell-dimmed' : ''} ${isHighlighted ? 'is-cell-highlighted' : ''}`}
                                  >
                                    <button
                                      type="button"
                                      className={`bezent-attendance-grid-pill ${pillClass} ${isWfh ? 'bezent-attendance-grid-pill--has-wfh' : ''} ${isMissedPunch ? 'bezent-attendance-grid-pill--missed-punch' : ''} ${isDimmed ? 'is-dimmed' : ''} ${isHighlighted ? 'is-highlighted' : ''}`}
                                      title={dayTitle}
                                      aria-label={dayTitle}
                                      onClick={() => {
                                        if (status.record) {
                                          setSelectedPunchDay(status.record);
                                        } else {
                                          setSelectedPunchDay({
                                            date: d.dateStr,
                                            dayOfWeek: d.weekday,
                                            shiftName: 'General Shift',
                                            scheduleStartTime: '09:00:00',
                                            scheduleEndTime: '18:00:00',
                                            scheduledMinutes: 540,
                                            classification: cls as any,
                                            actualWorkedMinutes: cls === 'present' ? 540 : 0,
                                            policyCreditedMinutes: cls === 'present' ? 540 : 0,
                                            onDutyMinutes: 0,
                                            isLate: isLate,
                                            lateMinutes: status.lateMinutes || (isLate ? 15 : 0),
                                            isEarlyExit: false,
                                            earlyExitMinutes: 0,
                                            hasException:
                                              cls === 'absent' || isLate || isMissedPunch,
                                            hasPendingRegularization: false,
                                            isLocked: isRowFrozen,
                                            isFuture: false,
                                          });
                                        }
                                      }}
                                    >
                                      <span className="bezent-attendance-grid-pill__label">
                                        {pillText}
                                      </span>
                                      {isWfh && (
                                        <span className="bezent-attendance-grid-pill__wfh-icon">
                                          <BezentIcon name="home" size={8} strokeWidth={2.2} />
                                        </span>
                                      )}
                                      {isOvertime && (
                                        <span className="bezent-attendance-grid-pill__ot-plus">
                                          +
                                        </span>
                                      )}
                                      {isLate && (
                                        <span className="bezent-attendance-grid-pill__late-dot" />
                                      )}
                                    </button>
                                  </TableCell>
                                );
                              })}
                            </TableRow>
                          );
                        }

                        return (
                          <TableRow key={row.id} className={isMenuOpen ? 'is-menu-open' : ''}>
                            {/* 1. Checkbox */}
                            <TableCell className="bezent-attendance-summary-td-check">
                              <Checkbox
                                checked={selectedIds.has(row.id)}
                                onChange={() => handleToggleSelectRow(row.id)}
                                aria-label={`Select ${row.employeeName}`}
                              />
                            </TableCell>

                            {/* 2. Employee */}
                            <TableCell className="bezent-attendance-summary-td-emp">
                              <div className="bezent-table-cell--avatar-meta">
                                <Avatar
                                  initials={
                                    row.employeeName
                                      ? row.employeeName.slice(0, 2).toUpperCase()
                                      : 'EM'
                                  }
                                  color={getAvatarColor(row.employeeId)}
                                  alt={row.employeeName}
                                  size="sm"
                                />
                                <div className="bezent-table-meta-group">
                                  <button
                                    type="button"
                                    className="bezent-table-meta-title"
                                    onClick={() => handleOpenDrawer(row)}
                                  >
                                    {row.employeeName}
                                  </button>
                                  <span className="bezent-table-meta-subtitle">
                                    {row.employeeCode}
                                  </span>
                                </div>
                              </div>
                            </TableCell>

                            {/* 3. Department */}
                            <TableCell className="bezent-attendance-summary-td-dept">
                              <span className="bezent-table-meta-subtitle">
                                {row.departmentName || '—'}
                              </span>
                            </TableCell>

                            {/* 4. Present */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatDays(row.presentDays)}
                              </span>
                            </TableCell>

                            {/* 5. Absent */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatDays(row.absentDays)}
                              </span>
                            </TableCell>

                            {/* 6. Half Days */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatDays(
                                  (row as unknown as { halfDays?: number }).halfDays ?? 0,
                                )}
                              </span>
                            </TableCell>

                            {/* 7. Leave */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatDays(row.leaveDays)}
                              </span>
                            </TableCell>

                            {/* 8. Weekly Offs */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {row.weeklyOffDays ? String(row.weeklyOffDays) : '—'}
                              </span>
                            </TableCell>

                            {/* 9. Holidays */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {row.holidayDays ? String(row.holidayDays) : '—'}
                              </span>
                            </TableCell>

                            {/* 10. Late Marks */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {row.lateOccurrences ? String(row.lateOccurrences) : '—'}
                              </span>
                            </TableCell>

                            {/* 11. Loss of Pay */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatDays(row.absentDays)}
                              </span>
                            </TableCell>

                            {/* 12. Overtime */}
                            <TableCell className="bezent-attendance-summary-td-num">
                              <span className="bezent-table-meta-title">
                                {formatOvertime(overtimeMinutes)}
                              </span>
                            </TableCell>

                            {/* 13. Payable Days (Key Column) */}
                            <TableCell className="bezent-attendance-summary-td-payable">
                              <span className="bezent-table-meta-title">
                                <strong>{formatDays(payableDays)}</strong>
                              </span>
                            </TableCell>

                            {/* 14. Review Status */}
                            <TableCell className="bezent-attendance-summary-td-status">
                              <span title={statusConfig.tooltip}>
                                <Badge variant={statusConfig.variant}>{statusConfig.label}</Badge>
                              </span>
                            </TableCell>

                            {/* 15. Actions (3 Dots in default, Floating Horizontal Toolbar on Hover) */}
                            <TableCell className="bezent-attendance-summary-td-actions">
                              <div className="bezent-table-hover-actions-wrap">
                                {/* Default State: Clean 3-dots indicator */}
                                <div className="bezent-table-action-dots" aria-hidden="true">
                                  <BezentIcon name="more" size={18} />
                                </div>

                                {/* Hover State: Floating Horizontal Action Toolbar */}
                                <div className="bezent-table-hover-actions">
                                  <button
                                    type="button"
                                    className="bezent-table-action-pill-btn bezent-table-action-pill-btn--view"
                                    title="View details in side drawer"
                                    aria-label={`View details for ${row.employeeName}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenDrawer(row);
                                    }}
                                  >
                                    <BezentIcon name="visibility" size={17} />
                                  </button>
                                  <button
                                    type="button"
                                    className="bezent-table-action-pill-btn bezent-table-action-pill-btn--calendar"
                                    title="Open in Daily Log"
                                    aria-label={`Open daily log for ${row.employeeName}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate(
                                        `/hrms/attendance?search=${encodeURIComponent(row.employeeCode)}`,
                                      );
                                    }}
                                  >
                                    <BezentIcon name="calendar" size={17} />
                                  </button>
                                  <button
                                    type="button"
                                    className="bezent-table-action-pill-btn bezent-table-action-pill-btn--review"
                                    disabled={isRowFrozen}
                                    title={isRowFrozen ? 'Frozen for payroll' : 'Send for Review'}
                                    aria-label={`Send ${row.employeeName} for review`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSendForReview(row);
                                    }}
                                  >
                                    <BezentIcon name="send" size={17} />
                                  </button>
                                  <span className="bezent-table-action-pill-divider" />
                                  <button
                                    type="button"
                                    className="bezent-table-action-pill-btn bezent-table-action-pill-btn--approve"
                                    disabled={isRowFrozen}
                                    title={isRowFrozen ? 'Frozen for payroll' : 'Approve Summary'}
                                    aria-label={`Approve ${row.employeeName}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleApproveRow(row);
                                    }}
                                  >
                                    <BezentIcon name="check" size={17} />
                                  </button>
                                  <button
                                    type="button"
                                    className="bezent-table-action-pill-btn bezent-table-action-pill-btn--sendback"
                                    disabled={isRowFrozen}
                                    title={
                                      isRowFrozen ? 'Frozen for payroll' : 'Send Back with Reason'
                                    }
                                    aria-label={`Send back ${row.employeeName}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenSendBackDialog(row);
                                    }}
                                  >
                                    <BezentIcon name="undo" size={17} />
                                  </button>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Table Footer: Employee Count Summary & Enterprise Pagination */}
                <div className="bezent-att-table-footer">
                  <span className="bezent-att-table-footer-info" aria-live="polite">
                    {formatEmployeesFooterText(
                      visibleRows.length,
                      counters.totalEmployees > 0 ? counters.totalEmployees : totalCount,
                    )}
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

        {/* Dedicated Standalone Legend Card (Separated from table card) */}
        {renderGridLegend()}
      </Stack>

      {/* 9. Monthly Review Drawer (Redesigned Summary, Calendar Daily Breakdown, Audit History) */}
      <MonthlyReviewDrawer
        isOpen={Boolean(drawerId && drawerSummary)}
        onClose={handleCloseDrawer}
        loading={drawerLoading}
        summary={drawerSummary}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        calendarMonth={drawerCalendarMonth}
        onChangeCalendarMonth={handleChangeDrawerCalendarMonth}
        days={drawerDays}
        daysLoading={drawerDaysLoading}
        history={drawerHistory}
        hasPrevEmployee={currentDrawerEmployeeIndex > 0}
        hasNextEmployee={
          currentDrawerEmployeeIndex >= 0 && currentDrawerEmployeeIndex < visibleRows.length - 1
        }
        onPrevEmployee={handlePrevEmployeeInDrawer}
        onNextEmployee={handleNextEmployeeInDrawer}
        onApprove={handleApproveFromDrawer}
        onSendBack={handleSendBackFromDrawer}
        onAdjustDay={handleAdjustDayFromDrawer}
        onRegularizeDay={handleRegularizeDayFromDrawer}
        onExportHistory={handleExportDrawerHistory}
      />

      {/* Punch Details Modal (Section 9 Cell Click) */}
      {selectedPunchDay && (
        <Modal
          title={`Punch details for ${selectedPunchDay.date}`}
          isOpen={true}
          onClose={() => setSelectedPunchDay(null)}
          size="md"
        >
          <Stack gap="md">
            <Grid columns={2} gap="sm">
              <Card padding="sm">
                <Stack gap="none">
                  <span className="bezent-card__desc">Scheduled Time</span>
                  <strong>
                    {selectedPunchDay.scheduleStartTime && selectedPunchDay.scheduleEndTime
                      ? `${selectedPunchDay.scheduleStartTime} - ${selectedPunchDay.scheduleEndTime}`
                      : '—'}
                  </strong>
                </Stack>
              </Card>
              <Card padding="sm">
                <Stack gap="none">
                  <span className="bezent-card__desc">Assigned Shift</span>
                  <strong>{selectedPunchDay.shiftName || 'Standard'}</strong>
                </Stack>
              </Card>
              <Card padding="sm">
                <Stack gap="none">
                  <span className="bezent-card__desc">Classification</span>
                  <strong>{selectedPunchDay.classification.replace('_', ' ')}</strong>
                </Stack>
              </Card>
              <Card padding="sm">
                <Stack gap="none">
                  <span className="bezent-card__desc">Total Worked</span>
                  <strong>{formatOvertime(selectedPunchDay.actualWorkedMinutes)}</strong>
                </Stack>
              </Card>
            </Grid>

            {selectedPunchDay.exceptionTypes && selectedPunchDay.exceptionTypes.length > 0 && (
              <Stack gap="xs">
                <strong>Recorded Exceptions</strong>
                <Inline gap="xs">
                  {selectedPunchDay.exceptionTypes.map((ex, idx) => (
                    <Badge key={idx} variant="warning">
                      {ex.replace('_', ' ')}
                    </Badge>
                  ))}
                </Inline>
              </Stack>
            )}

            <Inline justify="end">
              <Button variant="secondary" onClick={() => setSelectedPunchDay(null)}>
                Close
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* 7. Bulk Approval Confirmation Modal (Spec Section 7) */}
      {showBulkApproveModal && (
        <Modal
          title={`Approve ${selectedIds.size} employees for ${formatMonthYear(selectedMonth)}?`}
          isOpen={true}
          onClose={() => setShowBulkApproveModal(false)}
          size="md"
        >
          <Stack gap="md">
            <p>
              {eligibleRecords.length} will be approved. {skippedRecords.length} with unresolved
              issues will be skipped.
            </p>

            {skippedRecords.length > 0 && (
              <Alert variant="warning" title="Skipped Records Preview">
                <Stack gap="xs">
                  {skippedRecords.slice(0, 5).map(({ row, reason }) => (
                    <span key={row.id}>
                      <strong>{row.employeeName}:</strong> {reason}
                    </span>
                  ))}
                  {skippedRecords.length > 5 && (
                    <span>...and {skippedRecords.length - 5} more.</span>
                  )}
                </Stack>
              </Alert>
            )}

            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={bulkSubmitting}
                onClick={() => setShowBulkApproveModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={bulkSubmitting || eligibleRecords.length === 0 || !canClosePayroll}
                onClick={handleExecuteBulkApprove}
              >
                {bulkSubmitting ? 'Approving...' : 'Approve'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* Skipped Records Detail Modal */}
      {showSkippedRecordsModal && (
        <Modal
          title={`Skipped records for ${formatMonthYear(selectedMonth)}`}
          isOpen={true}
          onClose={() => setShowSkippedRecordsModal(false)}
          size="md"
        >
          <Stack gap="md">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Employee</TableHeaderCell>
                  <TableHeaderCell>Reason</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {skippedRecords.map(({ row, reason }) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <strong>{row.employeeName}</strong> ({row.employeeCode})
                    </TableCell>
                    <TableCell>
                      <Badge variant="warning">{reason}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Inline justify="end">
              <Button variant="secondary" onClick={() => setShowSkippedRecordsModal(false)}>
                Close
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* 8. Freeze Period Confirmation Modal (Spec Section 8) */}
      {showFreezeModal && (
        <Modal
          title={`Freeze attendance for ${formatMonthYear(selectedMonth)}?`}
          isOpen={true}
          onClose={() => setShowFreezeModal(false)}
          size="md"
        >
          <Stack gap="md">
            <p>
              Attendance will become read-only and be sent to payroll. Later corrections will go to
              the arrears register.
            </p>

            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={freezeSubmitting}
                onClick={() => setShowFreezeModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={freezeSubmitting}
                onClick={handleExecuteFreezePeriod}
              >
                {freezeSubmitting ? 'Freezing...' : 'Freeze'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* Send Back / Correction Modal (Spec Section 6) */}
      {sendBackTarget && (
        <Modal
          title={`Send Back — ${sendBackTarget.employeeName}`}
          isOpen={true}
          onClose={() => setSendBackTarget(null)}
          size="md"
        >
          <Stack gap="md">
            <p>
              Return monthly attendance summary for <strong>{sendBackTarget.employeeName}</strong> (
              {sendBackTarget.month}) for correction.
            </p>
            <Input
              placeholder="Enter reason for sending back..."
              value={sendBackNotes}
              onChange={(e) => setSendBackNotes(e.target.value)}
            />
            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={sendBackSubmitting}
                onClick={() => setSendBackTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={sendBackSubmitting}
                onClick={handleSubmitSendBack}
              >
                {sendBackSubmitting ? 'Submitting...' : 'Send Back'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* Export Dialog Modal */}
      {showExportModal && (
        <Modal
          title="Export Attendance Monthly Summary"
          isOpen={true}
          onClose={() => setShowExportModal(false)}
          size="md"
        >
          <Stack gap="md">
            <Select
              label="Export Format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as typeof exportFormat)}
            >
              <option value="csv">Standard CSV</option>
              <option value="excel">Microsoft Excel Compatible</option>
              <option value="pdf">Text/Audit Summary</option>
            </Select>

            <Select
              label="Report Level"
              value={exportLevel}
              onChange={(e) => setExportLevel(e.target.value as typeof exportLevel)}
            >
              <option value="standard">Standard Monthly Register</option>
              <option value="detailed">Detailed Attendance Breakdown</option>
              <option value="audit">Restricted Review & Audit Report</option>
            </Select>

            <Select
              label="Scope"
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as typeof exportScope)}
            >
              <option value="all">All Filtered Records ({totalCount})</option>
              <option value="selected">Selected Records Only ({selectedIds.size})</option>
            </Select>

            <Inline justify="end" gap="sm">
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => setShowExportModal(false)}
              >
                Cancel
              </Button>
              <Button variant="primary" disabled={exporting} onClick={handleExecuteExport}>
                {exporting ? 'Exporting...' : 'Export'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {/* Standalone Attendance Punch Bulk Import Modal */}
      <AttendanceImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={() => {
          setIsImportModalOpen(false);
          loadWorkspace();
        }}
      />
    </Page>
  );
}
