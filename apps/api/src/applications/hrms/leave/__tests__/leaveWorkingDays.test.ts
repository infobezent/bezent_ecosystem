import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaveRepository } from '../repository/leave.repository.js';
import { shiftResolutionService } from '../../shifts/service/shiftResolution.service.js';
import type { ResolvedShiftDetail } from '../../shifts/types/shift.types.js';

describe('leave working days', () => {
  afterEach(() => vi.restoreAllMocks());

  it('follows a shift assignment made on the Shifts page', async () => {
    const workingDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const resolve = vi.spyOn(shiftResolutionService, 'resolveEmployeeShift').mockResolvedValue({
      assignment: { assignmentScope: 'department' },
      schedule: { workingDays },
    } as unknown as ResolvedShiftDetail);

    await expect(
      new LeaveRepository().getWorkingDays('t', 'c', 'e', '2026-12-19'),
    ).resolves.toEqual({ workingDays, source: 'employee_schedule' });
    expect(resolve).toHaveBeenCalledWith('t', 'c', 'e', '2026-12-19');
  });
});
