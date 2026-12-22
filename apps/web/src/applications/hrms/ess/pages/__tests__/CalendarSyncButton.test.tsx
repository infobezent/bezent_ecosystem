// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CalendarSyncButton } from '../../components/leave/CalendarSyncButton';

vi.mock('../../api/essLeaveApi', () => ({
  essLeaveApi: {
    getCalendarSubscription: () => Promise.resolve({ path: '/calendar/feed.ics?token=abc' }),
  },
}));

describe('Sync calendar', () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
  });

  it('shows the link to copy by hand when the browser will not copy it', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('blocked')) },
    });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => root!.render(<CalendarSyncButton />));

    await act(async () => document.querySelector('button')!.click());

    const link = document.querySelector('input');
    expect(link?.value).toContain('/calendar/feed.ics?token=abc');
  });
});
