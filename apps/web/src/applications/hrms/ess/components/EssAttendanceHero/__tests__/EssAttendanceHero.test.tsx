import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EssAttendanceHero } from '../EssAttendanceHero';
import { resolveTimeOfDayPeriod, getGreetingForPeriod } from '../TimeOfDayIcon';

describe('EssAttendanceHero Component', () => {
  const mockEmployee = {
    firstName: 'Priya',
    lastName: 'Sharma',
    gender: 'female' as const,
    designationTitle: 'Lead Product Designer',
    departmentName: 'Design & Experience',
    employeeNumber: 'EMP-1042',
    locationName: 'Bengaluru',
    employmentStatus: 'ACTIVE',
  };

  const defaultProps = {
    employee: mockEmployee,
    attendance: {
      date: '2026-10-17',
      checkInTime: null,
      checkOutTime: null,
      workedMinutes: 0,
      breakMinutes: 0,
      isOnBreak: false,
      status: 'not_checked_in',
      shift: null,
      workLocation: 'Office',
    },
    briefing: {
      pendingActionsCount: 2,
      actionsSummary: '2 approvals pending your review',
    },
    timezone: 'IST',
    canCheckIn: true,
    canCheckOut: false,
    checkOutDisabledReason: 'Check in first to record attendance',
    onCheckIn: vi.fn(),
    onCheckOut: vi.fn(),
    onStartBreak: vi.fn(),
    onEndBreak: vi.fn(),
    onViewActionsClick: vi.fn(),
  };

  it('renders employee greeting, initials avatar and profile meta', () => {
    const html = renderToStaticMarkup(<EssAttendanceHero {...defaultProps} />);
    expect(html).toContain('PS');
    expect(html).toContain('Priya');
    expect(html).toContain('EMP-1042');
    expect(html).toContain('Lead Product Designer');
    expect(html).toContain('Design &amp; Experience');
  });

  it('renders Check in primary button, Not started, and hides break/check-out when not checked in', () => {
    const html = renderToStaticMarkup(<EssAttendanceHero {...defaultProps} />);
    expect(html).toContain('id="dashboard-check-in-btn"');
    expect(html).not.toContain('id="dashboard-check-out-btn"');
    expect(html).not.toContain('id="dashboard-break-btn"');
    expect(html).toContain('Not started');
    expect(html).toContain('Not checked in · Office');
  });

  it('renders unassigned shift cleanly without fallback hours', () => {
    const html = renderToStaticMarkup(<EssAttendanceHero {...defaultProps} />);
    expect(html).toContain('Unassigned · No scheduled shift');
    expect(html).not.toContain('09:00–18:00');
  });

  it('renders assigned shift name and hours when scheduled', () => {
    const props = {
      ...defaultProps,
      attendance: {
        ...defaultProps.attendance,
        shift: {
          name: 'Morning Shift',
          startTime: '08:00',
          endTime: '17:00',
          requiredHours: 8,
          graceMinutes: 15,
          breakAllowanceMinutes: 60,
          isAssigned: true,
        },
      },
    };
    const html = renderToStaticMarkup(<EssAttendanceHero {...props} />);
    expect(html).toContain('08:00');
    expect(html).toContain('Morning Shift');
    expect(html).toContain('17:00');
  });

  it('renders WORKING state with worked time, Check out, and Start break', () => {
    const props = {
      ...defaultProps,
      attendance: {
        ...defaultProps.attendance,
        checkInTime: '09:15',
        checkOutTime: null,
        workedMinutes: 135,
        breakMinutes: 0,
        status: 'working',
        isOnBreak: false,
      },
      canCheckIn: false,
      canCheckOut: true,
    };
    const html = renderToStaticMarkup(<EssAttendanceHero {...props} />);
    expect(html).toContain('09:15 AM');
    expect(html).toContain('Working · Office');
    expect(html).toContain('worked today');
    expect(html).not.toContain('id="dashboard-check-in-btn"');
    expect(html).toContain('id="dashboard-check-out-btn"');
    expect(html).toContain('id="dashboard-break-btn"');
    expect(html).toContain('Start break');
  });

  it('renders ON_BREAK state with End break button, break panel, and hides Check out', () => {
    const props = {
      ...defaultProps,
      attendance: {
        ...defaultProps.attendance,
        checkInTime: '09:00',
        checkOutTime: null,
        workedMinutes: 180,
        breakMinutes: 15,
        status: 'on_break',
        isOnBreak: true,
        currentBreakType: 'Lunch',
        currentBreakStartTime: '13:00',
      },
      canCheckIn: false,
      canCheckOut: false,
      checkOutDisabledReason: 'Please end your break before checking out',
    };
    const html = renderToStaticMarkup(<EssAttendanceHero {...props} />);
    expect(html).toContain('ess-hero-status-panel--break');
    expect(html).toContain('End break');
    expect(html).not.toContain('id="dashboard-check-out-btn"');
    expect(html).toContain('Worked so far');
    expect(html).toContain('Checked in');
    expect(html).toContain('15m break');
  });

  it('renders CHECKED_OUT state with Shift complete and hides action buttons', () => {
    const props = {
      ...defaultProps,
      attendance: {
        ...defaultProps.attendance,
        checkInTime: '09:00',
        checkOutTime: '18:15',
        workedMinutes: 555,
        breakMinutes: 45,
        status: 'checked_out',
        isOnBreak: false,
      },
      canCheckIn: false,
      canCheckOut: false,
    };
    const html = renderToStaticMarkup(<EssAttendanceHero {...props} />);
    expect(html).toContain('Shift complete');
    expect(html).toContain('total worked');
    expect(html).not.toContain('id="dashboard-check-in-btn"');
    expect(html).not.toContain('id="dashboard-check-out-btn"');
    expect(html).not.toContain('id="dashboard-break-btn"');
  });

  it('renders daily briefing chips and Review all link when items are pending', () => {
    const html = renderToStaticMarkup(<EssAttendanceHero {...defaultProps} />);
    expect(html).toContain('2 things need you');
    expect(html).toContain('2 approvals pending your review');
    expect(html).toContain('Review all');
  });

  it('renders "You\'re all caught up" and hides chips/link when pendingActionsCount is 0', () => {
    const props = {
      ...defaultProps,
      briefing: {
        pendingActionsCount: 0,
        actionsSummary: 'All daily tasks are up to date.',
      },
    };
    const html = renderToStaticMarkup(<EssAttendanceHero {...props} />);
    expect(html).toContain('all caught up');
    expect(html).not.toContain('Review all');
  });

  it('renders matching greeting and 24px aria-hidden TimeOfDayIcon for all 4 periods', () => {
    expect(resolveTimeOfDayPeriod(5, 0)).toBe('morning');
    expect(resolveTimeOfDayPeriod(11, 59)).toBe('morning');
    expect(resolveTimeOfDayPeriod(12, 0)).toBe('afternoon');
    expect(resolveTimeOfDayPeriod(16, 59)).toBe('afternoon');
    expect(resolveTimeOfDayPeriod(17, 0)).toBe('evening');
    expect(resolveTimeOfDayPeriod(19, 29)).toBe('evening');
    expect(resolveTimeOfDayPeriod(19, 30)).toBe('night');
    expect(resolveTimeOfDayPeriod(4, 59)).toBe('night');
    expect(getGreetingForPeriod('night')).toBe('Good evening');

    const morningHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="morning" />,
    );
    expect(morningHtml).toContain('Good morning, Priya');
    expect(morningHtml).toContain('data-period="morning"');
    expect(morningHtml).toContain('aria-hidden="true"');

    const afternoonHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="afternoon" />,
    );
    expect(afternoonHtml).toContain('Good afternoon, Priya');
    expect(afternoonHtml).toContain('data-period="afternoon"');

    const eveningHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="evening" />,
    );
    expect(eveningHtml).toContain('Good evening, Priya');
    expect(eveningHtml).toContain('data-period="evening"');

    const nightHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="night" />,
    );
    expect(nightHtml).toContain('Good evening, Priya');
    expect(nightHtml).toContain('data-period="night"');
  });

  it('renders decorative HeroCityScene variants for morning, afternoon, evening, and night', () => {
    const morningHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="morning" />,
    );
    expect(morningHtml).toContain('ess-city-scene--morning');
    expect(morningHtml).toContain('ess-city-sun-wrap--morning');
    expect(morningHtml).toContain('ess-city-birds');
    expect(morningHtml).not.toContain('ess-city-moon-wrap');

    const afternoonHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="afternoon" />,
    );
    expect(afternoonHtml).toContain('ess-city-scene--afternoon');
    expect(afternoonHtml).toContain('ess-city-sun-wrap--afternoon');
    expect(afternoonHtml).toContain('ess-city-birds');

    const eveningHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="evening" />,
    );
    expect(eveningHtml).toContain('ess-city-scene--evening');
    expect(eveningHtml).toContain('ess-city-sun-wrap--evening');
    expect(eveningHtml).toContain('ess-city-birds');

    const nightHtml = renderToStaticMarkup(
      <EssAttendanceHero {...defaultProps} forcedTimePeriod="night" />,
    );
    expect(nightHtml).toContain('ess-city-scene--night');
    expect(nightHtml).toContain('ess-city-moon-wrap');
    expect(nightHtml).toContain('ess-city-stars');
    expect(nightHtml).toContain('ess-city-shooting-star');
    expect(nightHtml).toContain('ess-city-win--blink');
    expect(nightHtml).not.toContain('ess-city-birds');
  });
});
