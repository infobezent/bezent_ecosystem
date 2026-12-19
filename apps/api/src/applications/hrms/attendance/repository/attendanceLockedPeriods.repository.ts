import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { attendancePeriods } from '../../../../db/schema.js';

/**
 * Locked or finalized payroll periods that end on or after `date`, earliest
 * first. Shared by policy publishing and recalculation (audit ATT-11/21); kept
 * free of service imports so either side can use it without an import cycle.
 */
export async function listLockedPeriodsFrom(
  tenantId: string,
  companyId: string,
  date: string,
): Promise<Array<{ startDate: string; endDate: string }>> {
  return getDb()
    .select({ startDate: attendancePeriods.startDate, endDate: attendancePeriods.endDate })
    .from(attendancePeriods)
    .where(
      and(
        eq(attendancePeriods.tenantId, tenantId),
        eq(attendancePeriods.companyId, companyId),
        inArray(attendancePeriods.status, ['locked', 'finalized']),
        gte(attendancePeriods.endDate, date),
      ),
    )
    .orderBy(asc(attendancePeriods.startDate));
}
