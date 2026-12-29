// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AttendanceMonthlyCalendar } from '../AttendanceMonthlyCalendar';
import type { EssAttendanceRecord } from '../../../api/essAttendanceApi';

const summary = { presentDays: 0, absentDays: 0, attendancePercent: 0 };

const record = (
  date: string,
  status: EssAttendanceRecord['status'],
  extra: Partial<EssAttendanceRecord> = {},
): EssAttendanceRecord => ({
  id: `att-${date}`,
  date,
  checkInTime: null,
  checkOutTime: null,
  status,
  workLocation: 'office',
  ...extra,
});

describe('AttendanceMonthlyCalendar — future months', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 29, 10, 0));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const december = new Date(2026, 11, 29);
  const january = new Date(2027, 0, 1);

  const render = (props: Partial<ComponentProps<typeof AttendanceMonthlyCalendar>> = {}) =>
    act(() =>
      root.render(
        <AttendanceMonthlyCalendar initialDate={december} summary={summary} {...props} />,
      ),
    );
  const nextButton = () =>
    container.querySelector<HTMLButtonElement>('button[aria-label="Next Month"]')!;
  const day = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) =>
      b.getAttribute('aria-label')?.startsWith(`${label},`),
    )!;

  it.each([
    ['default', 'January 2027'],
    ['compact', 'Jan 2027'],
  ] as const)('opens January from the current December (%s variant)', (variant, title) => {
    const onMonthChange = vi.fn();
    const onSelectDate = vi.fn();
    render({ variant, onMonthChange, onSelectDate });

    expect(nextButton().disabled).toBe(false);
    act(() => nextButton().click());

    expect(container.textContent).toContain(title);
    const opened = onMonthChange.mock.calls[0]![0] as Date;
    expect([opened.getFullYear(), opened.getMonth()]).toEqual([2027, 0]);
    expect(onSelectDate).toHaveBeenCalledWith('2027-01-01');

    act(() => nextButton().click());
    expect(container.textContent).toContain(variant === 'compact' ? 'Feb 2027' : 'February 2027');
  });

  it.each(['default', 'compact'] as const)(
    'keeps Next Month disabled while loading (%s variant)',
    (variant) => {
      render({ variant, loading: true });
      expect(nextButton().disabled).toBe(true);
    },
  );

  it.each(['default', 'compact'] as const)(
    'never shows a future day as absent, late or missing a punch (%s variant)',
    (variant) => {
      render({
        variant,
        initialDate: january,
        selectedDateStr: '2027-01-04',
        history: [
          record('2027-01-04', 'absent'),
          record('2027-01-05', 'present', { isLate: true }),
          record('2027-01-06', 'incomplete', { isMissingPunch: true }),
          record('2027-01-07', 'on_leave'),
        ],
      });

      for (const label of ['January 4', 'January 5', 'January 6']) {
        expect(day(label).getAttribute('aria-label')).toBe(`${label}, Scheduled.`);
      }
      expect(day('January 7').getAttribute('aria-label')).toContain('Leave');
      expect(container.innerHTML).not.toMatch(/(tile|day)--(absent|late|missing-punch)/);
      expect(container.textContent).not.toContain('Mon, 04 Jan · Absent');
    },
  );

  it('shows holidays by name and the weekly offs the server resolved', () => {
    render({
      initialDate: january,
      selectedDateStr: '2027-01-26',
      workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      // Six-day week from the 11th: Saturday the 9th is off, Saturday the 16th is worked
      weeklyOffs: ['2027-01-09', '2027-01-10', '2027-01-17'],
      holidays: [{ date: '2027-01-26', name: 'Republic Day' }],
    });

    expect(day('January 26').getAttribute('aria-label')).toBe('January 26, Holiday, Republic Day.');
    expect(day('January 9').getAttribute('aria-label')).toContain('Weekly Off');
    expect(day('January 16').getAttribute('aria-label')).toBe('January 16, Scheduled.');
    expect(container.textContent).toContain('Holiday (Republic Day)');
  });

  it("follows the shift's working days for the selected day, not only Saturday and Sunday", () => {
    render({
      variant: 'compact',
      initialDate: january,
      selectedDateStr: '2027-01-08', // a Friday
      workingDays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
    });
    expect(container.textContent).toContain('08 Jan · Weekly Off');
  });
});
