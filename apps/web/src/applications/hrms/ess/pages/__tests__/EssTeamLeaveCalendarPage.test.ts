import { describe, it, expect } from 'vitest';
import { entryLabel, isApproved, leavesOnDate } from '../EssTeamLeaveCalendarPage';
import type { CalendarEntry } from '../../../leave/types/leaveOperations.types';

const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({
  requestId: 'r1',
  employeeId: 'e1',
  leaveTypeName: 'Leave',
  leaveTypeCode: 'L',
  colorToken: 'neutral',
  status: 'approved',
  session: null,
  days: [{ date: '2026-12-17', charged: 1 }],
  ...over,
});

describe('Team leave calendar helpers', () => {
  it('lists only entries that charge time on that day', () => {
    const entries = [
      entry({ requestId: 'a' }),
      entry({ requestId: 'b', days: [{ date: '2026-12-18', charged: 1 }] }),
      entry({ requestId: 'c', days: [{ date: '2026-12-17', charged: 0 }] }),
    ];
    expect(leavesOnDate(entries, '2026-12-17').map((e) => e.requestId)).toEqual(['a']);
    expect(leavesOnDate(entries, '2026-12-19')).toEqual([]);
  });

  it('labels with the person and whatever type the privacy setting allowed', () => {
    const names = new Map([['e1', { name: 'Kavya Iyer' }]]);
    expect(entryLabel(entry({}), names)).toBe('Kavya Iyer · Leave');
    expect(entryLabel(entry({ leaveTypeName: 'Sick Leave' }), names)).toBe(
      'Kavya Iyer · Sick Leave',
    );
    expect(entryLabel(entry({ employeeId: 'unknown' }), names)).toBe('Team member · Leave');
  });

  it('treats pending as unapproved and cancellation-pending as still approved', () => {
    expect(isApproved(entry({ status: 'pending' }))).toBe(false);
    expect(isApproved(entry({ status: 'approved' }))).toBe(true);
    expect(isApproved(entry({ status: 'cancellation_pending' }))).toBe(true);
  });
});
