// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { EssLeavePage } from '../EssLeavePage';

vi.mock('../../api/essLeaveApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/essLeaveApi')>()),
  essLeaveApi: new Proxy({}, { get: () => () => new Promise(() => undefined) }),
}));

const workspace: NonNullable<ComponentProps<typeof EssLeavePage>>['initialWorkspace'] = {
  policy: null,
  cycle: { start: '2026-01-01', end: '2026-12-31', label: '2026' },
  balances: [],
  requests: [],
  holidays: [],
  holidayCalendarMissing: false,
  optionalHolidayQuota: 0,
};

describe('My Leave opens a prefilled Apply form from a link', () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
  });

  it('opens the form when the link is followed while the page is already open', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    let go: NavigateFunction = () => undefined;
    function Capture() {
      go = useNavigate();
      return null;
    }
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/ess/leave']}>
          <Capture />
          <EssLeavePage initialWorkspace={workspace} initialApprovals={[]} />
        </MemoryRouter>,
      );
    });
    expect(document.body.textContent).not.toContain('Submit a new leave request.');

    await act(async () => {
      await go('/ess/leave?apply=1&from=2026-12-23&to=2026-12-23&type=sick');
    });

    expect(document.body.textContent).toContain('Submit a new leave request.');
  });
});
