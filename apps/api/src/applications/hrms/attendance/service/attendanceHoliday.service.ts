import { getDb } from '../../../../db/connection.js';
import { employees } from '../../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import {
  leaveHolidaysService,
  type LeaveHolidaysService,
} from '../../leave/service/leaveHolidays.service.js';

export interface HolidayResolutionResult {
  isHoliday: boolean;
  holidayName: string | null;
  holidayType: string | null;
  calendarId: string | null;
}

export interface EmployeeHoliday {
  date: string;
  name: string;
  type: string;
}

export class AttendanceHolidayService {
  constructor(private readonly holidaysService: LeaveHolidaysService = leaveHolidaysService) {}

  async resolveHolidayForEmployee(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
  ): Promise<HolidayResolutionResult> {
    const locationId = await this.getEmployeeLocationId(tenantId, companyId, employeeId);

    try {
      const resolvedCalendar = await this.holidaysService.resolveForEmployee(
        tenantId,
        companyId,
        locationId,
        date,
      );

      if (!resolvedCalendar || !resolvedCalendar.holidays) {
        return { isHoliday: false, holidayName: null, holidayType: null, calendarId: null };
      }

      const match = resolvedCalendar.holidays.find((h) => h.date === date);
      if (match) {
        return {
          isHoliday: true,
          holidayName: match.name,
          holidayType: match.type,
          calendarId: resolvedCalendar.calendarId,
        };
      }
    } catch {
      // If leave settings/calendar unconfigured, fail safely to non-holiday
    }

    return { isHoliday: false, holidayName: null, holidayType: null, calendarId: null };
  }

  /**
   * The employee's holidays between two dates. The range may touch two leave years (each has its
   * own holiday calendar), so the calendars at both ends are read.
   */
  async listHolidaysForEmployee(
    tenantId: string,
    companyId: string,
    employeeId: string,
    from: string,
    to: string,
  ): Promise<EmployeeHoliday[]> {
    const locationId = await this.getEmployeeLocationId(tenantId, companyId, employeeId);
    const calendars = await Promise.all(
      [from, to].map((date) =>
        this.holidaysService.resolveForEmployee(tenantId, companyId, locationId, date),
      ),
    );

    const byDate = new Map<string, EmployeeHoliday>();
    for (const holiday of calendars.flatMap((c) => c?.holidays ?? [])) {
      if (holiday.date < from || holiday.date > to) continue;
      byDate.set(holiday.date, { date: holiday.date, name: holiday.name, type: holiday.type });
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  private async getEmployeeLocationId(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<string | null> {
    const [emp] = await getDb()
      .select({ locationId: employees.locationId })
      .from(employees)
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          eq(employees.id, employeeId),
        ),
      )
      .limit(1);
    return emp?.locationId ?? null;
  }
}

export const attendanceHolidayService = new AttendanceHolidayService();
