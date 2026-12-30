import { eq, and, desc, inArray } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  departments,
  employeePersonalDetails,
  employees,
  employeeTasks,
  type EmployeeTask,
} from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { NotFoundError } from '../../../../app/errors/AppError.js';

/**
 * Data access for the ESS shell: the employee's assigned tasks. Notifications
 * live in shared/essNotification.repository.ts; every other self-service table
 * is read by its HRMS module's own ESS repository.
 */
export class EssRepository {
  // Tasks
  async getTasks(tenantId: string, companyId: string, employeeId: string): Promise<EmployeeTask[]> {
    const db = getDb();
    return db
      .select()
      .from(employeeTasks)
      .where(
        and(
          eq(employeeTasks.tenantId, tenantId),
          eq(employeeTasks.companyId, companyId),
          eq(employeeTasks.employeeId, employeeId),
        ),
      )
      .orderBy(desc(employeeTasks.createdAt));
  }

  async updateTaskStatus(
    id: string,
    employeeId: string,
    status: 'pending' | 'in_progress' | 'completed',
  ): Promise<EmployeeTask> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeTasks)
      .where(and(eq(employeeTasks.id, id), eq(employeeTasks.employeeId, employeeId)));

    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    await db.update(employeeTasks).set({ status }).where(eq(employeeTasks.id, id));

    const [updated] = await db.select().from(employeeTasks).where(eq(employeeTasks.id, id));
    return updated!;
  }

  async createTask(data: {
    tenantId: string;
    companyId: string;
    employeeId: string;
    title: string;
    description?: string;
    dueDate?: string;
    priority?: 'low' | 'medium' | 'high';
  }): Promise<EmployeeTask> {
    const db = getDb();
    const id = generateSurrogateId('tsk');
    await db.insert(employeeTasks).values({
      id,
      tenantId: data.tenantId,
      companyId: data.companyId,
      employeeId: data.employeeId,
      title: data.title,
      description: data.description ?? null,
      dueDate: data.dueDate ?? null,
      priority: data.priority ?? 'medium',
      status: 'pending',
    });

    const [created] = await db.select().from(employeeTasks).where(eq(employeeTasks.id, id));
    return created!;
  }

  async getCompanyCelebrationCandidates(tenantId: string, companyId: string) {
    const db = getDb();
    return db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        joiningDate: employees.joiningDate,
        departmentName: departments.name,
        dateOfBirth: employeePersonalDetails.dateOfBirth,
      })
      .from(employees)
      .leftJoin(
        employeePersonalDetails,
        and(
          eq(employeePersonalDetails.employeeId, employees.id),
          eq(employeePersonalDetails.tenantId, employees.tenantId),
          eq(employeePersonalDetails.companyId, employees.companyId),
        ),
      )
      .leftJoin(departments, eq(departments.id, employees.departmentId))
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          inArray(employees.employmentStatus, ['active', 'probation', 'notice']),
        ),
      );
  }
}
