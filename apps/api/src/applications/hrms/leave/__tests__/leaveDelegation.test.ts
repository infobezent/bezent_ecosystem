import { describe, it, expect } from 'vitest';
import { activeOn, delegationProblem } from '../rules/leaveDelegation.js';

const base = {
  delegatorEmployeeId: 'a',
  delegateEmployeeId: 'b',
  startDate: '2026-12-20',
  endDate: '2026-12-31',
  today: '2026-12-18',
  delegateDelegatesOnward: false,
};

describe('leave approval delegation', () => {
  it('accepts a normal delegation', () => {
    expect(delegationProblem(base)).toBeNull();
  });

  it.each([
    [{ delegateEmployeeId: 'a' }, 'yourself'],
    [{ endDate: '2026-12-19' }, 'before the start'],
    [{ startDate: '2026-12-01', endDate: '2026-12-10' }, 'today or later'],
    [{ endDate: '2027-06-30' }, 'at most 90'],
    [{ delegateDelegatesOnward: true }, 'already delegated'],
  ])('rejects %j', (patch, text) => {
    expect(delegationProblem({ ...base, ...patch })).toContain(text);
  });

  it('counts only unrevoked delegations inside their dates', () => {
    const row = (startDate: string, endDate: string, revokedAt: Date | null = null) => ({
      delegatorEmployeeId: 'a',
      startDate,
      endDate,
      revokedAt,
    });
    const rows = [
      row('2026-12-20', '2026-12-31'),
      row('2026-12-01', '2026-12-10'),
      row('2026-12-18', '2026-12-31', new Date()),
    ];
    expect(activeOn(rows, '2026-12-25')).toEqual([rows[0]]);
    expect(activeOn(rows, '2026-12-19')).toEqual([]);
  });
});
