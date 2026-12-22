import { describe, it, expect } from 'vitest';
import { toApprovalItem } from '../useShellApprovals';

const base = {
  approvalId: 'a1',
  requestId: 'r1',
  level: 1,
  purpose: 'approval' as const,
  slaDueAt: null,
  employeeName: 'Asha Rao',
  employeeNumber: 'EMP-1',
  leaveTypeName: 'Annual Leave',
  leaveTypeCode: 'AL',
  startDate: '2026-12-22',
  endDate: '2026-12-24',
  totalDays: 3,
  session: null,
  reason: 'Trip',
};
const now = new Date('2026-12-18T10:00:00Z').getTime();

describe('toApprovalItem', () => {
  it('describes a pending leave request', () => {
    expect(toApprovalItem(base, now)).toMatchObject({
      id: 'a1',
      requester: 'Asha Rao',
      requestType: 'Annual Leave Request',
      summary: '3 days • 22 Dec – 24 Dec',
      priority: 'Normal',
      status: 'Pending',
    });
  });

  it('marks overdue steps urgent and names cancellations', () => {
    const item = toApprovalItem(
      {
        ...base,
        purpose: 'cancellation',
        slaDueAt: '2026-12-17T00:00:00Z',
        endDate: '2026-12-22',
        totalDays: 1,
      },
      now,
    );
    expect(item).toMatchObject({
      requestType: 'Leave Cancellation',
      priority: 'Urgent',
      summary: '1 day • 22 Dec',
    });
  });
});
