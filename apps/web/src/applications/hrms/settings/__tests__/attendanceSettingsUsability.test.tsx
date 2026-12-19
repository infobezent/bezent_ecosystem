// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AttendancePolicy } from '../../attendance/types/attendance.types';

/**
 * Audit ATT-40: browser confirm dialogs, sweeps run without asking, fixed
 * "Active" badges, no Shifts or Overtime audit filter, and nothing kept you
 * from leaving a tab with unsaved changes. Audit ATT-33: the employee override
 * picker offered only the first 100 employees.
 */
const companyPolicy = {
  id: 'pol_company',
  policyName: 'Company Attendance Policy',
  scope: 'company',
  scopeId: null,
  status: 'published',
  version: 2,
  effectiveFrom: '2026-01-01',
  fullDayThresholdHours: '9.00',
  halfDayThresholdHours: '4.00',
  gracePeriodMinutes: 10,
} as unknown as AttendancePolicy;

const olderVersion = { ...companyPolicy, id: 'pol_company_v1', version: 1 } as AttendancePolicy;

const api = vi.hoisted(() => ({
  rollbackAttendancePolicyVersion: vi.fn(async () => ({})),
  triggerMissingPunchSweep: vi.fn(async () => ({ detectedCount: 0, alertCount: 0 })),
  fetchEmployees: vi.fn(async () => ({ data: [] })),
}));

vi.mock('../../attendance/api/attendanceApi', () => ({
  fetchAttendancePoliciesList: vi.fn(async () => [companyPolicy, olderVersion]),
  fetchEffectiveAttendancePolicy: vi.fn(async () => ({
    policy: companyPolicy,
    provenance: {},
    activeOverridesCount: 0,
    effectiveDate: '2026-01-01',
  })),
  createAttendancePolicy: vi.fn(),
  updateAttendancePolicyV1: vi.fn(),
  publishAttendancePolicy: vi.fn(),
  deleteAttendancePolicy: vi.fn(),
  fetchAttendancePolicyImpact: vi.fn(async () => null),
  recalculateAttendanceFromDate: vi.fn(),
  fetchSettingsAuditLogs: vi.fn(async () => ({ items: [], total: 0 })),
  fetchAttendanceJobStatus: vi.fn(async () => ({
    missingPunchSweep: {
      intervalMinutes: 30,
      lastRunAt: '2026-12-19T04:00:00.000Z',
      lastRunOk: true,
    },
    compOffExpiry: { intervalMinutes: 60, lastRunAt: null, lastRunOk: null },
  })),
  rollbackAttendancePolicyVersion: api.rollbackAttendancePolicyVersion,
  triggerMissingPunchSweep: api.triggerMissingPunchSweep,
}));
vi.mock('../../api/organizationMastersApi', () => ({
  fetchDepartments: vi.fn(async () => []),
}));
vi.mock('../../employees/api/employeesApi', () => ({
  fetchEmployees: api.fetchEmployees,
}));

const { AttendanceSettingsSection } = await import('../attendance/AttendanceSettingsSection');
const { PoliciesTab } = await import('../attendance/tabs/PoliciesTab');
const { GeneralTab } = await import('../attendance/tabs/GeneralTab');
const { AuditHistoryTab } = await import('../attendance/tabs/AuditHistoryTab');

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
});

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const flush = async () => {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  }
};

function render(ui: ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(ui));
}

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

const click = (el: Element | undefined) => {
  expect(el).toBeDefined();
  act(() => (el as HTMLElement).click());
};

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const selectWithOption = (value: string) =>
  [...document.querySelectorAll('select')].find((s) =>
    [...s.options].some((o) => o.value === value),
  ) as HTMLSelectElement;

const inputWithValue = (value: string) =>
  [...document.querySelectorAll('input')].find((i) => i.value === value) as HTMLInputElement;

const dialogText = () =>
  [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent).join(' ');

describe('Unsaved changes (ATT-40)', () => {
  it('asks before leaving a tab with unsaved changes, not after a scope change', async () => {
    render(<AttendanceSettingsSection initialTab="policies" />);
    await flush();

    // The scope picker only changes what is shown.
    choose(selectWithOption('department'), 'department');
    await flush();
    choose(selectWithOption('company'), 'company');
    await flush();
    click([...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Audit'));
    expect(dialogText()).not.toContain('Leave without saving?');

    click([...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Policies'));
    await flush();
    typeInto(inputWithValue('Company Attendance Policy'), 'Renamed policy');
    click([...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'General'));

    expect(dialogText()).toContain('Leave without saving?');
    click(button('Cancel'));
    expect(inputWithValue('Renamed policy')).toBeDefined();
  });
});

describe('Confirmations (ATT-40)', () => {
  it('asks in a dialog before restoring an older policy version', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<PoliciesTab />);
    await flush();
    const heading = [...document.querySelectorAll('*')].find(
      (e) => e.children.length === 0 && e.textContent === '6. Policy Assignment & Overrides',
    )!;
    click(heading.parentElement!.parentElement!.querySelector(':scope > button')!);

    // The active version (v2) cannot be restored; v1 can.
    click(
      [...document.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Restore' && !b.disabled,
      ),
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(api.rollbackAttendancePolicyVersion).not.toHaveBeenCalled();
    expect(dialogText()).toContain('Roll back this policy?');

    click(button('Roll back to v1'));
    await flush();
    expect(api.rollbackAttendancePolicyVersion).toHaveBeenCalledWith('pol_company_v1');
  });

  it('shows the sweep status and asks before running it', async () => {
    render(<GeneralTab initialSettings={{ timezone: 'UTC' }} />);
    await flush();

    expect(document.body.textContent).toContain('Last run');
    expect(document.body.textContent).toContain('every 30 minutes');
    expect(document.body.textContent).not.toContain('Active (Periodic Daemon)');

    click(button('Run Sweep Now'));
    expect(api.triggerMissingPunchSweep).not.toHaveBeenCalled();
    click(button('Run Sweep'));
    await flush();
    expect(api.triggerMissingPunchSweep).toHaveBeenCalledTimes(1);
  });
});

describe('Audit filters (ATT-40)', () => {
  it('offers Shifts and Overtime filters', () => {
    const html = renderToStaticMarkup(<AuditHistoryTab />);
    expect(html).toContain('value="shifts"');
    expect(html).toContain('value="overtime_compoff"');
  });
});

describe('Employee override picker (ATT-33)', () => {
  it('searches employees on the server', async () => {
    render(<PoliciesTab />);
    await flush();
    choose(selectWithOption('employee'), 'employee');
    await flush();

    typeInto(
      document.querySelector('input[aria-label="Search employees"]') as HTMLInputElement,
      'Priya',
    );
    await act(async () => new Promise((r) => setTimeout(r, 350)));

    expect(api.fetchEmployees).toHaveBeenLastCalledWith({ search: 'Priya', pageSize: 50 });
  });
});
