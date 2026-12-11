import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../../../platform/auth/AuthProvider';
import { MonthlyAttendanceFilterDrawer } from '../components/MonthlyAttendanceFilterDrawer';
import { MonthlyAttendanceSummaryPage } from '../pages/MonthlyAttendanceSummaryPage';

const mockAuthContext: AuthContextValue = {
  status: 'authenticated',
  error: null,
  errorKind: null,
  access: null,
  activeCompany: null,
  can: () => true,
  canAny: () => true,
  canAll: () => true,
  hasApplicationAccess: () => true,
  isSuperAdmin: false,
  isCompanyAdmin: true,
  completeSignIn: () => {},
  selectCompany: () => true,
  refreshAccess: async () => {},
  signOut: async () => {},
};
import {
  EMPTY_MONTHLY_ATTENDANCE_FILTERS,
  NEEDS_REVIEW_STATUS_VALUES,
  buildActiveMonthlyFilterChips,
  countActiveMonthlyFilters,
  evaluateFreezePeriodGuard,
  formatEmployeesFooterText,
  getRowAttendancePercentage,
  getRowHasMissedPunch,
  getRowPendingDays,
  isDateInHighlightRange,
  isQuickChipActive,
  matchesMonthlyFilterState,
  parseMonthlyFiltersFromSearchParams,
  toggleQuickChipFilter,
  writeMonthlyFiltersToSearchParams,
  type MonthlyAttendanceFilterState,
} from '../utils/monthlyAttendanceFilters';
import type { MonthlySummaryRow } from '../types/attendance.types';
import * as attendanceApi from '../api/attendanceApi';

function createMockSummaryRow(overrides: Partial<MonthlySummaryRow> = {}): MonthlySummaryRow {
  return {
    id: 'ms_1',
    tenantId: 'tenant_1',
    companyId: 'comp_1',
    employeeId: 'emp_1',
    employeeName: 'Grace Hopper',
    employeeCode: 'EMP-1155',
    departmentName: 'Analytics Engineering',
    departmentId: 'dept_analytics',
    locationId: 'loc_blr',
    locationName: 'Bengaluru HQ',
    shiftId: 'shift_gen',
    shiftName: 'General',
    employmentType: 'full_time',
    month: '2026-11',
    timezone: 'Asia/Kolkata',
    scheduledDays: 21,
    scheduledMinutes: 10080,
    presentDays: 12,
    absentDays: 4,
    leaveDays: 1,
    onDutyDays: 0,
    weeklyOffDays: 4,
    holidayDays: 0,
    actualWorkedMinutes: 5760,
    policyCreditedMinutes: 5760,
    actualWorkedHours: 96,
    policyCreditedHours: 96,
    lateOccurrences: 2,
    lateMinutes: 30,
    earlyExitOccurrences: 0,
    earlyExitMinutes: 0,
    unresolvedExceptions: 1,
    pendingCorrections: 0,
    processingIssues: 0,
    pendingDays: 4,
    attendancePercentage: 71,
    missedPunchCount: 1,
    hasMissedPunch: true,
    calculationState: 'calculated',
    reviewState: 'not_reviewed',
    payrollReadiness: 'needs_review',
    isLocked: false,
    version: 1,
    sourceFingerprint: 'fp_1',
    lastCalculatedAt: '2026-11-10T10:00:00Z',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
    ...overrides,
  };
}

describe('Monthly Attendance Filters — Shared State, Matching, Highlighting & UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(attendanceApi, 'fetchMonthlySummaryWorkspace').mockResolvedValue({
      items: [],
      counters: {
        totalEmployees: 0,
        readyForPayroll: 0,
        needsReview: 0,
        processingIssues: 0,
        locked: 0,
        pendingCorrections: 0,
      },
      totalCount: 0,
      page: 1,
      pageSize: 25,
      totalPages: 1,
    });
  });

  it('keeps Quick Chips and Drawer Filter State synchronized bidirectionally', () => {
    let state = { ...EMPTY_MONTHLY_ATTENDANCE_FILTERS };

    state = toggleQuickChipFilter(state, 'has_pending_days');
    expect(state.minPendingDays).toBe(1);
    expect(isQuickChipActive(state, 'has_pending_days')).toBe(true);

    state = toggleQuickChipFilter(state, 'absent_gte_3');
    expect(state.minAbsentDays).toBe(3);
    expect(isQuickChipActive(state, 'absent_gte_3')).toBe(true);

    state = toggleQuickChipFilter(state, 'missed_punch');
    expect(state.hasMissedPunch).toBe(true);
    expect(isQuickChipActive(state, 'missed_punch')).toBe(true);

    state = toggleQuickChipFilter(state, 'needs_review');
    expect(state.reviewStatuses).toEqual([...NEEDS_REVIEW_STATUS_VALUES]);
    expect(isQuickChipActive(state, 'needs_review')).toBe(true);

    // Toggling from drawer/filter-state side updates quick chip state identically
    const manualAbsent2 = { ...state, minAbsentDays: 2 };
    expect(isQuickChipActive(manualAbsent2, 'absent_gte_3')).toBe(false);

    const untoggledReview = toggleQuickChipFilter(state, 'needs_review');
    expect(untoggledReview.reviewStatuses).toEqual([]);
    expect(isQuickChipActive(untoggledReview, 'needs_review')).toBe(false);
  });

  it('filters multi-selects, day counts, attendance %, and missed punch accurately while NEVER filtering rows on Highlight Dates', () => {
    const alice = createMockSummaryRow({
      id: 'ms_alice',
      employeeName: 'Alice',
      departmentId: 'dept_eng',
      shiftId: 'shift_morning',
      shiftName: 'Morning Shift',
      locationId: 'loc_nyc',
      employmentType: 'contract',
      absentDays: 4,
      pendingDays: 2,
      lateOccurrences: 3,
      attendancePercentage: 72,
      hasMissedPunch: true,
      reviewState: 'in_review',
    });

    const bob = createMockSummaryRow({
      id: 'ms_bob',
      employeeName: 'Bob',
      departmentId: 'dept_sales',
      shiftId: 'shift_night',
      shiftName: 'Night Shift',
      locationId: 'loc_sf',
      employmentType: 'full_time',
      absentDays: 1,
      pendingDays: 0,
      lateOccurrences: 0,
      attendancePercentage: 95,
      hasMissedPunch: false,
      unresolvedExceptions: 0,
      missedPunchCount: 0,
      reviewState: 'reviewed',
    });

    // Multi-select filter
    const multiFilter: MonthlyAttendanceFilterState = {
      ...EMPTY_MONTHLY_ATTENDANCE_FILTERS,
      departmentIds: ['dept_eng', 'dept_hr'],
      reviewStatuses: ['in_review'],
      shiftIds: ['shift_morning'],
      locationIds: ['loc_nyc'],
      employmentTypes: ['contract'],
    };
    expect(matchesMonthlyFilterState(alice, multiFilter)).toBe(true);
    expect(matchesMonthlyFilterState(bob, multiFilter)).toBe(false);

    // Day counts + Attendance % below slider + Missed Punch
    const numericFilter: MonthlyAttendanceFilterState = {
      ...EMPTY_MONTHLY_ATTENDANCE_FILTERS,
      minAbsentDays: 3,
      minPendingDays: 1,
      minLateDays: 2,
      maxAttendancePct: 80,
      hasMissedPunch: true,
    };
    expect(matchesMonthlyFilterState(alice, numericFilter)).toBe(true);
    expect(matchesMonthlyFilterState(bob, numericFilter)).toBe(false);

    // Highlight Dates MUST NOT filter any employee rows out
    const highlightOnlyFilter: MonthlyAttendanceFilterState = {
      ...EMPTY_MONTHLY_ATTENDANCE_FILTERS,
      highlightDateFrom: '2026-11-10',
      highlightDateTo: '2026-11-15',
    };
    expect(matchesMonthlyFilterState(alice, highlightOnlyFilter)).toBe(true);
    expect(matchesMonthlyFilterState(bob, highlightOnlyFilter)).toBe(true);
    expect(isDateInHighlightRange('2026-11-09', highlightOnlyFilter)).toBe(false);
    expect(isDateInHighlightRange('2026-11-12', highlightOnlyFilter)).toBe(true);
    expect(isDateInHighlightRange('2026-11-15', highlightOnlyFilter)).toBe(true);
    expect(isDateInHighlightRange('2026-11-16', highlightOnlyFilter)).toBe(false);
  });

  it('counts active filters cleanly and builds matching removable chips', () => {
    const state: MonthlyAttendanceFilterState = {
      departmentIds: ['dept_1'],
      reviewStatuses: ['pending', 'frozen'],
      shiftIds: ['shift_1'],
      locationIds: [],
      employmentTypes: ['contract'],
      minAbsentDays: 3,
      minPendingDays: 1,
      minLateDays: null,
      maxAttendancePct: 85,
      hasMissedPunch: true,
      highlightDateFrom: '2026-11-05',
      highlightDateTo: '2026-11-08',
    };

    expect(countActiveMonthlyFilters(state)).toBe(10);

    const chips = buildActiveMonthlyFilterChips(state, {
      departmentNameById: new Map([['dept_1', 'Engineering']]),
      shiftNameById: new Map([['shift_1', 'General']]),
      locationNameById: new Map(),
    });
    expect(chips).toHaveLength(10);
    expect(chips.map((c) => c.label)).toEqual(
      expect.arrayContaining([
        'Department: Engineering',
        'Status: Pending',
        'Status: Frozen',
        'Shift: General',
        'Type: Contract',
        'Absent >= 3d',
        'Pending >= 1d',
        'Attendance < 85%',
        'Has Missed Punch',
        'Highlight: 2026-11-05 to 2026-11-08',
      ]),
    );
  });

  it('persists filters in URLSearchParams across month changes and Summary <-> Grid views', () => {
    const original: MonthlyAttendanceFilterState = {
      departmentIds: ['dept_eng', 'dept_hr'],
      reviewStatuses: ['pending', 'in_review'],
      shiftIds: ['shift_day'],
      locationIds: ['loc_blr'],
      employmentTypes: ['full_time', 'intern'],
      minAbsentDays: 3,
      minPendingDays: 1,
      minLateDays: 2,
      maxAttendancePct: 75,
      hasMissedPunch: true,
      highlightDateFrom: '2026-11-02',
      highlightDateTo: '2026-11-07',
    };

    const params = new URLSearchParams('month=2026-11&view=summary');
    writeMonthlyFiltersToSearchParams(params, original);

    expect(params.get('month')).toBe('2026-11');
    expect(params.get('view')).toBe('summary');
    expect(parseMonthlyFiltersFromSearchParams(params)).toEqual(original);
  });

  it('derives pendingDays, attendancePercentage, and missed punch fallbacks reliably', () => {
    const fallbackRow = createMockSummaryRow({
      pendingDays: undefined,
      attendancePercentage: undefined,
      missedPunchCount: undefined,
      hasMissedPunch: undefined,
      scheduledDays: 20,
      presentDays: 12,
      absentDays: 3,
      leaveDays: 1,
      unresolvedExceptions: 2,
    });

    expect(getRowPendingDays(fallbackRow)).toBe(4);
    expect(getRowAttendancePercentage(fallbackRow)).toBe(75);
    expect(getRowHasMissedPunch(fallbackRow)).toBe(true);
  });

  it('disables Freeze Period with pending count tooltip when any visible employee in scope has pendingDays > 0 and formats employee footer text', () => {
    const blockedResult = evaluateFreezePeriodGuard({
      visibleRows: [
        createMockSummaryRow({ id: 'ms_1', pendingDays: 3 }),
        createMockSummaryRow({ id: 'ms_2', pendingDays: 2 }),
        createMockSummaryRow({ id: 'ms_3', pendingDays: 0 }),
      ],
      isPeriodFrozen: false,
      isFreezeReady: true,
      formattedMonth: 'November 2026',
    });

    expect(blockedResult.hasPendingDays).toBe(true);
    expect(blockedResult.pendingEmployeesCount).toBe(2);
    expect(blockedResult.totalPendingDaysCount).toBe(5);
    expect(blockedResult.isFreezeDisabled).toBe(true);
    expect(blockedResult.tooltip).toContain('2 employees');
    expect(blockedResult.tooltip).toContain('5 pending days');

    const readyResult = evaluateFreezePeriodGuard({
      visibleRows: [createMockSummaryRow({ id: 'ms_3', pendingDays: 0 })],
      isPeriodFrozen: false,
      isFreezeReady: true,
      formattedMonth: 'November 2026',
    });
    expect(readyResult.hasPendingDays).toBe(false);
    expect(readyResult.isFreezeDisabled).toBe(false);

    expect(formatEmployeesFooterText(18, 132)).toBe('Showing 18 of 132 employees');
    expect(formatEmployeesFooterText(0, 0)).toBe('Showing 0 of 0 employees');
  });

  it('renders 340px right push MonthlyAttendanceFilterDrawer with all filter controls and sticky Clear + Apply (n)', () => {
    const activeState: MonthlyAttendanceFilterState = {
      ...EMPTY_MONTHLY_ATTENDANCE_FILTERS,
      departmentIds: ['dept_1'],
      minAbsentDays: 3,
      hasMissedPunch: true,
    };

    const html = renderToStaticMarkup(
      <MonthlyAttendanceFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        appliedFilters={activeState}
        onApply={vi.fn()}
        departmentOptions={[{ value: 'dept_1', label: 'Engineering' }]}
        shiftOptions={[{ value: 'shift_1', label: 'Morning Shift' }]}
        locationOptions={[{ value: 'loc_1', label: 'Bengaluru HQ' }]}
        selectedMonth="2026-11"
      />,
    );

    expect(html).toContain('bezent-att-filter-drawer');
    expect(html).toContain('Department');
    expect(html).toContain('Review Status');
    expect(html).toContain('Shift');
    expect(html).toContain('Work Location');
    expect(html).toContain('Employee Type');
    expect(html).toContain('Absent days &gt;=');
    expect(html).toContain('Pending days &gt;=');
    expect(html).toContain('Late days &gt;=');
    expect(html).toContain('Attendance % (Below)');
    expect(html).toContain('Has Missed Punch');
    expect(html).toContain('Highlight Dates');
    expect(html).toContain('Clear');
    expect(html).toContain('Apply (3)');
  });

  it('renders MonthlyAttendanceSummaryPage with quick chips, filter count badge, removable chips, highlighted date columns, and persisted params', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={mockAuthContext}>
        <MemoryRouter
          initialEntries={[
            '/hrms/attendance/monthly-summary?month=2026-11&view=grid&minPending=1&minAbsent=3&missedPunch=true&status=pending,in_review,needs_correction,reopened&hlFrom=2026-11-05&hlTo=2026-11-06',
          ]}
        >
          <MonthlyAttendanceSummaryPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    // Quick chips above grid
    expect(html).toContain('Has pending days');
    expect(html).toContain('Absent &gt;= 3');
    expect(html).toContain('Missed punch');
    expect(html).toContain('Needs review');

    // Filter icon badge showing active count (8: pendingDays>=1, absentDays>=3, missedPunch, 4 needs_review statuses, hlRange)
    expect(html).toContain('bezent-btn__filter-count--icon-btn">8<');

    // Removable active chips row
    expect(html).toContain('Pending &gt;= 1d');
    expect(html).toContain('Absent &gt;= 3d');
    expect(html).toContain('Has Missed Punch');
    expect(html).toContain('Highlight: 2026-11-05 to 2026-11-06');

    // Highlighted date header columns on grid without replacing table
    expect(html).toContain('is-date-highlighted');

    // Push drawer layout container instead of old popover
    expect(html).toContain('bezent-att-workspace-layout');
    expect(html).not.toContain('bezent-filter-panel');
  });

  it('renders RequestStatStrip summary counters on MonthlyAttendanceSummaryPage with active counter highlighting', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={mockAuthContext}>
        <MemoryRouter
          initialEntries={[
            '/hrms/attendance/monthly-summary?month=2026-11&view=grid&counter=needs_review',
          ]}
        >
          <MonthlyAttendanceSummaryPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(html).toContain('bezent-req-stats');
    expect(html).toContain('Monthly attendance summary');
    expect(html).toContain('Employees');
    expect(html).toContain('Ready for Payroll');
    expect(html).toContain('Needs Review');
    expect(html).toContain('Pending Corrections');
    expect(html).toContain('Processing Issues');
    expect(html).toContain('Locked');
    expect(html).toContain('bezent-req-stats__item--active');
    expect(html).toContain('Quick view: Needs Review');
  });
});
