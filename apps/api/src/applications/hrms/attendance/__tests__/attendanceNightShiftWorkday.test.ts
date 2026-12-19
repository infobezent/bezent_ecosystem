import { describe, it, expect } from 'vitest';
import {
  AttendanceWorkdayService,
  type OpenShiftLookup,
} from '../service/attendanceWorkday.service.js';
import type { AttendanceSettingsRepository } from '../repository/attendanceSettings.repository.js';

/**
 * Audit ATT-12: with a 04:00 day-boundary cutoff, a night-shift employee
 * (22:00-06:00) who checked in on the 17th and checks out at 06:15 on the 18th
 * got "Cannot check out before checking in today", because the cutoff put the
 * check-out on the 18th. The open night shift now keeps the 17th until the
 * next shift would start.
 *
 * Times are India Standard Time (UTC+05:30); 06:15 IST is 00:45 UTC.
 */
const tenantId = 'tenant_unit';
const companyId = 'comp_unit';
const employeeId = 'emp_unit';

const service = new AttendanceWorkdayService({
  getGeneralSettings: async () => ({ timezone: 'Asia/Kolkata', dayBoundaryTime: '04:00:00' }),
} as unknown as AttendanceSettingsRepository);

function lookup(
  records: Record<string, { checkInTime: string | null; checkOutTime: string | null }>,
  shift: { startTime: string; endTime: string },
): OpenShiftLookup {
  return {
    attendanceOn: async (_t, _c, _e, date) => records[date] ?? null,
    scheduleOn: async () => shift,
  };
}

const night = { startTime: '22:00', endTime: '06:00' };
const day = { startTime: '09:00', endTime: '18:00' };
const openNight = { '2026-12-17': { checkInTime: '21:58:00', checkOutTime: null } };

describe('Open-shift workday for night shifts (ATT-12)', () => {
  it('keeps a night shift checked in yesterday open after the cutoff', async () => {
    const at0615 = new Date('2026-12-18T00:45:00.000Z');

    const workday = await service.openShiftWorkday(
      tenantId,
      companyId,
      employeeId,
      at0615,
      lookup(openNight, night),
    );

    expect(workday).toBe('2026-12-17');
    // The clock cutoff alone gives the next day, which has no check-in.
    expect(await service.currentWorkday(tenantId, companyId, at0615)).toBe('2026-12-18');
  });

  it('moves to the new workday once the next night shift starts', async () => {
    const at2230 = new Date('2026-12-18T17:00:00.000Z');

    const workday = await service.openShiftWorkday(
      tenantId,
      companyId,
      employeeId,
      at2230,
      lookup(openNight, night),
    );

    expect(workday).toBe('2026-12-18');
  });

  it('does not reopen a day shift that was never checked out', async () => {
    const at0615 = new Date('2026-12-18T00:45:00.000Z');
    const openDay = { '2026-12-17': { checkInTime: '09:00:00', checkOutTime: null } };

    const workday = await service.openShiftWorkday(
      tenantId,
      companyId,
      employeeId,
      at0615,
      lookup(openDay, day),
    );

    expect(workday).toBe('2026-12-18');
  });

  it('keeps today when the employee already checked in today', async () => {
    const at0615 = new Date('2026-12-18T00:45:00.000Z');
    const both = {
      ...openNight,
      '2026-12-18': { checkInTime: '05:50:00', checkOutTime: null },
    };

    const workday = await service.openShiftWorkday(
      tenantId,
      companyId,
      employeeId,
      at0615,
      lookup(both, night),
    );

    expect(workday).toBe('2026-12-18');
  });

  it('does not reopen a night shift that was already checked out', async () => {
    const at0615 = new Date('2026-12-18T00:45:00.000Z');
    const closed = { '2026-12-17': { checkInTime: '21:58:00', checkOutTime: '06:02:00' } };

    const workday = await service.openShiftWorkday(
      tenantId,
      companyId,
      employeeId,
      at0615,
      lookup(closed, night),
    );

    expect(workday).toBe('2026-12-18');
  });
});
