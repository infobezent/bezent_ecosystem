import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { EssLeaveCalendarPage } from '../EssLeaveCalendarPage';
import { estimateWorkingDays, findOverlappingRequest } from '../../components/leave/leaveUtils';
import type { EssLeaveRequest } from '../../api/essLeaveApi';

describe('EssLeaveCalendarPage', () => {
  const mockWorkspace = {
    policy: { id: 'pol-1', name: 'Standard Corporate Policy' },
    cycle: { start: '2026-01-01', end: '2026-12-31', label: 'Leave year 2026' },
    balances: [
      {
        leaveTypeId: 'lt-al',
        leaveTypeCode: 'AL',
        leaveTypeName: 'Annual Leave',
        colorToken: 'success',
        isTracked: true,
        allowHalfDay: true,
        instructions: null,
        cycleStartDate: '2026-01-01',
        cycleEndDate: '2026-12-31',
        totalDays: 18,
        usedDays: 6,
        pendingDays: 0,
        availableDays: 12,
      },
    ],
    requests: [
      {
        id: 'req-1',
        leaveTypeId: 'lt-al',
        leaveTypeCode: 'AL',
        leaveTypeName: 'Annual Leave',
        colorToken: 'success',
        startDate: '2026-11-10',
        endDate: '2026-11-12',
        totalDays: 3,
        session: null,
        reason: 'Vacation',
        status: 'approved' as const,
        createdAt: '2026-10-20T10:00:00Z',
        updatedAt: '2026-10-21T10:00:00Z',
      },
      {
        id: 'req-2',
        leaveTypeId: 'lt-cl',
        leaveTypeCode: 'CL',
        leaveTypeName: 'Casual Leave',
        colorToken: 'info',
        startDate: '2026-11-20',
        endDate: '2026-11-20',
        totalDays: 1,
        session: null,
        reason: 'Errand',
        status: 'pending' as const,
        createdAt: '2026-10-25T11:00:00Z',
        updatedAt: '2026-10-25T11:00:00Z',
      },
    ],
    holidays: [
      {
        name: 'Deepavali',
        date: '2026-11-08',
        dayOfWeek: 'Sunday',
        type: 'mandatory',
      },
    ],
    holidayCalendarMissing: false,
    optionalHolidayQuota: 2,
  };

  it('renders month header, legend, approved/pending leaves, and holidays', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeaveCalendarPage
          initialWorkspace={mockWorkspace}
          initialMonthDate={new Date(2026, 10, 1)}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Leave Calendar');
    expect(html).toContain('November 2026');
    expect(html).toContain('Approved Leave');
    expect(html).toContain('Pending Request');
    expect(html).toContain('Company Holiday');
    expect(html).toContain('Annual Leave');
    expect(html).toContain('Casual Leave');
    expect(html).toContain('Deepavali');
  });
});

describe('leaveUtils', () => {
  it('excludes weekends and mandatory holidays when estimating working days', () => {
    // 2026-11-09 (Mon) to 2026-11-15 (Sun): 5 weekdays minus 1 mandatory holiday = 4
    const days = estimateWorkingDays('2026-11-09', '2026-11-15', null, [
      { date: '2026-11-11', type: 'mandatory' },
      { date: '2026-11-12', type: 'optional' },
    ]);
    expect(days).toBe(4);
  });

  it('detects overlapping pending or approved leave requests', () => {
    const existing: EssLeaveRequest[] = [
      {
        id: 'r1',
        leaveTypeId: 'lt1',
        leaveTypeCode: 'CL',
        leaveTypeName: 'Casual Leave',
        colorToken: 'info',
        startDate: '2026-11-10',
        endDate: '2026-11-12',
        totalDays: 3,
        session: null,
        reason: 'Trip',
        status: 'approved',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ];

    expect(findOverlappingRequest('2026-11-12', '2026-11-14', existing)?.id).toBe('r1');
    expect(findOverlappingRequest('2026-11-13', '2026-11-15', existing)).toBeNull();
  });
});

describe('findOverlappingRequest with half days', () => {
  const half = {
    startDate: '2026-11-09',
    endDate: '2026-11-09',
    status: 'pending' as const,
    session: 'first_half' as const,
  } as Parameters<typeof findOverlappingRequest>[2][number];

  it('lets the other half of the same date be requested', () => {
    expect(findOverlappingRequest('2026-11-09', '2026-11-09', [half], 'second_half')).toBeNull();
  });

  it('still blocks the same half and a full day', () => {
    expect(findOverlappingRequest('2026-11-09', '2026-11-09', [half], 'first_half')).toBe(half);
    expect(findOverlappingRequest('2026-11-09', '2026-11-09', [half])).toBe(half);
  });
});
