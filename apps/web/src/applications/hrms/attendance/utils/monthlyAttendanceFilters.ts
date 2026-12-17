import type {
  AttendanceReviewState,
  MonthlySummaryDailyRecord,
  MonthlySummaryFilter,
  MonthlySummaryRow,
} from '../types/attendance.types';

export type MonthlyQuickChipKey =
  'has_pending_days' | 'absent_gte_3' | 'missed_punch' | 'needs_review';

export interface FilterOptionItem {
  value: string;
  label: string;
  hint?: string;
}

export interface MonthlyAttendanceFilterState {
  departmentIds: string[];
  reviewStatuses: string[];
  shiftIds: string[];
  locationIds: string[];
  employmentTypes: string[];
  minAbsentDays: number | null;
  minPendingDays: number | null;
  minLateDays: number | null;
  maxAttendancePct: number | null;
  hasMissedPunch: boolean;
  highlightDateFrom: string;
  highlightDateTo: string;
}

export const EMPTY_MONTHLY_ATTENDANCE_FILTERS: MonthlyAttendanceFilterState = {
  departmentIds: [],
  reviewStatuses: [],
  shiftIds: [],
  locationIds: [],
  employmentTypes: [],
  minAbsentDays: null,
  minPendingDays: null,
  minLateDays: null,
  maxAttendancePct: null,
  hasMissedPunch: false,
  highlightDateFrom: '',
  highlightDateTo: '',
};

export const NEEDS_REVIEW_STATUS_VALUES = [
  'pending',
  'in_review',
  'needs_correction',
  'reopened',
] as const;

export const MONTHLY_REVIEW_STATUS_OPTIONS: FilterOptionItem[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_review', label: 'In Review' },
  { value: 'needs_correction', label: 'Needs Correction' },
  { value: 'reopened', label: 'Reopened' },
  { value: 'approved', label: 'Approved' },
  { value: 'frozen', label: 'Frozen' },
];

export const MONTHLY_EMPLOYEE_TYPE_OPTIONS: FilterOptionItem[] = [
  { value: 'full_time', label: 'Full Time' },
  { value: 'part_time', label: 'Part Time' },
  { value: 'contract', label: 'Contract' },
  { value: 'intern', label: 'Intern' },
];

export const MONTHLY_QUICK_CHIPS: Array<{ key: MonthlyQuickChipKey; label: string }> = [
  { key: 'has_pending_days', label: 'Has pending days' },
  { key: 'absent_gte_3', label: 'Absent >= 3' },
  { key: 'missed_punch', label: 'Missed punch' },
  { key: 'needs_review', label: 'Needs review' },
];

const EMP_TYPE_ALIAS_MAP: Record<string, string> = {
  full_time: 'full_time',
  ft: 'full_time',
  'full-time': 'full_time',
  'full time': 'full_time',
  part_time: 'part_time',
  pt: 'part_time',
  'part-time': 'part_time',
  'part time': 'part_time',
  contract: 'contract',
  cnt: 'contract',
  contractor: 'contract',
  intern: 'intern',
  int: 'intern',
  internship: 'intern',
};

export function normalizeEmploymentTypeValue(raw?: string | null): string {
  if (!raw) return 'full_time';
  const cleaned = raw.trim().toLowerCase();
  return EMP_TYPE_ALIAS_MAP[cleaned] ?? cleaned;
}

export function formatEmploymentTypeLabel(raw?: string | null): string {
  const norm = normalizeEmploymentTypeValue(raw);
  const found = MONTHLY_EMPLOYEE_TYPE_OPTIONS.find((opt) => opt.value === norm);
  if (found) return found.label;
  return norm.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatReviewStatusLabel(status: string): string {
  const found = MONTHLY_REVIEW_STATUS_OPTIONS.find((opt) => opt.value === status);
  if (found) return found.label;
  return status.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function splitCsvParam(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function parseOptionalIntParam(raw: string | null): number | null {
  if (!raw || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

export function parseMonthlyFiltersFromSearchParams(
  searchParams: URLSearchParams,
): MonthlyAttendanceFilterState {
  const maxPctRaw = parseOptionalIntParam(searchParams.get('maxPct'));
  return {
    departmentIds: splitCsvParam(searchParams.get('dept')),
    reviewStatuses: splitCsvParam(searchParams.get('status')),
    shiftIds: splitCsvParam(searchParams.get('shift')),
    locationIds: splitCsvParam(searchParams.get('loc')),
    employmentTypes: splitCsvParam(searchParams.get('empType')),
    minAbsentDays: parseOptionalIntParam(searchParams.get('minAbsent')),
    minPendingDays: parseOptionalIntParam(searchParams.get('minPending')),
    minLateDays: parseOptionalIntParam(searchParams.get('minLate')),
    maxAttendancePct: maxPctRaw !== null && maxPctRaw < 100 ? maxPctRaw : null,
    hasMissedPunch: searchParams.get('missedPunch') === 'true',
    highlightDateFrom: searchParams.get('hlFrom') || '',
    highlightDateTo: searchParams.get('hlTo') || '',
  };
}

export function writeMonthlyFiltersToSearchParams(
  nextParams: URLSearchParams,
  filters: MonthlyAttendanceFilterState,
): void {
  const syncCsv = (key: string, values: string[]) => {
    if (values.length > 0) nextParams.set(key, values.join(','));
    else nextParams.delete(key);
  };
  const syncNum = (key: string, value: number | null) => {
    if (value !== null) nextParams.set(key, String(value));
    else nextParams.delete(key);
  };

  syncCsv('dept', filters.departmentIds);
  syncCsv('status', filters.reviewStatuses);
  syncCsv('shift', filters.shiftIds);
  syncCsv('loc', filters.locationIds);
  syncCsv('empType', filters.employmentTypes);
  syncNum('minAbsent', filters.minAbsentDays);
  syncNum('minPending', filters.minPendingDays);
  syncNum('minLate', filters.minLateDays);
  if (filters.maxAttendancePct !== null && filters.maxAttendancePct < 100) {
    nextParams.set('maxPct', String(filters.maxAttendancePct));
  } else {
    nextParams.delete('maxPct');
  }
  if (filters.hasMissedPunch) nextParams.set('missedPunch', 'true');
  else nextParams.delete('missedPunch');

  if (filters.highlightDateFrom) nextParams.set('hlFrom', filters.highlightDateFrom);
  else nextParams.delete('hlFrom');

  if (filters.highlightDateTo) nextParams.set('hlTo', filters.highlightDateTo);
  else nextParams.delete('hlTo');
}

export function countActiveMonthlyFilters(filters: MonthlyAttendanceFilterState): number {
  let count = 0;
  count += filters.departmentIds.length;
  count += filters.reviewStatuses.length;
  count += filters.shiftIds.length;
  count += filters.locationIds.length;
  count += filters.employmentTypes.length;
  if (filters.minAbsentDays !== null) count += 1;
  if (filters.minPendingDays !== null) count += 1;
  if (filters.minLateDays !== null) count += 1;
  if (filters.maxAttendancePct !== null && filters.maxAttendancePct < 100) count += 1;
  if (filters.hasMissedPunch) count += 1;
  if (filters.highlightDateFrom || filters.highlightDateTo) count += 1;
  return count;
}

export function isQuickChipActive(
  filters: MonthlyAttendanceFilterState,
  chip: MonthlyQuickChipKey,
): boolean {
  switch (chip) {
    case 'has_pending_days':
      return filters.minPendingDays !== null && filters.minPendingDays >= 1;
    case 'absent_gte_3':
      return filters.minAbsentDays !== null && filters.minAbsentDays >= 3;
    case 'missed_punch':
      return filters.hasMissedPunch;
    case 'needs_review':
      return NEEDS_REVIEW_STATUS_VALUES.every((status) => filters.reviewStatuses.includes(status));
  }
}

export function toggleQuickChipFilter(
  filters: MonthlyAttendanceFilterState,
  chip: MonthlyQuickChipKey,
): MonthlyAttendanceFilterState {
  const active = isQuickChipActive(filters, chip);
  switch (chip) {
    case 'has_pending_days':
      return { ...filters, minPendingDays: active ? null : 1 };
    case 'absent_gte_3':
      return { ...filters, minAbsentDays: active ? null : 3 };
    case 'missed_punch':
      return { ...filters, hasMissedPunch: !active };
    case 'needs_review': {
      if (active) {
        const remaining = filters.reviewStatuses.filter(
          (s) => !(NEEDS_REVIEW_STATUS_VALUES as readonly string[]).includes(s),
        );
        return { ...filters, reviewStatuses: remaining };
      }
      const nextStatuses = new Set(filters.reviewStatuses);
      for (const s of NEEDS_REVIEW_STATUS_VALUES) {
        nextStatuses.add(s);
      }
      return { ...filters, reviewStatuses: Array.from(nextStatuses) };
    }
  }
}

export function getNormalizedHighlightRange(
  filters: MonthlyAttendanceFilterState,
): { start: string; end: string } | null {
  const from = filters.highlightDateFrom.trim();
  const to = filters.highlightDateTo.trim();
  if (!from && !to) return null;
  if (from && to) {
    return from <= to ? { start: from, end: to } : { start: to, end: from };
  }
  const single = from || to;
  return { start: single, end: single };
}

export function isDateInHighlightRange(
  dateStr: string,
  filters: MonthlyAttendanceFilterState,
): boolean {
  const range = getNormalizedHighlightRange(filters);
  if (!range) return false;
  return dateStr >= range.start && dateStr <= range.end;
}

export function getRowPendingDays(
  row: MonthlySummaryRow,
  dailyRecords?: MonthlySummaryDailyRecord[],
): number {
  if (typeof row.pendingDays === 'number' && Number.isFinite(row.pendingDays)) {
    return Math.max(0, row.pendingDays);
  }
  if (dailyRecords && dailyRecords.length > 0) {
    return dailyRecords.filter((d) => d.classification === 'pending').length;
  }
  const resolved =
    Number(row.presentDays || 0) + Number(row.absentDays || 0) + Number(row.leaveDays || 0);
  return Math.max(0, Math.round((Number(row.scheduledDays || 0) - resolved) * 10) / 10);
}

export function getRowAttendancePercentage(row: MonthlySummaryRow): number {
  if (typeof row.attendancePercentage === 'number' && Number.isFinite(row.attendancePercentage)) {
    return row.attendancePercentage;
  }
  const present = Number(row.presentDays || 0);
  const resolved = present + Number(row.absentDays || 0) + Number(row.leaveDays || 0);
  return resolved > 0 ? Math.min(100, Math.round((present / resolved) * 100)) : 100;
}

export function getRowHasMissedPunch(
  row: MonthlySummaryRow,
  dailyRecords?: MonthlySummaryDailyRecord[],
): boolean {
  if (typeof row.hasMissedPunch === 'boolean') return row.hasMissedPunch;
  if (typeof row.missedPunchCount === 'number') return row.missedPunchCount > 0;
  if (dailyRecords && dailyRecords.length > 0) {
    return dailyRecords.some(
      (d) =>
        d.classification === 'missing_punch' ||
        (d.exceptionTypes ?? []).some((t) => t === 'missing_in' || t === 'missing_out'),
    );
  }
  return Number(row.unresolvedExceptions || 0) > 0;
}

function rowMatchesReviewStatusToken(row: MonthlySummaryRow, token: string): boolean {
  switch (token) {
    case 'frozen':
      return Boolean(row.isLocked);
    case 'pending':
      return row.reviewState === 'not_reviewed';
    case 'in_review':
      return row.reviewState === 'in_review';
    case 'approved':
      return row.reviewState === 'reviewed';
    case 'needs_correction':
      return row.reviewState === 'needs_correction';
    case 'reopened':
      return row.reviewState === 'reopened';
    default:
      return row.reviewState === token;
  }
}

/**
 * Client-side evaluation helper used alongside server filtering so mocked/cached
 * workspaces and post-enriched fields stay 100% consistent.
 */
export function matchesMonthlyFilterState(
  row: MonthlySummaryRow,
  filters: MonthlyAttendanceFilterState,
  dailyRecords?: MonthlySummaryDailyRecord[],
): boolean {
  if (filters.departmentIds.length > 0) {
    if (!row.departmentId || !filters.departmentIds.includes(row.departmentId)) {
      return false;
    }
  }
  if (filters.reviewStatuses.length > 0) {
    const matched = filters.reviewStatuses.some((token) => rowMatchesReviewStatusToken(row, token));
    if (!matched) return false;
  }
  if (filters.shiftIds.length > 0) {
    const rowShiftId = (row.shiftId ?? '').toLowerCase();
    const rowShiftName = (row.shiftName ?? '').toLowerCase();
    const rowShiftRef = (row.shiftScheduleRef ?? '').toLowerCase();
    const matchedShift = filters.shiftIds.some((sf) => {
      const target = sf.toLowerCase();
      return (
        (rowShiftId && rowShiftId === target) ||
        (rowShiftName && (rowShiftName === target || rowShiftName.includes(target))) ||
        (rowShiftRef && rowShiftRef.includes(target))
      );
    });
    if (!matchedShift) return false;
  }
  if (filters.locationIds.length > 0) {
    const matchedLoc = filters.locationIds.some(
      (loc) =>
        (row.locationId && row.locationId === loc) ||
        (row.locationName && row.locationName.toLowerCase() === loc.toLowerCase()),
    );
    if (!matchedLoc) return false;
  }
  if (filters.employmentTypes.length > 0) {
    const rowEmpType = normalizeEmploymentTypeValue(row.employmentType);
    const matchedEmpType = filters.employmentTypes.some(
      (et) => normalizeEmploymentTypeValue(et) === rowEmpType,
    );
    if (!matchedEmpType) return false;
  }
  if (filters.minAbsentDays !== null && Number(row.absentDays || 0) < filters.minAbsentDays) {
    return false;
  }
  if (
    filters.minPendingDays !== null &&
    getRowPendingDays(row, dailyRecords) < filters.minPendingDays
  ) {
    return false;
  }
  if (filters.minLateDays !== null && Number(row.lateOccurrences || 0) < filters.minLateDays) {
    return false;
  }
  if (
    filters.maxAttendancePct !== null &&
    filters.maxAttendancePct < 100 &&
    getRowAttendancePercentage(row) >= filters.maxAttendancePct
  ) {
    return false;
  }
  if (filters.hasMissedPunch && !getRowHasMissedPunch(row, dailyRecords)) {
    return false;
  }
  // Highlight Dates intentionally highlights columns only — never filters rows.
  return true;
}

export function toMonthlyApiFilterPayload(
  filters: MonthlyAttendanceFilterState,
): Omit<MonthlySummaryFilter, 'month' | 'page' | 'pageSize' | 'counterFilter' | 'search'> {
  return {
    departmentId: filters.departmentIds.length > 0 ? filters.departmentIds.join(',') : undefined,
    reviewState:
      filters.reviewStatuses.length > 0
        ? (filters.reviewStatuses.join(',') as AttendanceReviewState | string)
        : undefined,
    shiftId: filters.shiftIds.length > 0 ? filters.shiftIds.join(',') : undefined,
    locationId: filters.locationIds.length > 0 ? filters.locationIds.join(',') : undefined,
    employmentType:
      filters.employmentTypes.length > 0 ? filters.employmentTypes.join(',') : undefined,
    minAbsentDays: filters.minAbsentDays ?? undefined,
    minPendingDays: filters.minPendingDays ?? undefined,
    minLateDays: filters.minLateDays ?? undefined,
    maxAttendancePct:
      filters.maxAttendancePct !== null && filters.maxAttendancePct < 100
        ? filters.maxAttendancePct
        : undefined,
    hasMissedPunch: filters.hasMissedPunch || undefined,
  };
}

export interface ActiveFilterChipItem {
  id: string;
  label: string;
  onRemove: (prev: MonthlyAttendanceFilterState) => MonthlyAttendanceFilterState;
}

export function buildActiveMonthlyFilterChips(
  filters: MonthlyAttendanceFilterState,
  lookups: {
    departmentNameById: Map<string, string>;
    shiftNameById: Map<string, string>;
    locationNameById: Map<string, string>;
  },
): ActiveFilterChipItem[] {
  const chips: ActiveFilterChipItem[] = [];

  for (const id of filters.departmentIds) {
    chips.push({
      id: `dept:${id}`,
      label: `Department: ${lookups.departmentNameById.get(id) ?? id}`,
      onRemove: (prev) => ({
        ...prev,
        departmentIds: prev.departmentIds.filter((item) => item !== id),
      }),
    });
  }

  for (const status of filters.reviewStatuses) {
    chips.push({
      id: `status:${status}`,
      label: `Status: ${formatReviewStatusLabel(status)}`,
      onRemove: (prev) => ({
        ...prev,
        reviewStatuses: prev.reviewStatuses.filter((item) => item !== status),
      }),
    });
  }

  for (const id of filters.shiftIds) {
    chips.push({
      id: `shift:${id}`,
      label: `Shift: ${lookups.shiftNameById.get(id) ?? id}`,
      onRemove: (prev) => ({
        ...prev,
        shiftIds: prev.shiftIds.filter((item) => item !== id),
      }),
    });
  }

  for (const id of filters.locationIds) {
    chips.push({
      id: `loc:${id}`,
      label: `Location: ${lookups.locationNameById.get(id) ?? id}`,
      onRemove: (prev) => ({
        ...prev,
        locationIds: prev.locationIds.filter((item) => item !== id),
      }),
    });
  }

  for (const empType of filters.employmentTypes) {
    chips.push({
      id: `empType:${empType}`,
      label: `Type: ${formatEmploymentTypeLabel(empType)}`,
      onRemove: (prev) => ({
        ...prev,
        employmentTypes: prev.employmentTypes.filter((item) => item !== empType),
      }),
    });
  }

  if (filters.minAbsentDays !== null) {
    chips.push({
      id: 'minAbsent',
      label: `Absent >= ${filters.minAbsentDays}d`,
      onRemove: (prev) => ({ ...prev, minAbsentDays: null }),
    });
  }

  if (filters.minPendingDays !== null) {
    chips.push({
      id: 'minPending',
      label: `Pending >= ${filters.minPendingDays}d`,
      onRemove: (prev) => ({ ...prev, minPendingDays: null }),
    });
  }

  if (filters.minLateDays !== null) {
    chips.push({
      id: 'minLate',
      label: `Late >= ${filters.minLateDays}d`,
      onRemove: (prev) => ({ ...prev, minLateDays: null }),
    });
  }

  if (filters.maxAttendancePct !== null && filters.maxAttendancePct < 100) {
    chips.push({
      id: 'maxPct',
      label: `Attendance < ${filters.maxAttendancePct}%`,
      onRemove: (prev) => ({ ...prev, maxAttendancePct: null }),
    });
  }

  if (filters.hasMissedPunch) {
    chips.push({
      id: 'missedPunch',
      label: 'Has Missed Punch',
      onRemove: (prev) => ({ ...prev, hasMissedPunch: false }),
    });
  }

  const hlRange = getNormalizedHighlightRange(filters);
  if (hlRange) {
    chips.push({
      id: 'highlightDates',
      label:
        hlRange.start === hlRange.end
          ? `Highlight: ${hlRange.start}`
          : `Highlight: ${hlRange.start} to ${hlRange.end}`,
      onRemove: (prev) => ({ ...prev, highlightDateFrom: '', highlightDateTo: '' }),
    });
  }

  return chips;
}

export interface FreezePeriodGuardResult {
  pendingEmployeesCount: number;
  totalPendingDaysCount: number;
  hasPendingDays: boolean;
  isFreezeDisabled: boolean;
  tooltip: string;
}

export function evaluateFreezePeriodGuard(params: {
  visibleRows: MonthlySummaryRow[];
  rowDaysMap?: Record<string, MonthlySummaryDailyRecord[]>;
  totalCount?: number;
  isPeriodFrozen: boolean;
  isFreezeReady: boolean;
  formattedMonth: string;
}): FreezePeriodGuardResult {
  let pendingEmployeesCount = 0;
  let totalPendingDaysCount = 0;

  for (const row of params.visibleRows) {
    const pending = getRowPendingDays(row, params.rowDaysMap?.[row.id]);
    if (pending > 0) {
      pendingEmployeesCount += 1;
      totalPendingDaysCount += pending;
    }
  }

  const hasPendingDays = pendingEmployeesCount > 0;
  const isFreezeDisabled = !params.isFreezeReady || params.isPeriodFrozen || hasPendingDays;

  let tooltip = 'Freeze Period';
  if (params.isPeriodFrozen) {
    tooltip = `${params.formattedMonth} is frozen for payroll.`;
  } else if (hasPendingDays) {
    const empWord = pendingEmployeesCount === 1 ? 'employee' : 'employees';
    const dayWord = totalPendingDaysCount === 1 ? 'pending day' : 'pending days';
    const scopeNote =
      params.totalCount &&
      params.totalCount > params.visibleRows.length &&
      pendingEmployeesCount === params.visibleRows.length
        ? `${pendingEmployeesCount}+ of ${params.totalCount}`
        : `${pendingEmployeesCount}`;
    tooltip = `Cannot freeze period: ${scopeNote} ${empWord} in scope (${totalPendingDaysCount} ${dayWord}) still pending.`;
  } else if (!params.isFreezeReady) {
    tooltip = 'All employees must be approved before freezing.';
  }

  return {
    pendingEmployeesCount,
    totalPendingDaysCount,
    hasPendingDays,
    isFreezeDisabled,
    tooltip,
  };
}

export function formatEmployeesFooterText(visibleCount: number, totalScopeCount: number): string {
  const safeTotal = Math.max(visibleCount, totalScopeCount);
  return `Showing ${visibleCount} of ${safeTotal} employees`;
}

/**
 * Generates an array of ISO day metadata for a YYYY-MM string.
 */
export function buildApiFilterSignature(filters: MonthlyAttendanceFilterState): string {
  return JSON.stringify({
    departmentIds: filters.departmentIds,
    reviewStatuses: filters.reviewStatuses,
    shiftIds: filters.shiftIds,
    locationIds: filters.locationIds,
    employmentTypes: filters.employmentTypes,
    minAbsentDays: filters.minAbsentDays,
    minPendingDays: filters.minPendingDays,
    minLateDays: filters.minLateDays,
    maxAttendancePct: filters.maxAttendancePct,
    hasMissedPunch: filters.hasMissedPunch,
  });
}
