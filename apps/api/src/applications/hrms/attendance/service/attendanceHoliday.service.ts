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

export class AttendanceHolidayService {
  constructor(private readonly holidaysService: LeaveHolidaysService = leaveHolidaysService) {}

  async resolveHolidayForEmployee(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
  ): Promise<HolidayResolutionResult> {
    const db = getDb();
    const [emp] = await db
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

    const locationId = emp?.locationId ?? null;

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
   * A lookup of holiday dates between startDate and endDate for a work
   * location, for views that span a whole period. Each location's calendar is
   * read once; like resolveHolidayForEmployee, an unconfigured calendar means
   * no holidays.
   */
  holidayDatesResolver(
    tenantId: string,
    companyId: string,
    startDate: string,
    endDate: string,
  ): (locationId: string | null) => Promise<ReadonlySet<string>> {
    const cache = new Map<string, Promise<ReadonlySet<string>>>();
    return (locationId) => {
      const key = locationId ?? '';
      let dates = cache.get(key);
      if (!dates) {
        dates = this.loadHolidayDates(tenantId, companyId, locationId, startDate, endDate);
        cache.set(key, dates);
      }
      return dates;
    };
  }

  private async loadHolidayDates(
    tenantId: string,
    companyId: string,
    locationId: string | null,
    startDate: string,
    endDate: string,
  ): Promise<ReadonlySet<string>> {
    const dates = new Set<string>();
    // A calendar covers one leave year; a period can straddle two.
    for (const anchor of new Set([startDate, endDate])) {
      try {
        const calendar = await this.holidaysService.resolveForEmployee(
          tenantId,
          companyId,
          locationId,
          anchor,
        );
        for (const holiday of calendar?.holidays ?? []) {
          if (holiday.date >= startDate && holiday.date <= endDate) dates.add(holiday.date);
        }
      } catch {
        // Leave settings or calendar not configured: no holidays.
      }
    }
    return dates;
  }
}

export const attendanceHolidayService = new AttendanceHolidayService();
