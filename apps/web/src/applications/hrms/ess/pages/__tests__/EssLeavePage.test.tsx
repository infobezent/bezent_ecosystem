import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { EssLeavePage } from '../EssLeavePage';
import type { EssLeaveApprovalItem, EssLeaveTransactionItem } from '../../api/essLeaveApi';

vi.mock('../../api/essLeaveApi', () => ({
  essLeaveApi: {
    getLeave: vi.fn(),
    getLeaveApprovals: vi.fn(),
    applyLeave: vi.fn(),
    cancelLeave: vi.fn(),
    approveLeave: vi.fn(),
    rejectLeave: vi.fn(),
  },
}));

describe('EssLeavePage Component — Render & Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockWorkspace = {
    policy: { id: 'pol-1', name: 'Standard Corporate Policy' },
    cycle: { start: '2026-01-01', end: '2026-12-31', label: '2026' },
    balances: [
      {
        leaveTypeId: 'lt-al',
        leaveTypeCode: 'AL',
        leaveTypeName: 'Annual Leave',
        colorToken: 'success',
        cycleStartDate: '2026-01-01',
        cycleEndDate: '2026-12-31',
        totalDays: 18,
        usedDays: 6,
        pendingDays: 0,
        availableDays: 12,
        allowHalfDay: true,
        isTracked: true,
        instructions: 'Plan ahead for vacation.',
      },
      {
        leaveTypeId: 'lt-cl',
        leaveTypeCode: 'CL',
        leaveTypeName: 'Casual Leave',
        colorToken: 'info',
        cycleStartDate: '2026-01-01',
        cycleEndDate: '2026-12-31',
        totalDays: 6,
        usedDays: 2,
        pendingDays: 1,
        availableDays: 3,
        allowHalfDay: true,
        isTracked: true,
        instructions: 'For unexpected personal matters.',
      },
      {
        leaveTypeId: 'lt-sl',
        leaveTypeCode: 'SL',
        leaveTypeName: 'Sick Leave',
        colorToken: 'warning',
        cycleStartDate: '2026-01-01',
        cycleEndDate: '2026-12-31',
        totalDays: 8,
        usedDays: 1,
        pendingDays: 0,
        availableDays: 7,
        allowHalfDay: false,
        isTracked: true,
        instructions: 'Medical note required beyond 2 days.',
      },
      {
        leaveTypeId: 'lt-lop',
        leaveTypeCode: 'LOP',
        leaveTypeName: 'Loss of Pay',
        colorToken: 'neutral',
        cycleStartDate: '2026-01-01',
        cycleEndDate: '2026-12-31',
        totalDays: null,
        usedDays: 0,
        pendingDays: 0,
        availableDays: null,
        allowHalfDay: false,
        isTracked: false,
        instructions: null,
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
        reason: 'Family vacation to Ooty',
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
        totalDays: 0.5,
        session: 'first_half' as const,
        reason: 'Personal errand morning',
        status: 'pending' as const,
        createdAt: '2026-10-25T11:00:00Z',
        updatedAt: '2026-10-25T11:00:00Z',
      },
      {
        id: 'req-3',
        leaveTypeId: 'lt-sl',
        leaveTypeCode: 'SL',
        leaveTypeName: 'Sick Leave',
        colorToken: 'warning',
        startDate: '2026-10-05',
        endDate: '2026-10-06',
        totalDays: 2,
        session: null,
        reason: 'Viral fever rest',
        status: 'rejected' as const,
        createdAt: '2026-10-05T08:00:00Z',
        updatedAt: '2026-10-05T09:00:00Z',
      },
      {
        id: 'req-4',
        leaveTypeId: 'lt-cl',
        leaveTypeCode: 'CL',
        leaveTypeName: 'Casual Leave',
        colorToken: 'info',
        startDate: '2026-10-15',
        endDate: '2026-10-15',
        totalDays: 1,
        session: null,
        reason: 'Bank visit',
        status: 'cancelled' as const,
        createdAt: '2026-10-14T09:00:00Z',
        updatedAt: '2026-10-14T10:00:00Z',
      },
    ],
    holidays: [
      {
        name: 'Deepavali',
        date: '2026-11-08',
        dayOfWeek: 'Sunday',
        type: 'mandatory',
      },
      {
        name: 'Christmas',
        date: '2026-12-25',
        dayOfWeek: 'Friday',
        type: 'mandatory',
      },
      {
        name: "New Year's Eve",
        date: '2026-12-31',
        dayOfWeek: 'Thursday',
        type: 'optional',
      },
    ],
    holidayCalendarMissing: false,
    optionalHolidayQuota: 2,
  };

  const mockApprovals: EssLeaveApprovalItem[] = [
    {
      approvalId: 'appr-101',
      requestId: 'req-202',
      level: 1,
      purpose: 'approval',
      slaDueAt: '2026-11-20T10:00:00Z',
      employeeName: 'Rohan Sharma',
      employeeNumber: 'EMP-0042',
      leaveTypeName: 'Casual Leave',
      leaveTypeCode: 'CL',
      totalDays: 1,
      session: null,
      startDate: '2026-11-18',
      endDate: '2026-11-18',
      reason: 'Home maintenance',
    },
  ];

  it('renders loading state when initialLoading is true', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialLoading={true} />
      </MemoryRouter>,
    );
    expect(html).toContain('Loading leave workspace...');
  });

  it('renders page header, navigation switcher, cycle pill, and primary apply button', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('My Leave');
    expect(html).toContain('Leave Calendar');
    expect(html).toContain('2026');
    expect(html).toContain('Apply Leave');
  });

  it('renders four compact KPI indicators with computed totals', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('Available Balance');
    expect(html).toContain('22'); // 12 + 3 + 7
    expect(html).toContain('Leave Taken');
    expect(html).toContain('9'); // 6 + 2 + 1
    expect(html).toContain('Pending Requests');
    expect(html).toContain('Approved Leaves');
  });

  it('renders leave balances with remaining/total days, used count, and View Ledger', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('Leave Balances');
    expect(html).toContain('View Ledger');

    // Annual Leave
    expect(html).toContain('Annual Leave');
    expect(html).toContain('/ 18d left');
    expect(html).toContain('6d used');

    // Casual Leave with pending counter
    expect(html).toContain('Casual Leave');
    expect(html).toContain('/ 6d left');
    expect(html).toContain('Pending: 1');

    // Sick Leave
    expect(html).toContain('Sick Leave');
    expect(html).toContain('/ 8d left');

    // Loss of Pay (untracked)
    expect(html).toContain('Loss of Pay');
    expect(html).toContain('No quota limit');
  });

  it('renders Upcoming Leaves card and empty state when none are upcoming', () => {
    const pastOnlyWorkspace = {
      ...mockWorkspace,
      requests: [
        {
          ...mockWorkspace.requests[2]!,
          startDate: '2020-01-01',
          endDate: '2020-01-02',
          status: 'approved' as const,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={pastOnlyWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('Upcoming Leaves');
    expect(html).toContain('No upcoming leaves');
  });

  it('renders warnings when policy or holiday calendar is missing', () => {
    const missingWorkspace = {
      ...mockWorkspace,
      policy: null,
      holidayCalendarMissing: true,
    };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={missingWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('No leave policy assigned');
    expect(html).toContain('Holiday calendar not published');
  });

  it('renders Team Approvals section when employee is an assigned approver', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={mockApprovals} />
      </MemoryRouter>,
    );

    expect(html).toContain('Team Approvals');
    expect(html).toContain('Rohan Sharma');
    expect(html).toContain('Home maintenance');
    expect(html).toContain('Approve');
    expect(html).toContain('Reject');
  });

  it('does NOT render Team Approvals section when approvals list is empty', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).not.toContain('Team Approvals');
  });

  it('renders My Leave Requests table with columns, status filters, badges, and actions', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('My Leave Requests');
    expect(html).toContain('All Requests');
    expect(html).toContain('From Date');
    expect(html).toContain('To Date');
    expect(html).toContain('Duration');
    expect(html).toContain('Applied On');
    expect(html).not.toContain('Approver');
    expect(html).toContain('3 days');
    expect(html).toContain('Approved');

    // Half-day session
    expect(html).toContain('0.5 days (First Half)');
    expect(html).toContain('Pending');
    expect(html).toContain('id="cancel-leave-req-2"');

    // Rejected & Cancelled
    expect(html).toContain('Rejected');
    expect(html).toContain('Cancelled');
  });

  it('renders EmptyState when user has no leave requests', () => {
    const emptyWorkspace = {
      ...mockWorkspace,
      requests: [],
    };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={emptyWorkspace} initialApprovals={[]} />
      </MemoryRouter>,
    );

    expect(html).toContain('No leave requests found');
    expect(html).toContain('When you apply for leave, your requests will appear here.');
  });

  it('links the supporting document on a team request awaiting approval', () => {
    const approval: EssLeaveApprovalItem = {
      approvalId: 'ap-1',
      requestId: 'r-1',
      level: 1,
      purpose: 'approval',
      slaDueAt: null,
      employeeName: 'Meera Nair',
      employeeNumber: 'EMP-7',
      leaveTypeName: 'Sick Leave',
      leaveTypeCode: 'SL',
      startDate: '2026-11-10',
      endDate: '2026-11-10',
      totalDays: 1,
      session: null,
      reason: 'Fever',
      attachmentName: 'certificate.pdf',
      attachmentUrl: '/api/v1/platform/media/tenants/t/ess/leave/a.pdf',
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EssLeavePage initialWorkspace={mockWorkspace} initialApprovals={[approval]} />
      </MemoryRouter>,
    );

    expect(html).toContain('href="/api/v1/platform/media/tenants/t/ess/leave/a.pdf"');
    expect(html).toContain('certificate.pdf');
  });
});
