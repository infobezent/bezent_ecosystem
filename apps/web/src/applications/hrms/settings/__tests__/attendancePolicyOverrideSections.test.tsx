// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AttendancePolicy } from '../../attendance/types/attendance.types';

/**
 * Audit ATT-09: a department override saved every policy field, so a
 * department that only needed a longer grace period stopped following the
 * company for everything else.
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
} as unknown as AttendancePolicy;

const departmentDraft = {
  ...companyPolicy,
  id: 'pol_dept_ops',
  policyName: 'Operations Attendance Policy',
  scope: 'department',
  scopeId: 'dept_ops',
  status: 'draft',
  // Stored defaults for fields the override does not set
  fullDayThresholdHours: '6.00',
  gracePeriodMinutes: 30,
  overriddenFields: ['enableLateTracking', 'gracePeriodMinutes'],
} as unknown as AttendancePolicy;

const api = vi.hoisted(() => ({
  updateAttendancePolicyV1: vi.fn(async () => ({})),
  fetchEffectiveAttendancePolicy: vi.fn(),
}));

vi.mock('../../attendance/api/attendanceApi', () => ({
  fetchAttendancePoliciesList: vi.fn(async () => [companyPolicy, departmentDraft]),
  createAttendancePolicy: vi.fn(),
  publishAttendancePolicy: vi.fn(),
  rollbackAttendancePolicyVersion: vi.fn(),
  deleteAttendancePolicy: vi.fn(),
  fetchAttendancePolicyImpact: vi.fn(async () => null),
  recalculateAttendanceFromDate: vi.fn(),
  ...api,
}));
vi.mock('../../api/organizationMastersApi', () => ({
  fetchDepartments: vi.fn(async () => [{ id: 'dept_ops', name: 'Operations' }]),
}));
vi.mock('../../employees/api/employeesApi', () => ({
  fetchEmployees: vi.fn(async () => ({ data: [] })),
}));

const { PoliciesTab } = await import('../attendance/tabs/PoliciesTab');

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
});

const flush = async () => {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  }
};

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

const savedPayload = () =>
  (
    api.updateAttendancePolicyV1.mock.calls.at(-1) as unknown as [string, Record<string, unknown>]
  )[1];

async function openDepartmentOverride() {
  api.fetchEffectiveAttendancePolicy.mockImplementation(
    async (params?: { departmentId?: string; inherited?: boolean }) => ({
      policy: companyPolicy,
      provenance: { fullDayThresholdHours: 'company', gracePeriodMinutes: 'company' },
      activeOverridesCount: params?.inherited ? 0 : 1,
      effectiveDate: '2026-01-01',
    }),
  );
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(<PoliciesTab />));
  await flush();
  choose(selectWithOption('department'), 'department');
  await flush();
  choose(selectWithOption('dept_ops'), 'dept_ops');
  await flush();
}

describe('Policy override sections (ATT-09)', () => {
  it('shows inherited sections read-only with the inherited values', async () => {
    await openDepartmentOverride();

    expect(api.fetchEffectiveAttendancePolicy).toHaveBeenCalledWith(
      expect.objectContaining({ departmentId: 'dept_ops', inherited: true }),
    );
    const lateSwitch = document.getElementById('policy-override-lateArrival') as HTMLInputElement;
    const hoursSwitch = document.getElementById('policy-override-workingHours') as HTMLInputElement;
    expect(lateSwitch.checked).toBe(true);
    expect(hoursSwitch.checked).toBe(false);
    expect(document.body.textContent).toContain('Inherited from Company');

    const inputs = [...document.querySelectorAll('input')].map((i) => i.value);
    expect(inputs).toContain('9.00');
    expect(inputs).not.toContain('6.00');
    const hoursFieldset = [...document.querySelectorAll('fieldset')].find((f) =>
      [...f.querySelectorAll('input')].some((i) => i.value === '9.00'),
    )!;
    expect(hoursFieldset.disabled).toBe(true);
  });

  it('saves only the sections switched on', async () => {
    await openDepartmentOverride();

    const save = () =>
      act(async () =>
        [...document.querySelectorAll('button')]
          .find((b) => b.textContent?.includes('Save Draft'))!
          .click(),
      );

    await save();
    expect(savedPayload().overriddenFields).toEqual([
      'enableLateTracking',
      'gracePeriodMinutes',
      'classificationRules.lateArrivalConfig',
    ]);

    act(() => document.getElementById('policy-override-workingHours')!.click());
    await save();
    expect(savedPayload().overriddenFields).toEqual(
      expect.arrayContaining(['fullDayThresholdHours', 'gracePeriodMinutes']),
    );
  });
});
