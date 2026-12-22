// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ShiftsTab, SHIFTS_PAGE_PATH } from '../tabs/ShiftsTab';
import type {
  CompanyShiftTemplate,
  ShiftRosterSettings,
} from '../../../attendance/types/attendance.types';

const api = vi.hoisted(() => ({
  fetchShiftRosterSettings: vi.fn(),
  updateShiftRosterSettings: vi.fn(),
}));

vi.mock('../../../attendance/api/attendanceApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../attendance/api/attendanceApi')>()),
  ...api,
}));

const template = (overrides: Partial<CompanyShiftTemplate>) =>
  ({
    id: 'shf_day',
    name: 'Day Shift',
    code: 'DAY',
    startTime: '09:00',
    endTime: '18:00',
    isOvernight: false,
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    breakMinutes: 60,
    lunchMinutes: 30,
    graceMinutes: 15,
    isActive: true,
    description: null,
    assignedEmployeesCount: 4,
    ...overrides,
  }) as CompanyShiftTemplate;

const settings: ShiftRosterSettings = {
  shifts: [
    template({}),
    template({ id: 'shf_night', name: 'Night Shift', code: 'NIGHT', isOvernight: true }),
    template({ id: 'shf_old', name: 'Retired Shift', code: 'OLD', isActive: false }),
  ],
  autoShiftAllocation: {
    enabled: true,
    matchingWindowMinutes: 60,
    fallbackShiftId: 'shf_day',
    allowOvernightSpanning: true,
  },
  shiftSwapRules: { allowEmployeeRequests: true, cutoffHours: 24, requireManagerApproval: true },
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchShiftRosterSettings.mockResolvedValue(settings);
  api.updateShiftRosterSettings.mockResolvedValue(settings);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

async function renderTab(readOnly = false) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter initialEntries={['/hrms/settings/attendance']}>
        <Routes>
          <Route path="/hrms/settings/attendance" element={<ShiftsTab readOnly={readOnly} />} />
          <Route path={SHIFTS_PAGE_PATH} element={<p>Shifts page</p>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim().endsWith(text));
const text = () => document.body.textContent ?? '';

describe('Attendance settings → Shifts tab', () => {
  it('no longer has its own shift catalog; it points to the Shifts page', async () => {
    await renderTab();

    expect(text()).not.toContain('Configured Shifts Catalog');
    expect(button('Create New Shift')).toBeUndefined();
    expect(button('Edit')).toBeUndefined();
    expect(text()).toContain('Shift templates and assignments live on the Shifts page');

    act(() => button('Open Shifts page')!.click());
    expect(text()).toContain('Shifts page');
    expect(text()).not.toContain('Shift Swap');
  });

  // Attendance does not read these rules yet, so they are hidden (audit
  // ATT-25); the fallback shift picker went with them.
  it('hides the auto-allocation and shift swap rules until attendance applies them', async () => {
    await renderTab();

    expect(text()).not.toContain('Auto-Shift Assignment & Allocation Rules');
    expect(text()).not.toContain('Default Fallback Shift');
    expect(text()).not.toContain('Punch-In Matching Window');
    expect(text()).not.toContain('Shift Swap & Roster Change Policy');
    expect(text()).toContain('not available yet');
    expect(document.querySelectorAll('select')).toHaveLength(0);
  });

  it('saves only the rules, never the shift templates', async () => {
    await renderTab();

    await act(async () => button('Save Shift & Roster Settings')!.click());

    expect(api.updateShiftRosterSettings).toHaveBeenCalledWith({
      autoShiftAllocation: settings.autoShiftAllocation,
      shiftSwapRules: settings.shiftSwapRules,
    });
  });

  it('view only: Save is disabled, the Shifts page link still works', async () => {
    await renderTab(true);

    expect(button('Save Shift & Roster Settings')!.disabled).toBe(true);
    expect(button('Open Shifts page')!.disabled).toBe(false);
    act(() => button('Manage Shifts')!.click());
    expect(text()).toContain('Shifts page');
  });
});
