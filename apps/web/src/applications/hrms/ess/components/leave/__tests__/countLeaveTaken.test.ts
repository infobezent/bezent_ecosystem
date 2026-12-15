import { describe, expect, it } from 'vitest';
import { countLeaveTaken } from '../leaveUtils';

const today = '2026-12-15';

describe('countLeaveTaken', () => {
  it('does not count approved leave that has not started', () => {
    const approved = [{ startDate: '2026-12-23', endDate: '2026-12-31', totalDays: 6 }];
    expect(countLeaveTaken([{ usedDays: 6 }], approved, today)).toBe(0);
  });

  it('counts leave that has finished', () => {
    const approved = [{ startDate: '2026-12-01', endDate: '2026-12-02', totalDays: 2 }];
    expect(countLeaveTaken([{ usedDays: 2 }], approved, today)).toBe(2);
  });

  it('counts only the elapsed working days of leave in progress', () => {
    // Monday 14 to Friday 18 December, with today on Tuesday 15.
    const approved = [{ startDate: '2026-12-14', endDate: '2026-12-18', totalDays: 5 }];
    expect(countLeaveTaken([{ usedDays: 5 }], approved, today)).toBe(2);
  });

  it('keeps used days that have no request, such as opening balances', () => {
    expect(countLeaveTaken([{ usedDays: 3 }, { usedDays: null }], [], today)).toBe(3);
  });
});
