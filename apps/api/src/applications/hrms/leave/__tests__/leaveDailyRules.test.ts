import { describe, expect, it, vi } from 'vitest';
import { LeaveAccrualService } from '../service/leaveAccrual.service.js';
import { chargeGapsToNeighbours } from '../service/leave.service.js';
import { nextWorkingDay } from '../service/leaveOperations.service.js';
import { LeaveApprovalsService } from '../service/leaveApprovals.service.js';

// 2027-01-01 is a Friday, so the 2nd and 3rd are a weekend.
const weekend = new Set(['2027-01-02', '2027-01-03']);
const isOff = (date: string) => weekend.has(date);
const monday = {
  totalDays: 1,
  breakdown: [{ date: '2027-01-04', chargedDays: 1, exclusionReasons: [] as string[] }],
};

describe('sandwich rule across requests', () => {
  it('charges the weekend between Friday leave and Monday leave to the later request', () => {
    const result = chargeGapsToNeighbours(
      monday,
      [{ startDate: '2027-01-01', endDate: '2027-01-01', session: null }],
      isOff,
    );
    expect(result.totalDays).toBe(3);
    expect(result.breakdown.map((d) => d.date)).toEqual(['2027-01-02', '2027-01-03', '2027-01-04']);
  });

  it('charges nothing extra without adjoining full-day leave', () => {
    expect(chargeGapsToNeighbours(monday, [], isOff).totalDays).toBe(1);
    const halfDay = [{ startDate: '2027-01-01', endDate: '2027-01-01', session: 'second_half' }];
    expect(chargeGapsToNeighbours(monday, halfDay, isOff).totalDays).toBe(1);
  });

  it('does not charge days the neighbouring request already covers', () => {
    const covering = [{ startDate: '2027-01-01', endDate: '2027-01-03', session: null }];
    expect(chargeGapsToNeighbours(monday, covering, isOff).totalDays).toBe(1);
  });
});

describe('next working day after leave', () => {
  const week = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

  it('skips weekly offs and holidays', () => {
    const leave = { endDate: '2027-01-01', session: null };
    expect(nextWorkingDay(leave, week, new Set())).toBe('2027-01-04');
    expect(nextWorkingDay(leave, week, new Set(['2027-01-04']))).toBe('2027-01-05');
  });

  it('returns the same day after a first-half leave', () => {
    const leave = { endDate: '2027-01-04', session: 'first_half' };
    expect(nextWorkingDay(leave, week, new Set())).toBe('2027-01-04');
  });
});

describe('carry-forward and encashment switches on a leave type', () => {
  const type = {
    id: 'lvt_1',
    effectiveFrom: '2026-01-01',
    carryForwardEnabled: true,
    encashmentEnabled: false,
  };
  const run = async (hasRule: boolean, carry: boolean) => {
    const repo = { applyTypeFlags: vi.fn().mockResolvedValue(hasRule) };
    const service = new LeaveAccrualService(repo as never);
    const save = vi.spyOn(service, 'saveRule').mockResolvedValue({} as never);
    const changed = { ...type, carryForwardEnabled: carry };
    await service.syncTypeFlags('t', 'c', changed, 'u', '2026-12-15');
    return { repo, save };
  };

  it('writes the switches onto existing rules', async () => {
    const { repo, save } = await run(true, true);
    expect(repo.applyTypeFlags).toHaveBeenCalledWith('lvt_1', '2026-12-15', {
      carryForwardEnabled: true,
      encashmentEnabled: false,
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('creates a rule only when a switch is on and there is none yet', async () => {
    expect((await run(false, true)).save).toHaveBeenCalledTimes(1);
    expect((await run(false, false)).save).not.toHaveBeenCalled();
  });
});

describe('who is alerted about a pending approval step', () => {
  const alerted = async (approverEmployeeId: string | null, overdue: boolean) => {
    const notify = vi.fn().mockResolvedValue(undefined);
    const repo = {
      getSteps: vi.fn().mockResolvedValue([{ action: 'pending', approverEmployeeId }]),
      getHrEmployeeIds: vi.fn().mockResolvedValue(['hr_1']),
      notify,
    };
    await new LeaveApprovalsService(repo as never).alertPending('t', 'c', 'r', overdue);
    return (notify.mock.calls[0]![2] as Array<{ employeeId: string }>).map((n) => n.employeeId);
  };

  it('tells the approver, adds HR when overdue, and falls back to HR without one', async () => {
    expect(await alerted('mgr_1', false)).toEqual(['mgr_1']);
    expect(await alerted('mgr_1', true)).toEqual(['mgr_1', 'hr_1']);
    expect(await alerted(null, false)).toEqual(['hr_1']);
  });
});
