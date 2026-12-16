import { getDb } from '../../../../db/connection.js';
import { employeeNotifications } from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import {
  EmailService,
  emailService as defaultEmailService,
} from '../../../../platform/email/service/email.service.js';

export interface HiringNotice {
  title: string;
  message: string;
  type?: 'info' | 'success' | 'warning' | 'action_required';
}

function errorCode(err: unknown): string {
  const e = err as { code?: string; name?: string } | null;
  return e?.code ?? e?.name ?? 'unknown';
}

/**
 * Hiring notifications: in-app notices to employees (recruiters, hiring managers,
 * interviewers) and email to candidates. Delivery is best effort and runs after the
 * business change is committed, so a failure is logged (error class only, never
 * addresses or message text) and never undoes the change.
 */
export class HiringNotificationService {
  constructor(private readonly mail: EmailService = defaultEmailService) {}

  async notifyEmployees(
    tenantId: string,
    companyId: string,
    employeeIds: Array<string | null | undefined>,
    notice: HiringNotice,
  ): Promise<number> {
    const ids = [...new Set(employeeIds.filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return 0;
    try {
      await getDb()
        .insert(employeeNotifications)
        .values(
          ids.map((employeeId) => ({
            id: generateSurrogateId('notif'),
            tenantId,
            companyId,
            employeeId,
            type: notice.type ?? 'info',
            title: notice.title.slice(0, 200),
            message: notice.message.slice(0, 500),
          })),
        );
      return ids.length;
    } catch (err) {
      console.warn(`[hiring-notify] in-app notice failed (${errorCode(err)})`);
      return 0;
    }
  }

  async email(to: string | null | undefined, subject: string, text: string): Promise<boolean> {
    const address = to?.trim();
    if (!address) return false;
    try {
      await this.mail.send({ to: address, subject, text });
      return true;
    } catch (err) {
      console.warn(`[hiring-notify] email failed (${errorCode(err)})`);
      return false;
    }
  }
}

export const hiringNotificationService = new HiringNotificationService();
