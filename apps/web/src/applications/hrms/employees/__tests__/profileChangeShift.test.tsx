// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeProfileView } from '../components/EmployeeProfileView';
import { WorkSection } from '../components/ProfileSections';
import type { EmployeeProfile, EmployeeRecord } from '../api/employeesApi';
import { addDaysIso, localTodayIso } from '../../shifts/utils/assignmentDates';
import type { FrontendShift, FrontendShiftAssignment } from '../../shifts/api/shiftApi';

const api = vi.hoisted(() => ({
  fetchShifts: vi.fn(),
  fetchShiftAssignments: vi.fn(),
  createShiftAssignment: vi.fn(),
  reassignShiftAssignment: vi.fn(),
}));

vi.mock('../../shifts/api/shiftApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shifts/api/shiftApi')>()),
  ...api,
}));

const today = localTodayIso();
const noop = () => {};

const employee = {
  id: 'emp_101',
  employeeNumber: 'EMP-101',
  firstName: 'Aarav',
  lastName: 'Patel',
  fullName: 'Aarav Patel',
  email: 'aarav.patel@bezent-demo.example',
  phone: null,
  departmentId: 'dept_support',
  departmentName: 'Support',
  designationId: null,
  designationName: null,
  locationId: 'loc_hq',
  locationName: 'Head Office',
  reportingManagerId: null,
  reportingManagerName: null,
  joiningDate: '2026-01-05',
  probationEndDate: null,
  confirmationDate: null,
  lastWorkingDate: null,
  sourceOfHire: null,
  noticePeriodDays: null,
  contractEndDate: null,
  employmentType: 'full_time',
  employmentStatus: 'active',
} as EmployeeRecord;

const workSchedule = {
  workingCalendar: null,
  workSchedule: 'Day Shift',
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: 60,
  lunchMinutes: 30,
  timeZone: 'Asia/Kolkata',
};

const profile = (overrides: Partial<EmployeeProfile> = {}): EmployeeProfile => ({
  employee,
  personal: null,
  familyMembers: [],
  nominees: [],
  emergencyContacts: [],
  bankAccount: null,
  skills: [],
  workSchedule,
  ...overrides,
});

function shift(overrides: Partial<FrontendShift>): FrontendShift {
  return {
    id: 'shf_day',
    name: 'Day Shift',
    code: 'DAY',
    description: null,
    startTime: '09:00',
    endTime: '18:00',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    breakMinutes: 60,
    lunchMinutes: 30,
    graceMinutes: 15,
    color: '#2563EB',
    isActive: true,
    isOvernight: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

const currentAssignment: FrontendShiftAssignment = {
  id: 'asgn_current',
  tenantId: 'tenant_test',
  companyId: 'comp_test',
  shiftId: 'shf_day',
  assignmentScope: 'employee',
  employeeId: 'emp_101',
  departmentId: null,
  locationId: null,
  effectiveStartDate: addDaysIso(today, -30),
  effectiveEndDate: null,
  isActive: true,
  notes: null,
  shiftName: 'Day Shift',
  shiftCode: 'DAY',
  shiftStartTime: '09:00',
  shiftEndTime: '18:00',
  shiftIsOvernight: false,
  targetName: 'Aarav Patel',
  targetCode: 'EMP-101',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
  HTMLElement.prototype.scrollIntoView = () => {};
});

let root: Root | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchShifts.mockResolvedValue({
    items: [
      shift({}),
      shift({
        id: 'shf_night',
        name: 'Night Shift',
        code: 'NIGHT',
        startTime: '22:00',
        endTime: '06:00',
      }),
    ],
    total: 2,
  });
  api.fetchShiftAssignments.mockResolvedValue({ items: [currentAssignment], total: 1 });
  api.createShiftAssignment.mockResolvedValue({});
  api.reassignShiftAssignment.mockResolvedValue({});
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function mount(ui: ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(<MemoryRouter>{ui}</MemoryRouter>));
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).filter((b) => b.textContent?.trim() === text);

function click(el: Element | undefined) {
  if (!el) throw new Error('element not found');
  act(() => (el as HTMLElement).click());
}

function chooseShift(value: string) {
  const select = document.getElementById('bezent-select-shift-*') as HTMLSelectElement;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function renderProfile(canChangeShift: boolean, onReload = vi.fn(), p = profile()) {
  mount(
    <EmployeeProfileView
      profile={p}
      activeTab="work"
      onTabChange={noop}
      onBack={noop}
      onOpenEmployee={noop}
      canChangeShift={canChangeShift}
      onReload={onReload}
      history={null}
    />,
  );
  return onReload;
}

/** Opens the dialog from the Working Hours section and waits for it to load. */
async function openDialog() {
  click(button('Change Shift')[0]);
  await settle();
}

describe('Working Hours section', () => {
  it('offers Change Shift only when given a handler', () => {
    expect(renderToStaticMarkup(<WorkSection workSchedule={workSchedule} />)).not.toContain(
      'Change Shift',
    );
    expect(
      renderToStaticMarkup(<WorkSection workSchedule={workSchedule} onChangeShift={noop} />),
    ).toContain('Change Shift');
  });

  it('offers Change Shift even before any working hours are recorded', () => {
    const html = renderToStaticMarkup(<WorkSection workSchedule={null} onChangeShift={noop} />);
    expect(html).toContain('No working hours recorded');
    expect(html).toContain('Change Shift');
  });
});

describe('Change Shift on the employee profile', () => {
  it('is hidden without permission, and for someone who has left', () => {
    renderProfile(false);
    expect(button('Change Shift')).toHaveLength(0);
    act(() => root?.unmount());

    renderProfile(
      true,
      vi.fn(),
      profile({ employee: { ...employee, employmentStatus: 'resigned' } }),
    );
    expect(button('Change Shift')).toHaveLength(0);
  });

  it("loads active shifts and the employee's own assignments, and shows the current shift", async () => {
    renderProfile(true);
    await openDialog();

    expect(api.fetchShifts).toHaveBeenCalledWith({ status: 'active', limit: 100 });
    expect(api.fetchShiftAssignments).toHaveBeenCalledWith({
      scope: 'employee',
      employeeId: 'emp_101',
      status: 'active',
      limit: 100,
    });
    expect(document.body.textContent).toContain(
      `Current shift: Day Shift (09:00 – 18:00) from ${currentAssignment.effectiveStartDate}.`,
    );
  });

  it('reassigns the current shift from today, then reloads the profile', async () => {
    const onReload = renderProfile(true);
    await openDialog();

    chooseShift('shf_night');
    expect(document.body.textContent).toContain(
      `Day Shift ends on ${addDaysIso(today, -1)}. Night Shift starts on ${today}.`,
    );
    // The dialog's own submit button (the section's button comes first).
    click(button('Change Shift').at(-1));
    await settle();

    expect(api.reassignShiftAssignment).toHaveBeenCalledWith('asgn_current', {
      shiftId: 'shf_night',
      effectiveStartDate: today,
      effectiveEndDate: null,
      notes: undefined,
    });
    expect(api.createShiftAssignment).not.toHaveBeenCalled();
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('creates an assignment when the employee has no shift of their own', async () => {
    api.fetchShiftAssignments.mockResolvedValue({ items: [], total: 0 });
    const onReload = renderProfile(true, vi.fn(), profile({ workSchedule: null }));
    await openDialog();

    expect(document.body.textContent).toContain('No shift is assigned to this employee directly.');
    chooseShift('shf_night');
    click(button('Change Shift').at(-1));
    await settle();

    expect(api.createShiftAssignment).toHaveBeenCalledWith({
      shiftId: 'shf_night',
      assignmentScope: 'employee',
      targetId: 'emp_101',
      effectiveStartDate: today,
      effectiveEndDate: null,
      notes: undefined,
    });
    expect(api.reassignShiftAssignment).not.toHaveBeenCalled();
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('refuses the shift the employee is already on', async () => {
    const onReload = renderProfile(true);
    await openDialog();

    chooseShift('shf_day');
    click(button('Change Shift').at(-1));
    await settle();

    expect(document.body.textContent).toContain(`Aarav Patel is already on Day Shift on ${today}.`);
    expect(api.reassignShiftAssignment).not.toHaveBeenCalled();
    expect(onReload).not.toHaveBeenCalled();
  });

  it('keeps the dialog open with the server message when saving fails', async () => {
    api.reassignShiftAssignment.mockRejectedValue(
      new Error('Another assignment already covers this period'),
    );
    const onReload = renderProfile(true);
    await openDialog();

    chooseShift('shf_night');
    click(button('Change Shift').at(-1));
    await settle();

    expect(document.body.textContent).toContain('Another assignment already covers this period');
    expect(onReload).not.toHaveBeenCalled();
  });
});
