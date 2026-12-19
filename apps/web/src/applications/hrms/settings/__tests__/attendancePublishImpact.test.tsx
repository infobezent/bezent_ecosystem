// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type {
  AttendancePolicy,
  AttendancePolicyImpact,
} from '../../attendance/types/attendance.types';

/**
 * Audit ATT-11/21: the publish dialog said nothing about recorded days or
 * locked payroll months, and nothing offered to recalculate after publishing.
 */
const api = vi.hoisted(() => ({
  fetchAttendancePolicyImpact: vi.fn(),
  recalculateAttendanceFromDate: vi.fn(),
  createAttendancePolicy: vi.fn(),
  publishAttendancePolicy: vi.fn(),
}));

const policy = {
  id: 'pol_company',
  policyName: 'Company Attendance Policy',
  scope: 'company',
  status: 'published',
  version: 1,
  effectiveFrom: '2026-01-01',
} as unknown as AttendancePolicy;

vi.mock('../../attendance/api/attendanceApi', () => ({
  fetchAttendancePoliciesList: vi.fn(async () => [policy]),
  fetchEffectiveAttendancePolicy: vi.fn(async () => ({ policy, sources: {} })),
  updateAttendancePolicyV1: vi.fn(),
  rollbackAttendancePolicyVersion: vi.fn(),
  deleteAttendancePolicy: vi.fn(),
  ...api,
}));
vi.mock('../../api/organizationMastersApi', () => ({ fetchDepartments: vi.fn(async () => []) }));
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

const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

function button(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes(label),
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found as HTMLButtonElement;
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function openPublishDialog(impact: AttendancePolicyImpact) {
  api.fetchAttendancePolicyImpact.mockResolvedValue(impact);
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(<PoliciesTab />));
  await flush();
  await flush();
  act(() => button('Review & Publish').click());
  await flush();
}

const impactBase: AttendancePolicyImpact = {
  scope: 'company',
  scopeId: null,
  effectiveFrom: '2026-12-01',
  today: '2026-12-19',
  isBackDated: true,
  employeeCount: 12,
  recordedDays: 40,
  lockedDays: 0,
  correctedDays: 2,
  recalculableDays: 38,
  lockedPeriod: null,
};

describe('Policy publish impact (ATT-11/21)', () => {
  it('blocks publishing into a locked payroll period and says why', async () => {
    await openPublishDialog({
      ...impactBase,
      effectiveFrom: '2026-11-15',
      lockedPeriod: { startDate: '2026-11-01', endDate: '2026-11-30' },
    });

    expect(document.body.textContent).toContain(
      'Payroll period 2026-11-01 to 2026-11-30 is locked',
    );
    expect(button('Confirm & Publish Policy').disabled).toBe(true);
  });

  it('warns about a back-dated version, then offers to recalculate in batches', async () => {
    api.createAttendancePolicy.mockResolvedValue({ ...policy, id: 'pol_draft', status: 'draft' });
    api.publishAttendancePolicy.mockResolvedValue({
      ...policy,
      id: 'pol_draft',
      version: 2,
      effectiveFrom: '2026-12-01',
    });
    api.recalculateAttendanceFromDate
      .mockResolvedValueOnce({
        recalculated: 200,
        skippedLocked: 0,
        skippedCorrected: 1,
        failed: [],
        remaining: 10,
        next: { date: '2026-12-09', employeeId: 'emp_x' },
      })
      .mockResolvedValueOnce({
        recalculated: 9,
        skippedLocked: 0,
        skippedCorrected: 1,
        failed: [],
        remaining: 0,
        next: null,
      });

    await openPublishDialog(impactBase);
    expect(document.body.textContent).toContain('This date is in the past. 40 recorded days');

    const reason = document.querySelector<HTMLInputElement>(
      'input[placeholder^="e.g. Q4 Updated Working Hours"]',
    )!;
    act(() => typeInto(reason, 'Shorter full day from December'));
    await act(async () => button('Confirm & Publish Policy').click());
    await flush();

    expect(document.body.textContent).toContain('Recalculate recorded days?');
    await act(async () => button('Recalculate from 2026-12-01').click());
    await flush();

    expect(api.recalculateAttendanceFromDate).toHaveBeenCalledTimes(2);
    expect(api.recalculateAttendanceFromDate.mock.calls[1]![0]).toMatchObject({
      scope: 'company',
      effectiveFrom: '2026-12-01',
      after: { date: '2026-12-09', employeeId: 'emp_x' },
    });
    expect(document.body.textContent).not.toContain('Recalculate recorded days?');
  });
});
