import { describe, it, expect } from 'vitest';
import { findTeamClashes, type TeamLeaveCandidate } from '../rules/leaveTeamClash.js';

const subject = {
  employeeId: 'me',
  reportingManagerId: 'boss',
  departmentId: 'eng',
  startDate: '2026-12-21',
  endDate: '2026-12-23',
};

const other = (patch: Partial<TeamLeaveCandidate> = {}): TeamLeaveCandidate => ({
  employeeId: 'peer',
  employeeName: 'Peer',
  reportingManagerId: 'boss',
  departmentId: 'eng',
  startDate: '2026-12-22',
  endDate: '2026-12-22',
  status: 'approved',
  ...patch,
});

describe('findTeamClashes', () => {
  it('reports a teammate whose leave overlaps', () => {
    expect(findTeamClashes(subject, [other()])).toEqual([
      { employeeName: 'Peer', startDate: '2026-12-22', endDate: '2026-12-22', approved: true },
    ]);
  });

  it('counts leave that only touches the first or last day', () => {
    const edges = [
      other({ startDate: '2026-12-18', endDate: '2026-12-21' }),
      other({ startDate: '2026-12-23', endDate: '2026-12-28' }),
    ];
    expect(findTeamClashes(subject, edges)).toHaveLength(2);
  });

  it('ignores other dates, other teams and the applicant', () => {
    const noise = [
      other({ startDate: '2026-12-24', endDate: '2026-12-25' }),
      other({ reportingManagerId: 'someone-else' }),
      other({ employeeId: 'me' }),
    ];
    expect(findTeamClashes(subject, noise)).toEqual([]);
  });

  it('marks a teammate request that is still pending', () => {
    expect(findTeamClashes(subject, [other({ status: 'pending' })])[0]?.approved).toBe(false);
  });

  it('falls back to the department when the applicant has no manager', () => {
    const solo = { ...subject, reportingManagerId: null };
    expect(findTeamClashes(solo, [other({ reportingManagerId: 'x' })])).toHaveLength(1);
    expect(findTeamClashes(solo, [other({ departmentId: 'sales' })])).toEqual([]);
  });
});
