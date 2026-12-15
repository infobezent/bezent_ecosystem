import { describe, it, expect, vi } from 'vitest';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { EssCompOffService } from '../service/essCompOff.service.js';
import type { AttendanceCompOffService } from '../service/attendanceCompOff.service.js';

const ctx = { id: 'emp_me', tenantId: 't1', companyId: 'c1' } as EmployeeContext;

function build(request?: Record<string, unknown>) {
  const compOff = {
    createRequest: vi.fn().mockResolvedValue({ id: 'req1' }),
    getRequestById: vi.fn().mockResolvedValue(request),
    withdrawRequest: vi.fn().mockResolvedValue({ id: 'req1', status: 'withdrawn' }),
    decideRequest: vi.fn().mockResolvedValue({ id: 'req1', status: 'approved' }),
    getApprovalQueue: vi.fn().mockResolvedValue([]),
    listRequests: vi.fn().mockResolvedValue({ items: [] }),
  };
  return {
    compOff,
    service: new EssCompOffService(compOff as unknown as AttendanceCompOffService),
  };
}

describe('EssCompOffService', () => {
  it('always files the claim for the signed-in employee, never for the id in the body', async () => {
    const { compOff, service } = build();
    await service.submit(
      ctx,
      {
        employeeId: 'someone_else',
        workDate: '2026-12-12',
        requestedCreditDays: 1,
        reason: 'Sat',
      } as never,
      'usr_me',
    );
    expect(compOff.createRequest).toHaveBeenCalledWith(
      't1',
      'c1',
      expect.objectContaining({ employeeId: 'emp_me', workDate: '2026-12-12' }),
      'usr_me',
      'employee',
    );
  });

  it('lists only my own claims', async () => {
    const { compOff, service } = build();
    await service.listMine(ctx);
    expect(compOff.listRequests).toHaveBeenCalledWith(
      't1',
      'c1',
      expect.objectContaining({ employeeId: 'emp_me' }),
    );
  });

  it('will not withdraw a claim that belongs to someone else', async () => {
    const { compOff, service } = build({ id: 'req1', employeeId: 'emp_other' });
    await expect(service.withdraw(ctx, 'req1', undefined, 'usr_me')).rejects.toThrow('not found');
    expect(compOff.withdrawRequest).not.toHaveBeenCalled();
  });

  it('lets only the assigned manager decide, and passes the manager as the reviewer', async () => {
    const stranger = build({ id: 'req1', assignedTo: 'emp_boss' });
    await expect(
      stranger.service.decide(ctx, 'req1', { decision: 'approved' }, 'usr_me'),
    ).rejects.toThrow('reporting manager');
    expect(stranger.compOff.decideRequest).not.toHaveBeenCalled();

    const mine = build({ id: 'req1', assignedTo: 'emp_me' });
    await mine.service.decide(ctx, 'req1', { decision: 'approved', reviewNotes: 'ok' }, 'usr_me');
    expect(mine.compOff.decideRequest).toHaveBeenCalledWith(
      't1',
      'c1',
      'req1',
      expect.objectContaining({ decision: 'approved', reviewNotes: 'ok' }),
      'usr_me',
      'manager',
      'emp_me',
    );
  });

  it('rejects a decision that is neither approved nor rejected', async () => {
    const { service } = build({ id: 'req1', assignedTo: 'emp_me' });
    await expect(service.decide(ctx, 'req1', { decision: 'maybe' }, 'usr_me')).rejects.toThrow(
      'approved',
    );
  });

  it('shows a manager only the claims waiting on them, never as HR', async () => {
    const { compOff, service } = build();
    await service.approvals(ctx, 'usr_me');
    expect(compOff.getApprovalQueue).toHaveBeenCalledWith('t1', 'c1', {
      reviewerEmpId: 'emp_me',
      reviewerUserId: 'usr_me',
      isHrAdmin: false,
    });
  });
});
