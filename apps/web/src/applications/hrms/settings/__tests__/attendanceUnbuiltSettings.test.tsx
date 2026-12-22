// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { AttendancePolicy } from '../../attendance/types/attendance.types';

/**
 * Audit ATT-24, ATT-25, ATT-26, ATT-36 and ATT-38: settings that nothing
 * applies were offered as working options, and one was named for a rule it
 * does not enforce. Hidden settings keep their stored values.
 */
const policy = {
  id: 'pol_company',
  policyName: 'Company Attendance Policy',
  scope: 'company',
  status: 'published',
  version: 1,
  effectiveFrom: '2026-01-01',
  classificationRules: {
    workingHoursConfig: {
      workingHoursMode: 'shift_based',
      shiftAssignmentMode: 'auto_detect_punch',
    },
  },
} as unknown as AttendancePolicy;

const api = vi.hoisted(() => ({
  updateShiftRosterSettings: vi.fn(async () => ({})),
}));

vi.mock('../../attendance/api/attendanceApi', () => ({
  // Policies tab
  fetchAttendancePoliciesList: vi.fn(async () => [policy]),
  fetchEffectiveAttendancePolicy: vi.fn(async () => ({ policy, provenance: {} })),
  // Shifts tab
  fetchShiftRosterSettings: vi.fn(async () => ({
    shifts: [],
    autoShiftAllocation: {
      enabled: false,
      matchingWindowMinutes: 45,
      fallbackShiftId: 'shift_x',
      allowOvernightSpanning: false,
    },
    shiftSwapRules: { allowEmployeeRequests: false, cutoffHours: 48, requireManagerApproval: true },
  })),
  // Payroll & Locking tab
  fetchPayrollSettings: vi.fn(async () => ({ requireApprovalBeforeLock: true })),
  fetchAttendancePeriods: vi.fn(async () => []),
  fetchPayrollHandoverBatches: vi.fn(async () => []),
  ...api,
}));
vi.mock('../../api/organizationMastersApi', () => ({ fetchDepartments: vi.fn(async () => []) }));
vi.mock('../../employees/api/employeesApi', () => ({
  fetchEmployees: vi.fn(async () => ({ data: [] })),
}));

const { GeneralTab } = await import('../attendance/tabs/GeneralTab');
const { PoliciesTab } = await import('../attendance/tabs/PoliciesTab');
const { ShiftsTab } = await import('../attendance/tabs/ShiftsTab');
const { PayrollLockingTab } = await import('../attendance/tabs/PayrollLockingTab');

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

async function render(element: React.ReactElement) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(element));
  for (let i = 0; i < 4; i += 1) {
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  }
  return host;
}

const optionValues = (host: HTMLElement) =>
  [...host.querySelectorAll('option')].map((o) => o.value);

describe('Settings that are not built yet', () => {
  it('General: processing is shown as automatic and attachments are not offered', async () => {
    const host = await render(
      <GeneralTab
        initialSettings={{
          timezone: 'UTC',
          processingMode: 'manual',
          manualEntryAllowed: true,
          manualEntryConfig: {
            allowedRoles: ['hr'],
            allowedMethods: ['actual_times'],
            approvalMode: 'approval_required',
            requireReason: true,
            requireAttachment: true,
          },
          alertSettings: {
            events: {},
            timing: { digestFrequency: 'daily' },
            escalation: { enabled: false },
          },
        }}
      />,
    );

    expect(host.querySelector('[aria-label="Processing Mode"]')).toBeNull();
    expect(optionValues(host)).not.toContain('daily_batch');
    expect(host.textContent).toContain('Manual and daily batch processing are not available yet');
    expect(host.querySelector('#manual-require-attachment')).toBeNull();
    expect(host.textContent).toContain('Files cannot be attached to manual entries yet');
  });

  it('Policies: no auto-shift allocation option, and regularization points to its tab', async () => {
    const host = await render(<PoliciesTab />);

    expect(optionValues(host)).not.toContain('auto_detect_punch');
    expect(host.textContent).toContain(
      'Automatic shift matching by punch time is not available yet',
    );

    const assignmentCard = [...host.querySelectorAll('.bezent-card, [class*="card"]')].find((c) =>
      c.textContent?.includes('6. Policy Assignment & Overrides'),
    )!;
    const expand = [...assignmentCard.querySelectorAll('button')].find(
      (b) => b.textContent === '▼',
    )!;
    act(() => expand.click());

    expect(host.textContent).toContain('are set in the Regularization tab');
    expect(host.textContent).not.toContain('Regularization Allowed');
  });

  it('Shifts: allocation and swap rules are hidden but saved unchanged', async () => {
    // The tab links to the Shifts page, so it needs a router.
    const host = await render(
      <MemoryRouter>
        <ShiftsTab />
      </MemoryRouter>,
    );

    expect(host.textContent).not.toContain('Enable Dynamic Auto-Shift Allocation');
    expect(host.textContent).not.toContain('Allow Employee Shift Swap Requests');
    expect(host.textContent).not.toContain('Auto-Assignment');
    expect(host.textContent).toContain('not available yet');

    await act(async () =>
      [...host.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Save Shift & Roster Settings'))!
        .click(),
    );
    expect(api.updateShiftRosterSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        autoShiftAllocation: expect.objectContaining({ enabled: false, matchingWindowMinutes: 45 }),
        shiftSwapRules: expect.objectContaining({ allowEmployeeRequests: false, cutoffHours: 48 }),
      }),
    );
  });

  it('Payroll & Locking: the lock rule is named for what it checks', async () => {
    const host = await render(<PayrollLockingTab />);

    expect(host.textContent).toContain('Require Reviewed Monthly Summaries Before Lock');
    expect(host.textContent).not.toContain('Dual HR Sign-Off');
  });
});
