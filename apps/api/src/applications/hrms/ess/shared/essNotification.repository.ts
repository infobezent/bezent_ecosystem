import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { employeeNotifications, type EmployeeNotification } from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { NotFoundError } from '../../../../app/errors/AppError.js';

/**
 * The employee's ESS notification feed. The ESS shell reads it (dashboard and
 * notifications endpoints); each HRMS module's self-service service writes to
 * it when the employee acts (check-in, leave application, document upload...).
 */
export class EssNotificationRepository {
  async getNotifications(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<EmployeeNotification[]> {
    const db = getDb();
    return db
      .select()
      .from(employeeNotifications)
      .where(
        and(
          eq(employeeNotifications.tenantId, tenantId),
          eq(employeeNotifications.companyId, companyId),
          eq(employeeNotifications.employeeId, employeeId),
        ),
      )
      .orderBy(desc(employeeNotifications.createdAt))
      .limit(50);
  }

  async markNotificationAsRead(id: string, employeeId: string): Promise<EmployeeNotification> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeNotifications)
      .where(
        and(eq(employeeNotifications.id, id), eq(employeeNotifications.employeeId, employeeId)),
      );

    if (!existing) {
      throw new NotFoundError('Notification not found');
    }

    await db
      .update(employeeNotifications)
      .set({ isRead: true })
      .where(eq(employeeNotifications.id, id));

    const [updated] = await db
      .select()
      .from(employeeNotifications)
      .where(eq(employeeNotifications.id, id));
    return updated!;
  }

  async markAllNotificationsAsRead(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<number> {
    const db = getDb();
    const unread = await db
      .select({ id: employeeNotifications.id })
      .from(employeeNotifications)
      .where(
        and(
          eq(employeeNotifications.tenantId, tenantId),
          eq(employeeNotifications.companyId, companyId),
          eq(employeeNotifications.employeeId, employeeId),
          eq(employeeNotifications.isRead, false),
        ),
      );

    if (unread.length === 0) return 0;

    await db
      .update(employeeNotifications)
      .set({ isRead: true })
      .where(
        and(
          eq(employeeNotifications.tenantId, tenantId),
          eq(employeeNotifications.companyId, companyId),
          eq(employeeNotifications.employeeId, employeeId),
          eq(employeeNotifications.isRead, false),
        ),
      );

    return unread.length;
  }

  async createNotification(data: {
    tenantId: string;
    companyId: string;
    employeeId: string;
    title: string;
    message: string;
    type?: 'info' | 'success' | 'warning' | 'action_required';
    link?: string;
  }): Promise<EmployeeNotification> {
    const db = getDb();
    const id = generateSurrogateId('notif');
    await db.insert(employeeNotifications).values({
      id,
      tenantId: data.tenantId,
      companyId: data.companyId,
      employeeId: data.employeeId,
      title: data.title,
      message: data.message,
      type: data.type ?? 'info',
      link: data.link ?? null,
      isRead: false,
    });

    const [created] = await db
      .select()
      .from(employeeNotifications)
      .where(eq(employeeNotifications.id, id));
    return created!;
  }
}

/** What a module's self-service service needs from the feed: posting to it. */
export type EssNotificationWriter = Pick<EssNotificationRepository, 'createNotification'>;

export const essNotificationRepository = new EssNotificationRepository();
