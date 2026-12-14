import { eq, and, desc, inArray } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { employeeTimesheets, type EmployeeTimesheet } from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';

/** Data access for the employee's own timesheet entries (ESS /timesheets endpoints). */
export class EssTimesheetsRepository {
  async getTimesheets(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<EmployeeTimesheet[]> {
    const db = getDb();
    return db
      .select()
      .from(employeeTimesheets)
      .where(
        and(
          eq(employeeTimesheets.tenantId, tenantId),
          eq(employeeTimesheets.companyId, companyId),
          eq(employeeTimesheets.employeeId, employeeId),
        ),
      )
      .orderBy(desc(employeeTimesheets.date), desc(employeeTimesheets.createdAt));
  }

  async logTimesheet(data: {
    tenantId: string;
    companyId: string;
    employeeId: string;
    date: string;
    projectName: string;
    taskDescription: string;
    hours: number;
  }): Promise<EmployeeTimesheet> {
    const db = getDb();
    const id = generateSurrogateId('tms');
    await db.insert(employeeTimesheets).values({
      id,
      tenantId: data.tenantId,
      companyId: data.companyId,
      employeeId: data.employeeId,
      date: data.date,
      projectName: data.projectName,
      taskDescription: data.taskDescription,
      hours: data.hours,
      status: 'draft',
    });

    const [created] = await db
      .select()
      .from(employeeTimesheets)
      .where(eq(employeeTimesheets.id, id));
    return created!;
  }

  async submitTimesheets(
    tenantId: string,
    companyId: string,
    employeeId: string,
    ids?: string[],
  ): Promise<number> {
    const db = getDb();
    const conditions = [
      eq(employeeTimesheets.tenantId, tenantId),
      eq(employeeTimesheets.companyId, companyId),
      eq(employeeTimesheets.employeeId, employeeId),
      eq(employeeTimesheets.status, 'draft'),
    ];

    if (ids && ids.length > 0) {
      conditions.push(inArray(employeeTimesheets.id, ids));
    }

    const targetRows = await db
      .select({ id: employeeTimesheets.id })
      .from(employeeTimesheets)
      .where(and(...conditions));

    if (targetRows.length === 0) return 0;

    const targetIds = targetRows.map((r) => r.id);
    await db
      .update(employeeTimesheets)
      .set({ status: 'submitted' })
      .where(inArray(employeeTimesheets.id, targetIds));

    return targetIds.length;
  }

  async getTimesheetById(
    tenantId: string,
    companyId: string,
    employeeId: string,
    id: string,
  ): Promise<EmployeeTimesheet | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(employeeTimesheets)
      .where(
        and(
          eq(employeeTimesheets.id, id),
          eq(employeeTimesheets.tenantId, tenantId),
          eq(employeeTimesheets.companyId, companyId),
          eq(employeeTimesheets.employeeId, employeeId),
        ),
      );
    return row ?? null;
  }

  async updateTimesheet(
    tenantId: string,
    companyId: string,
    employeeId: string,
    id: string,
    data: {
      date?: string;
      projectName?: string;
      taskDescription?: string;
      hours?: number;
    },
  ): Promise<EmployeeTimesheet | null> {
    const db = getDb();
    const existing = await this.getTimesheetById(tenantId, companyId, employeeId, id);
    if (!existing || existing.status !== 'draft') {
      return null;
    }

    const updates: Partial<{
      date: string;
      projectName: string;
      taskDescription: string;
      hours: number;
    }> = {};

    if (data.date !== undefined) updates.date = data.date;
    if (data.projectName !== undefined) updates.projectName = data.projectName;
    if (data.taskDescription !== undefined) updates.taskDescription = data.taskDescription;
    if (data.hours !== undefined) updates.hours = data.hours;

    if (Object.keys(updates).length > 0) {
      await db
        .update(employeeTimesheets)
        .set(updates)
        .where(
          and(
            eq(employeeTimesheets.id, id),
            eq(employeeTimesheets.tenantId, tenantId),
            eq(employeeTimesheets.companyId, companyId),
            eq(employeeTimesheets.employeeId, employeeId),
            eq(employeeTimesheets.status, 'draft'),
          ),
        );
    }

    return this.getTimesheetById(tenantId, companyId, employeeId, id);
  }

  async deleteTimesheet(
    tenantId: string,
    companyId: string,
    employeeId: string,
    id: string,
  ): Promise<boolean> {
    const db = getDb();
    const existing = await this.getTimesheetById(tenantId, companyId, employeeId, id);
    if (!existing || existing.status !== 'draft') {
      return false;
    }

    await db
      .delete(employeeTimesheets)
      .where(
        and(
          eq(employeeTimesheets.id, id),
          eq(employeeTimesheets.tenantId, tenantId),
          eq(employeeTimesheets.companyId, companyId),
          eq(employeeTimesheets.employeeId, employeeId),
          eq(employeeTimesheets.status, 'draft'),
        ),
      );

    return true;
  }
}
