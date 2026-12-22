// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../../../platform/auth';
import { ShiftsPage } from '../pages/ShiftsPage';
import { AssignShiftModal } from '../components/AssignShiftModal';
import { ReassignShiftModal } from '../components/ReassignShiftModal';
import { addDaysIso, assignmentStatus, localTodayIso } from '../utils/assignmentDates';
import type { FrontendShift, FrontendShiftAssignment } from '../api/shiftApi';

const api = vi.hoisted(() => ({
  createShiftAssignment: vi.fn(),
  reassignShiftAssignment: vi.fn(),
  fetchEmployees: vi.fn(),
  fetchOrganizationMasters: vi.fn(),
}));

vi.mock('../api/shiftApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/shiftApi')>()),
  createShiftAssignment: api.createShiftAssignment,
  reassignShiftAssignment: api.reassignShiftAssignment,
}));
vi.mock('../../employees/api/employeesApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../employees/api/employeesApi')>()),
  fetchEmployees: api.fetchEmployees,
}));
vi.mock('../../api/organizationMastersApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/organizationMastersApi')>()),
  fetchOrganizationMasters: api.fetchOrganizationMasters,
}));

const today = localTodayIso();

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

const SHIFTS = [
  shift({}),
  shift({
    id: 'shf_night',
    name: 'Night Shift',
    code: 'NIGHT',
    startTime: '22:00',
    endTime: '06:00',
  }),
  shift({ id: 'shf_old', name: 'Retired Shift', code: 'OLD', isActive: false }),
];

function assignment(overrides: Partial<FrontendShiftAssignment>): FrontendShiftAssignment {
  return {
    id: 'asgn_1',
    tenantId: 'tenant_test',
    companyId: 'comp_test',
    shiftId: 'shf_day',
    assignmentScope: 'employee',
    employeeId: 'emp_1',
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
    ...overrides,
  };
}

const employee = (id: string, fullName: string, employeeNumber: string) => ({
  id,
  fullName,
  employeeNumber,
  departmentName: 'Support',
  locationName: 'HQ',
  employmentStatus: 'active',
});

// jsdom has no layout: report every element as rendered so the dialog can focus fields.
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
  HTMLElement.prototype.scrollIntoView = () => {};
});

let root: Root | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchEmployees.mockResolvedValue({
    data: [
      employee('emp_1', 'Aarav Patel', 'EMP-101'),
      employee('emp_2', 'Diya Rao', 'EMP-102'),
      { ...employee('emp_3', 'Kabir Left', 'EMP-103'), employmentStatus: 'resigned' },
    ],
    pagination: { page: 1, pageSize: 25, total: 3, totalPages: 1 },
  });
  api.fetchOrganizationMasters.mockResolvedValue({
    company: { id: 'comp_test', name: 'Test Co', code: 'TC' },
    departments: [{ id: 'dept_support', name: 'Customer Support', code: 'SUP' }],
    designations: [],
    locations: [{ id: 'loc_hq', name: 'Head Office', code: 'HQ' }],
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function mount(ui: ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(ui));
}

/** Lets debounced searches and pending promises settle. */
const settle = (ms = 0) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);

function click(el: Element | undefined) {
  if (!el) throw new Error('element not found');
  act(() => (el as HTMLElement).click());
}

function chooseOption(label: string, value: string) {
  const id = `bezent-select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const select = document.getElementById(id) as HTMLSelectElement | null;
  if (!select) throw new Error(`select ${id} not found`);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const optionValues = (label: string) => {
  const id = `bezent-select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const select = document.getElementById(id) as HTMLSelectElement | null;
  return Array.from(select?.options ?? [])
    .map((o) => o.value)
    .filter(Boolean);
};

const checkbox = (labelText: string) =>
  Array.from(document.querySelectorAll('label'))
    .find((l) => l.textContent?.includes(labelText))
    ?.querySelector('input[type="checkbox"]') ?? undefined;

function withPermissions(permissions: string[], ui: ReactNode) {
  const auth = { can: (p: string) => permissions.includes(p) } as unknown as AuthContextValue;
  return (
    <AuthContext.Provider value={auth}>
      <MemoryRouter>{ui}</MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('assignmentStatus', () => {
  it('reads the status from the effective dates', () => {
    expect(assignmentStatus(assignment({ effectiveStartDate: addDaysIso(today, 2) }), today)).toBe(
      'upcoming',
    );
    expect(assignmentStatus(assignment({ effectiveEndDate: today }), today)).toBe('active');
    expect(assignmentStatus(assignment({ effectiveEndDate: addDaysIso(today, -1) }), today)).toBe(
      'ended',
    );
    expect(assignmentStatus(assignment({ isActive: false }), today)).toBe('inactive');
  });
});

describe('Shift Assignments tab', () => {
  const rows = [
    assignment({ id: 'asgn_active', targetName: 'Aarav Patel' }),
    assignment({
      id: 'asgn_upcoming',
      targetName: 'Diya Rao',
      effectiveStartDate: addDaysIso(today, 5),
    }),
    assignment({
      id: 'asgn_ended',
      targetName: 'Kabir Shah',
      effectiveEndDate: addDaysIso(today, -1),
    }),
  ];

  function openAssignmentsTab(permissions: string[]) {
    mount(
      withPermissions(permissions, <ShiftsPage initialShifts={SHIFTS} initialAssignments={rows} />),
    );
    const tab = Array.from(document.querySelectorAll('[role="tab"]')).find((t) =>
      t.textContent?.startsWith('Shift Assignments'),
    );
    click(tab);
  }

  const rowText = (name: string) =>
    Array.from(document.querySelectorAll('tbody tr')).find((r) => r.textContent?.includes(name))
      ?.textContent ?? '';

  it('shows Upcoming, Active and Ended from the dates, with Reassign and End on current rows', () => {
    openAssignmentsTab(['hrms.shifts.view', 'hrms.shift_assignments.manage']);

    expect(rowText('Aarav Patel')).toContain('Active');
    expect(rowText('Aarav Patel')).toContain('Reassign');
    expect(rowText('Aarav Patel')).toContain('End');
    expect(rowText('Diya Rao')).toContain('Upcoming');
    expect(rowText('Diya Rao')).toContain('Reassign');
    expect(rowText('Kabir Shah')).toContain('Ended');
    expect(rowText('Kabir Shah')).not.toContain('Reassign');
    expect(button('+ Assign Shift')).toBeDefined();
  });

  it('hides assign and row actions from someone who can only view', () => {
    openAssignmentsTab(['hrms.shifts.view', 'hrms.shift_assignments.view']);

    expect(button('+ Assign Shift')).toBeUndefined();
    expect(rowText('Aarav Patel')).not.toContain('Reassign');
    expect(rowText('Aarav Patel')).not.toContain('Delete');
  });

  it('hides create, edit and delete of shift templates from someone who cannot manage them', () => {
    mount(
      withPermissions(
        ['hrms.shifts.view'],
        <ShiftsPage initialShifts={SHIFTS} initialAssignments={rows} />,
      ),
    );

    expect(button('+ Create Shift')).toBeUndefined();
    expect(button('Edit')).toBeUndefined();
    expect(
      document.querySelector<HTMLInputElement>('[aria-label="Deactivate Day Shift"]')?.disabled,
    ).toBe(true);
  });
});

describe('Assign Shift dialog', () => {
  function open(onAssigned = vi.fn(), onClose = vi.fn()) {
    mount(
      <MemoryRouter>
        <AssignShiftModal isOpen shifts={SHIFTS} onClose={onClose} onAssigned={onAssigned} />
      </MemoryRouter>,
    );
    return { onAssigned, onClose };
  }

  it('offers only active shifts', async () => {
    open();
    await settle(350);

    expect(optionValues('Shift *')).toEqual(['shf_day', 'shf_night']);
  });

  it('assigns the chosen shift to each selected employee, and leaves out people who left', async () => {
    api.createShiftAssignment.mockResolvedValue({});
    const { onAssigned, onClose } = open();
    await settle(350);

    expect(api.fetchEmployees).toHaveBeenCalledWith({ search: undefined, pageSize: 25 });
    expect(checkbox('Kabir Left')).toBeUndefined();

    chooseOption('Shift *', 'shf_night');
    click(checkbox('Aarav Patel'));
    click(checkbox('Diya Rao'));
    click(button('Assign Shift'));
    await settle();

    expect(api.createShiftAssignment).toHaveBeenCalledTimes(2);
    for (const id of ['emp_1', 'emp_2']) {
      expect(api.createShiftAssignment).toHaveBeenCalledWith({
        shiftId: 'shf_night',
        assignmentScope: 'employee',
        targetId: id,
        effectiveStartDate: today,
        effectiveEndDate: null,
        notes: undefined,
      });
    }
    expect(onAssigned).toHaveBeenCalledWith('Night Shift assigned to 2 employees.');
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the dialog open and names the employees that failed', async () => {
    api.createShiftAssignment
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('Overlaps an existing assignment'));
    const { onAssigned, onClose } = open();
    await settle(350);

    click(checkbox('Aarav Patel'));
    click(checkbox('Diya Rao'));
    click(button('Assign Shift'));
    await settle();

    expect(onAssigned).toHaveBeenCalledWith('Day Shift assigned to 1 employee.');
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Some assignments were not created');
    expect(document.body.textContent).toContain('Overlaps an existing assignment');
    // Only the employee that failed stays selected, ready to retry.
    expect((checkbox('Aarav Patel') as HTMLInputElement).checked).toBe(false);
    expect((checkbox('Diya Rao') as HTMLInputElement).checked).toBe(true);
  });

  it('assigns a department picked from the list', async () => {
    api.createShiftAssignment.mockResolvedValue({});
    const { onAssigned } = open();
    await settle(350);

    chooseOption('Assign to *', 'department');
    chooseOption('Department *', 'dept_support');
    click(button('Assign Shift'));
    await settle();

    expect(api.createShiftAssignment).toHaveBeenCalledWith(
      expect.objectContaining({
        assignmentScope: 'department',
        targetId: 'dept_support',
        shiftId: 'shf_day',
      }),
    );
    expect(onAssigned).toHaveBeenCalledWith('Day Shift assigned to Customer Support.');
  });

  it('asks for a target before saving', async () => {
    open();
    await settle(350);

    click(button('Assign Shift'));
    await settle();

    expect(api.createShiftAssignment).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Select at least one employee.');
  });
});

describe('Reassign Shift dialog', () => {
  it('moves the assignment to another active shift from today', async () => {
    api.reassignShiftAssignment.mockResolvedValue({});
    const onReassigned = vi.fn();
    const onClose = vi.fn();
    mount(
      <ReassignShiftModal
        assignment={assignment({})}
        shifts={SHIFTS}
        onClose={onClose}
        onReassigned={onReassigned}
      />,
    );

    // Neither the current shift nor an inactive one is offered.
    expect(optionValues('New Shift *')).toEqual(['shf_night']);
    expect(document.body.textContent).toContain(
      `Day Shift ends on ${addDaysIso(today, -1)}. Night Shift starts on ${today}.`,
    );

    click(button('Reassign Shift'));
    await settle();

    expect(api.reassignShiftAssignment).toHaveBeenCalledWith('asgn_1', {
      shiftId: 'shf_night',
      effectiveStartDate: today,
      effectiveEndDate: null,
      notes: undefined,
    });
    expect(onReassigned).toHaveBeenCalledWith(`Aarav Patel moves to Night Shift from ${today}.`);
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the server error and stays open', async () => {
    api.reassignShiftAssignment.mockRejectedValue(
      new Error('Another assignment already covers this period'),
    );
    const onClose = vi.fn();
    mount(
      <ReassignShiftModal
        assignment={assignment({})}
        shifts={SHIFTS}
        onClose={onClose}
        onReassigned={vi.fn()}
      />,
    );

    click(button('Reassign Shift'));
    await settle();

    expect(document.body.textContent).toContain('Another assignment already covers this period');
    expect(onClose).not.toHaveBeenCalled();
  });
});
