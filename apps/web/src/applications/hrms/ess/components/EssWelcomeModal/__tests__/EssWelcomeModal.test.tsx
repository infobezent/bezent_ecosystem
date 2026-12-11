import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  EssWelcomeModal,
  formatWelcomeDate,
  getHourMinuteInWelcomeTimezone,
  getLocalCalendarDateKey,
  getWelcomeStorageKey,
  hasSeenWelcomeToday,
  markWelcomeSeenToday,
  resolveWelcomeGreeting,
  resolveWelcomeTimezone,
} from '../EssWelcomeModal';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('EssWelcomeModal', () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(
      <EssWelcomeModal isOpen={false} firstName="Aarav" onClose={() => {}} />,
    );
    expect(html).toBe('');
  });

  it('renders compact welcome popup with dynamic greeting, employee first name, date, shift & briefing strip, and close button', () => {
    const morningUtc = new Date('2026-12-01T04:30:00Z'); // 10:00 IST
    const html = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="Aarav"
        timezone="Asia/Kolkata"
        shift={{
          name: 'General Shift',
          startTime: '09:00',
          endTime: '18:00',
          requiredHours: 8,
          graceMinutes: 15,
          breakAllowanceMinutes: 60,
        }}
        pendingActionsCount={2}
        now={morningUtc}
        onClose={() => {}}
      />,
    );

    expect(html).toContain('ess-welcome-modal');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Good Morning, Aarav!');
    expect(html).toContain('A fresh start. A new opportunity. Make today count.');
    expect(html).toContain('data-period="morning"');
    expect(html).toContain('General Shift · 09:00 AM – 06:00 PM');
    expect(html).toContain('2 pending actions');
    expect(html).not.toContain('Get Started');
    expect(html).toContain('aria-label="Close dialog"');
    expect(html).toContain('ess-welcome-hero-svg--morning');
    expect(html).toContain('ess-welcome-modal__date-pill');
  });

  it('shows Flexible Schedule and All caught up when shift and pending actions are absent', () => {
    const html = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="Aarav"
        timezone="UTC"
        now={new Date('2026-12-01T09:00:00Z')}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('Flexible Schedule');
    expect(html).toContain('All caught up');
  });

  it('renders Good Afternoon, Good Evening, and Welcome Back for their respective time windows', () => {
    // 14:30 UTC -> 14:30 in UTC
    const afternoonHtml = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="Maya"
        timezone="UTC"
        now={new Date('2026-12-01T14:30:00Z')}
        onClose={() => {}}
      />,
    );
    expect(afternoonHtml).toContain('Good Afternoon, Maya!');
    expect(afternoonHtml).toContain('data-period="afternoon"');

    // 19:15 UTC -> 19:15 in UTC
    const eveningHtml = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="Maya"
        timezone="UTC"
        now={new Date('2026-12-01T19:15:00Z')}
        onClose={() => {}}
      />,
    );
    expect(eveningHtml).toContain('Good Evening, Maya!');
    expect(eveningHtml).toContain('data-period="evening"');

    // 22:30 UTC -> 22:30 in UTC
    const nightHtml = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="Maya"
        timezone="UTC"
        now={new Date('2026-12-01T22:30:00Z')}
        onClose={() => {}}
      />,
    );
    expect(nightHtml).toContain('Welcome Back, Maya!');
    expect(nightHtml).toContain('data-period="night"');
  });

  it('handles exact boundary hours and midnight correctly', () => {
    expect(resolveWelcomeGreeting(new Date('2026-12-01T05:00:00Z'), 'UTC').greeting).toBe(
      'Good Morning',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T11:59:00Z'), 'UTC').greeting).toBe(
      'Good Morning',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T12:00:00Z'), 'UTC').greeting).toBe(
      'Good Afternoon',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T16:59:00Z'), 'UTC').greeting).toBe(
      'Good Afternoon',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T17:00:00Z'), 'UTC').greeting).toBe(
      'Good Evening',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T20:59:00Z'), 'UTC').greeting).toBe(
      'Good Evening',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-01T21:00:00Z'), 'UTC').greeting).toBe(
      'Welcome Back',
    );
    // Midnight (00:00)
    expect(getHourMinuteInWelcomeTimezone(new Date('2026-12-02T00:00:00Z'), 'UTC').hour).toBe(0);
    expect(resolveWelcomeGreeting(new Date('2026-12-02T00:00:00Z'), 'UTC').greeting).toBe(
      'Welcome Back',
    );
    expect(resolveWelcomeGreeting(new Date('2026-12-02T04:59:00Z'), 'UTC').greeting).toBe(
      'Welcome Back',
    );
  });

  it('updates greeting dynamically across timezones at the same UTC instant', () => {
    // 2026-12-01T13:00:00Z -> 18:30 in Asia/Kolkata (Evening), 08:00 in America/New_York (Morning)
    const instant = new Date('2026-12-01T13:00:00Z');
    expect(resolveWelcomeGreeting(instant, 'Asia/Kolkata').greeting).toBe('Good Evening');
    expect(resolveWelcomeGreeting(instant, 'America/New_York').greeting).toBe('Good Morning');
  });

  it('falls back gracefully when firstName is blank', () => {
    const html = renderToStaticMarkup(
      <EssWelcomeModal
        isOpen={true}
        firstName="   "
        timezone="UTC"
        now={new Date('2026-12-01T09:00:00Z')}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('Good Morning, there!');
  });

  it('resolves IST shorthand and ignores invalid timezones', () => {
    expect(resolveWelcomeTimezone('IST')).toBe('Asia/Kolkata');
    expect(resolveWelcomeTimezone('America/New_York')).toBe('America/New_York');
    expect(resolveWelcomeTimezone('Invalid/Zone')).toBeUndefined();
    expect(resolveWelcomeTimezone('')).toBeUndefined();
  });

  it('computes calendar date key in the employee local timezone rather than UTC', () => {
    // 2026-12-01T20:00:00Z is already 2026-12-02 in Asia/Kolkata (+05:30)
    // and still 2026-12-01 in America/New_York (-05:00)
    const instant = new Date('2026-12-01T20:00:00Z');
    expect(getLocalCalendarDateKey(instant, 'Asia/Kolkata')).toBe('2026-12-02');
    expect(getLocalCalendarDateKey(instant, 'America/New_York')).toBe('2026-12-01');
  });

  it('formats welcome date in the requested timezone', () => {
    const instant = new Date('2026-12-01T20:00:00Z');
    const kolkataDate = formatWelcomeDate(instant, 'Asia/Kolkata');
    const nyDate = formatWelcomeDate(instant, 'America/New_York');
    expect(kolkataDate).toContain('2026');
    expect(nyDate).toContain('2026');
    expect(kolkataDate).not.toBe(nyDate);
  });

  it('persists seen state per employee per calendar day and resets on next day', () => {
    const emp1 = 'emp-101';
    const emp2 = 'emp-202';
    const day1 = '2026-12-01';
    const day2 = '2026-12-02';

    expect(hasSeenWelcomeToday(emp1, day1)).toBe(false);
    expect(hasSeenWelcomeToday(emp2, day1)).toBe(false);

    markWelcomeSeenToday(emp1, day1);

    // Same employee on same day -> already seen
    expect(hasSeenWelcomeToday(emp1, day1)).toBe(true);
    // Different employee on same day -> still unseen
    expect(hasSeenWelcomeToday(emp2, day1)).toBe(false);
    // Same employee on next calendar day -> unseen again
    expect(hasSeenWelcomeToday(emp1, day2)).toBe(false);

    expect(window.localStorage.getItem(getWelcomeStorageKey(emp1))).toBe(day1);
  });
});
