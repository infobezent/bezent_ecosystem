// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthContext, type AuthContextValue } from '../../../../platform/auth/AuthProvider';
import type { AttendancePolicy } from '../../attendance/types/attendance.types';

/**
 * Audit ATT-42: without the permission to manage settings, every tab but
 * Overtime showed an editable form that failed with 403 on save. Audit ATT-09
 * follow-up: the design-system Select ignores a disabled fieldset, so the
 * dropdowns of an inherited policy section could still be changed.
 */
const companyPolicy = {
  id: 'pol_company',
  policyName: 'Company Attendance Policy',
  scope: 'company',
  scopeId: null,
  status: 'published',
  version: 1,
  effectiveFrom: '2026-01-01',
  fullDayThresholdHours: '9.00',
  halfDayThresholdHours: '4.00',
  gracePeriodMinutes: 10,
  enableLateTracking: true,
} as unknown as AttendancePolicy;

const departmentDraft = {
  ...companyPolicy,
  id: 'pol_dept_ops',
  policyName: 'Operations Attendance Policy',
  scope: 'department',
  scopeId: 'dept_ops',
  status: 'draft',
  overriddenFields: ['enableLateTracking', 'gracePeriodMinutes'],
} as unknown as AttendancePolicy;

vi.mock('../../attendance/api/attendanceApi', () => ({
  fetchAttendancePoliciesList: vi.fn(async () => [companyPolicy, departmentDraft]),
  fetchEffectiveAttendancePolicy: vi.fn(async (params?: { inherited?: boolean }) => ({
    policy: companyPolicy,
    provenance: { fullDayThresholdHours: 'company', gracePeriodMinutes: 'company' },
    activeOverridesCount: params?.inherited ? 0 : 1,
    effectiveDate: '2026-01-01',
  })),
  createAttendancePolicy: vi.fn(),
  updateAttendancePolicyV1: vi.fn(),
  publishAttendancePolicy: vi.fn(),
  rollbackAttendancePolicyVersion: vi.fn(),
  deleteAttendancePolicy: vi.fn(),
  fetchAttendancePolicyImpact: vi.fn(async () => null),
  recalculateAttendanceFromDate: vi.fn(),
  fetchAttendanceGeneralSettings: vi.fn(() => new Promise(() => {})),
  fetchAttendanceDevices: vi.fn(async () => []),
  fetchImportBatches: vi.fn(async () => []),
  fetchRegisteredDevices: vi.fn(async () => [
    {
      id: 'erd_1',
      employeeId: 'emp_1',
      employeeName: 'Asha Kumar',
      employeeNumber: 'EMP-001',
      deviceLabel: 'Chrome on Windows',
      status: 'active',
      registeredAt: '2026-12-01T09:00:00.000Z',
      lastUsedAt: '2026-12-18T09:00:00.000Z',
    },
  ]),
  revokeRegisteredDevice: vi.fn(),
}));
vi.mock('../../api/organizationMastersApi', () => ({
  fetchDepartments: vi.fn(async () => [{ id: 'dept_ops', name: 'Operations' }]),
}));
vi.mock('../../employees/api/employeesApi', () => ({
  fetchEmployees: vi.fn(async () => ({ data: [] })),
}));

const { AttendanceSettingsSection } = await import('../attendance/AttendanceSettingsSection');
const { GeneralTab } = await import('../attendance/tabs/GeneralTab');
const { PoliciesTab } = await import('../attendance/tabs/PoliciesTab');
const { CaptureDevicesTab } = await import('../attendance/tabs/CaptureDevicesTab');

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
});

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const flush = async () => {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  }
};

function withPermissions(permissions: string[], ui: ReactNode) {
  const auth = {
    can: (p: string) => permissions.includes(p),
    canAny: (ps: readonly string[]) => ps.some((p) => permissions.includes(p)),
    canAll: (ps: readonly string[]) => ps.every((p) => permissions.includes(p)),
  } as unknown as AuthContextValue;
  return <AuthContext.Provider value={auth}>{ui}</AuthContext.Provider>;
}

function render(ui: ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(ui));
}

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

const selectWithOption = (value: string) =>
  [...document.querySelectorAll('select')].find((s) =>
    [...s.options].some((o) => o.value === value),
  ) as HTMLSelectElement;

/** The visible trigger of the design-system Select that holds this option. */
const triggerFor = (value: string) =>
  selectWithOption(value)
    .closest('.bezent-select-wrapper')!
    .querySelector('[role="combobox"]') as HTMLElement;

/** Open a collapsed policy section by its title. */
function expand(title: string) {
  const heading = [...document.querySelectorAll('*')].find(
    (e) => e.children.length === 0 && e.textContent === title,
  )!;
  const toggle = heading.parentElement!.parentElement!.querySelector(':scope > button')!;
  act(() => (toggle as HTMLButtonElement).click());
}

async function openDepartment() {
  choose(selectWithOption('department'), 'department');
  await flush();
  choose(selectWithOption('dept_ops'), 'dept_ops');
  await flush();
  expand('2. Late Arrival Policy');
}

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('Attendance settings without the permission to change them (ATT-42)', () => {
  it('says the tabs are view only, and not to users who can change them', () => {
    const viewer = renderToStaticMarkup(
      withPermissions(
        ['hrms.attendance.view', 'hrms.settings.view'],
        <AttendanceSettingsSection />,
      ),
    );
    expect(viewer).toContain('View only');

    const manager = renderToStaticMarkup(
      withPermissions(
        ['hrms.attendance.view', 'hrms.attendance.regularize', 'hrms.settings.manage'],
        <AttendanceSettingsSection />,
      ),
    );
    expect(manager).not.toContain('View only');
  });

  it('disables the General fields and Save', () => {
    render(<GeneralTab readOnly initialSettings={{ timezone: 'UTC' }} />);

    expect(button('Save Changes').matches(':disabled')).toBe(true);
    const inputs = [...document.querySelectorAll('input')];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.matches(':disabled'))).toBe(true);
  });

  it('disables resetting a registered employee device', async () => {
    render(<CaptureDevicesTab readOnly />);
    await flush();
    expect(button('Reset Device').matches(':disabled')).toBe(true);
  });

  it('lets a settings manager reset a registered device', async () => {
    render(<CaptureDevicesTab />);
    await flush();
    expect(button('Reset Device').matches(':disabled')).toBe(false);
  });

  it('keeps the policy scope picker usable but disables changes', async () => {
    render(<PoliciesTab readOnly />);
    await flush();

    expect(triggerFor('department').getAttribute('aria-disabled')).not.toBe('true');
    await openDepartment();

    expect(button('Save Draft').disabled).toBe(true);
    expect(button('Review & Publish').disabled).toBe(true);
    expect(
      (document.getElementById('policy-override-lateArrival') as HTMLInputElement).disabled,
    ).toBe(true);
    // A section the department overrides is still view only.
    expect(triggerFor('from_start').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Inherited policy sections (ATT-09)', () => {
  it('disables the dropdowns of an inherited section, not of an overridden one', async () => {
    render(<PoliciesTab />);
    await flush();
    await openDepartment();

    // Working hours inherits from the company; late arrival is overridden.
    expect(triggerFor('shift_based').getAttribute('aria-disabled')).toBe('true');
    expect(triggerFor('from_start').getAttribute('aria-disabled')).not.toBe('true');
  });
});
