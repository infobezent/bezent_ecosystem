// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LeaveRequestChatCard, type LeaveRequestChatCardProps } from '../LeaveRequestChatCard';

const api = vi.hoisted(() => ({ getLeave: vi.fn(), previewLeave: vi.fn(), applyLeave: vi.fn() }));

vi.mock('../../../api/essLeaveApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/essLeaveApi')>()),
  essLeaveApi: api,
}));

const type = (leaveTypeId: string, leaveTypeName: string) => ({
  leaveTypeId,
  leaveTypeName,
  allowHalfDay: true,
});
const preview = {
  totalDays: 1,
  isTracked: true,
  availableDays: 7,
  negativeAllowance: 0,
  documentRequired: false,
  payrollImpact: 'paid',
  warnings: [],
};

const onNavigate = vi.fn();
let host: HTMLDivElement;
let root: Root;

const submitButton = () =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Submit'))!;

async function show(props: Partial<LeaveRequestChatCardProps> = {}) {
  await act(async () => {
    root.render(
      <LeaveRequestChatCard
        from="2026-12-30"
        to="2026-12-30"
        typeHint="sick"
        onNavigate={onNavigate}
        {...props}
      />,
    );
  });
}

async function giveReason(text: string) {
  const field = host.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getLeave.mockResolvedValue({
    balances: [type('cl', 'Casual Leave'), type('sl', 'Sick Leave')],
  });
  api.previewLeave.mockResolvedValue(preview);
  api.applyLeave.mockResolvedValue({ id: 'r1', totalDays: '1.00', status: 'pending' });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('leave request card in BEZENT AI', () => {
  it('checks the named type and dates, but sends nothing by itself', async () => {
    await show({ session: 'second_half' });

    expect(api.previewLeave).toHaveBeenCalledWith({
      leaveTypeId: 'sl',
      startDate: '2026-12-30',
      endDate: '2026-12-30',
      session: 'second_half',
    });
    expect(host.textContent).toContain('6 days left after this');
    expect(submitButton().disabled).toBe(true);
    await giveReason('Fever');
    expect(submitButton().disabled).toBe(false);
    expect(api.applyLeave).not.toHaveBeenCalled();
  });

  it('submits once on a double click and says it is waiting', async () => {
    const changed = vi.fn();
    window.addEventListener('bezent:ess-leave-changed', changed);
    await show();
    await giveReason(' Fever ');
    const button = submitButton();
    await act(async () => {
      button.click();
      button.click();
    });
    window.removeEventListener('bezent:ess-leave-changed', changed);

    expect(api.applyLeave).toHaveBeenCalledTimes(1);
    expect(api.applyLeave).toHaveBeenCalledWith({
      leaveTypeId: 'sl',
      startDate: '2026-12-30',
      endDate: '2026-12-30',
      reason: 'Fever',
      session: null,
    });
    expect(host.textContent).toContain('waiting for approval');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('asks for a type when none was named', async () => {
    await show({ typeHint: undefined });
    expect(api.previewLeave).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(true);
  });

  it.each([
    [{ totalDays: 8 }, 'do not have enough leave'],
    [{ documentRequired: true }, 'needs a document'],
  ])('sends the person to the full form for %o', async (over, text) => {
    api.previewLeave.mockResolvedValue({ ...preview, ...over });
    await show();
    await giveReason('Fever');
    expect(host.textContent).toContain(text);
    expect(submitButton().disabled).toBe(true);
  });

  it('opens the full form with what is chosen now', async () => {
    await show();
    await act(async () =>
      [...host.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Open full form'))!
        .click(),
    );
    expect(onNavigate).toHaveBeenCalledWith(
      '/ess/leave?apply=1&from=2026-12-30&to=2026-12-30&type=sick+leave',
    );
  });

  it('shows why the server refused and keeps the form', async () => {
    api.applyLeave.mockRejectedValue(new Error('Leave request overlaps with an existing leave'));
    await show();
    await giveReason('Fever');
    await act(async () => submitButton().click());
    expect(host.textContent).toContain('overlaps with an existing leave');
    expect(submitButton().disabled).toBe(false);
  });
});
