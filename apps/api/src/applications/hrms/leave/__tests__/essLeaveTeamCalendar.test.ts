import { describe, it, expect, vi } from 'vitest';
import { EssLeaveService } from '../service/essLeave.service.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';

describe('EssLeaveService.getTeamCalendar', () => {
  it('asks for the calendar of the signed-in employee’s reporting line, never company-wide', async () => {
    const getCalendar = vi.fn().mockResolvedValue({ workforce: 2, entries: [] });
    const service = new EssLeaveService(undefined, undefined, undefined, { getCalendar });
    const ctx = { id: 'emp-mgr', tenantId: 't1', companyId: 'c1' } as EmployeeContext;

    const result = await service.getTeamCalendar(ctx, { from: '2026-12-01' }, 'user-1');

    expect(result).toEqual({ workforce: 2, entries: [] });
    expect(getCalendar).toHaveBeenCalledWith(
      't1',
      'c1',
      expect.objectContaining({
        userId: 'user-1',
        scope: { kind: 'team', managerEmployeeId: 'emp-mgr' },
        isHrOverride: false,
      }),
      { from: '2026-12-01' },
    );
  });
});
