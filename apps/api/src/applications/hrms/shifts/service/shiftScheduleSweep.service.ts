import { ShiftRepository, shiftRepository } from '../repository/shift.repository.js';
import { ShiftService, shiftService } from './shift.service.js';
import { addDays, localDateInTimeZone } from '../utils/shiftDates.js';

/**
 * Keeps employees' working hours (employee_work_schedules) in line with shift
 * assignments that take effect on a later date.
 *
 * An assignment change that applies today is written at once by ShiftService. This
 * sweep covers the rest: an assignment whose start date has arrived, and an assignment
 * that has ended (the next applicable shift, if any, takes over). Each run re-applies
 * the shift for every target touched in the last day or two, so a missed run (for
 * example while the API was down) is caught up; re-applying is harmless.
 *
 * The sweep lives in the HRMS application and is started from the API bootstrap,
 * because platform code must not depend on applications.
 */

const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export class ShiftScheduleSweepService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: ShiftRepository = shiftRepository,
    private readonly service: ShiftService = shiftService,
  ) {}

  /** Returns how many employees' working hours were written. */
  async runSweep(options: { now?: Date; companyId?: string } = {}): Promise<number> {
    const now = options.now ?? new Date();
    const utcToday = now.toISOString().slice(0, 10);
    // A company's local date is within a day of the UTC date.
    const boundaries = await this.repo.listAssignmentBoundaries(
      addDays(utcToday, -3),
      addDays(utcToday, 1),
    );

    const todayByCompany = new Map<string, string>();
    const applied = new Set<string>();
    let updated = 0;

    for (const boundary of boundaries) {
      if (options.companyId && boundary.companyId !== options.companyId) continue;
      const companyKey = `${boundary.tenantId}|${boundary.companyId}`;
      let today = todayByCompany.get(companyKey);
      if (!today) {
        const timeZone = await this.repo.getCompanyTimezone(boundary.tenantId, boundary.companyId);
        today = localDateInTimeZone(now, timeZone);
        todayByCompany.set(companyKey, today);
      }

      const start = boundary.effectiveStartDate;
      const end = boundary.effectiveEndDate;
      const startedRecently = start >= addDays(today, -1) && start <= today;
      const endedRecently = end !== null && end >= addDays(today, -2) && end < today;
      if (!startedRecently && !endedRecently) continue;

      const targetId = boundary.employeeId || boundary.departmentId || boundary.locationId;
      if (!targetId) continue;
      const targetKey = `${companyKey}|${boundary.assignmentScope}|${targetId}`;
      if (applied.has(targetKey)) continue;
      applied.add(targetKey);

      updated += await this.service.syncWorkSchedulesForTarget(
        boundary.tenantId,
        boundary.companyId,
        boundary.assignmentScope,
        targetId,
        { date: today },
      );
    }
    return updated;
  }

  start(intervalMs: number = SWEEP_INTERVAL_MS): void {
    if (this.timer) return;
    const tick = () =>
      void this.runSweep().catch((err: unknown) => {
        console.error('[shifts] working hours sweep failed:', err);
      });
    this.timer = setInterval(tick, intervalMs);
    this.timer.unref();
    tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

export const shiftScheduleSweepService = new ShiftScheduleSweepService();
