// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../../../platform/toast';
import { EssAttendancePage } from '../EssAttendancePage';
import { EssDashboardPage } from '../EssDashboardPage';

const api = vi.hoisted(() => ({
  getAttendance: vi.fn(),
  getAttendanceRegularizations: vi.fn(),
  getDashboard: vi.fn(),
  getLeave: vi.fn(),
}));

vi.mock('../../api/essAttendanceApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../api/essAttendanceApi')>();
  return {
    ...original,
    essAttendanceApi: {
      ...original.essAttendanceApi,
      getAttendance: api.getAttendance,
      getAttendanceRegularizations: api.getAttendanceRegularizations,
    },
  };
});
vi.mock('../../api/essApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../api/essApi')>();
  return { ...original, essApi: { ...original.essApi, getDashboard: api.getDashboard } };
});
vi.mock('../../api/essLeaveApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../api/essLeaveApi')>();
  return { ...original, essLeaveApi: { ...original.essLeaveApi, getLeave: api.getLeave } };
});

const today = {
  date: '2026-12-29',
  checkInTime: null,
  checkOutTime: null,
  status: 'not_checked_in',
  workLocation: 'office',
  punches: [],
  shift: {
    isAssigned: true,
    name: 'Day Shift',
    startTime: '09:00',
    endTime: '18:00',
    requiredHours: 8,
    graceMinutes: 15,
    breakAllowanceMinutes: 60,
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  },
};

const decemberHistory = [
  {
    id: 'att-1',
    date: '2026-12-01',
    checkInTime: null,
    checkOutTime: null,
    status: 'absent',
    workLocation: 'office',
  },
];

const workspaceFor = (month: string) => ({
  today,
  summary: {
    presentDays: month === '2026-12' ? 17 : 0,
    absentDays: month === '2026-12' ? 3 : 0,
    halfDays: 0,
    leaveDays: 0,
    payableDays: 0,
    lateMarksCount: 0,
    regularizationQuotaUsed: 0,
    regularizationQuotaLimit: 3,
    attendancePercent: month === '2026-12' ? 85 : 0,
    totalWorkingDays: month === '2026-12' ? 20 : 0,
  },
  calendar: {
    month,
    holidays:
      month === '2027-01' ? [{ date: '2027-01-26', name: 'Republic Day', type: 'mandatory' }] : [],
    weeklyOffs: month === '2027-01' ? ['2027-01-02', '2027-01-03'] : [],
  },
  history: decemberHistory,
});

const dashboard = {
  employee: { id: 'emp_1', firstName: 'Asha', lastName: 'Rao' },
  todayAttendance: today,
  monthlyAttendance: { ...workspaceFor('2026-12').summary, lateDays: 0, history: decemberHistory },
  dailyBriefing: { pendingActionsCount: 0 },
  leaveBalances: [],
  pendingRequestsCount: 0,
  assignedTasksCount: 0,
  unreadNotificationsCount: 0,
  actionCenterTasks: [],
  companyFeed: [],
  upcomingEvents: [],
  growth: {},
  profileCompleteness: 100,
  recentNotifications: [],
  upcomingHolidays: [],
  holidays: [],
};

describe('ESS attendance calendar in a future month', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 29, 10, 0));
    api.getAttendance.mockReset();
    api.getAttendance.mockImplementation(async ({ month }: { month: string }) =>
      workspaceFor(month),
    );
    api.getAttendanceRegularizations.mockResolvedValue([]);
    api.getDashboard.mockResolvedValue(dashboard);
    api.getLeave.mockResolvedValue({ holidays: [], requests: [] });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const render = (page: ReactNode) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <ToastProvider>{page}</ToastProvider>
        </MemoryRouter>,
      ),
    );
  const calendar = () => container.querySelector('section[aria-label="Attendance Calendar"]')!;
  const clickNext = () =>
    act(async () =>
      calendar().querySelector<HTMLButtonElement>('button[aria-label="Next Month"]')!.click(),
    );
  const labels = () =>
    [...calendar().querySelectorAll('button[aria-pressed]')].map((b) =>
      b.getAttribute('aria-label'),
    );

  it.each([
    ['attendance page', <EssAttendancePage key="attendance" />],
    ['dashboard', <EssDashboardPage key="dashboard" />],
  ])('opens January on the %s with its own holidays and no December counts', async (_, page) => {
    await render(page);
    expect(calendar().textContent).toContain('17 Present');

    let finish!: (value: unknown) => void;
    api.getAttendance.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await clickNext();

    // December's counts are gone before January has even arrived
    expect(calendar().textContent).toContain('Jan 2027');
    expect(calendar().textContent).toContain('0 Present');
    expect(calendar().textContent).toContain('0 Absent');

    await act(async () => finish(workspaceFor('2027-01')));
    expect(api.getAttendance).toHaveBeenLastCalledWith({ month: '2027-01' });
    expect(calendar().textContent).toContain('0 Absent');
    expect(labels()).toContain('January 26, Holiday, Republic Day.');
    expect(labels()).toContain('January 2, Weekly Off, Rest Day.');
    expect(labels()).toContain('January 4, Scheduled.');
    expect(labels().some((l) => /Absent|Late|Missing/.test(l ?? ''))).toBe(false);
  });

  it('says so when the month cannot be loaded, instead of keeping December counts', async () => {
    await render(<EssDashboardPage />);
    api.getAttendance.mockRejectedValueOnce(new Error('Attendance is unavailable'));
    await clickNext();

    expect(document.body.textContent).toContain('Attendance is unavailable');
    expect(calendar().textContent).toContain('0 Present');
  });
});
