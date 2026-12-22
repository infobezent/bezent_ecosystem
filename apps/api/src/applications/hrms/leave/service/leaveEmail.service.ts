import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { employeeNotifications, employees } from '../../../../db/schema.js';
import {
  emailService as defaultEmailService,
  type EmailService,
} from '../../../../platform/email/service/email.service.js';

/** Notifications of these types are also emailed; plain 'info' stays in-app only. */
export const EMAILED_TYPES = ['action_required', 'success', 'warning'];

export interface PendingMail {
  id: string;
  type: string;
  title: string;
  message: string;
  to: string | null;
}

export interface LeaveEmailStore {
  /** Committed notifications for these ids with the recipient's work email. */
  findCommitted(ids: string[]): Promise<PendingMail[]>;
}

export const dbLeaveEmailStore: LeaveEmailStore = {
  async findCommitted(ids) {
    if (ids.length === 0) return [];
    return getDb()
      .select({
        id: employeeNotifications.id,
        type: employeeNotifications.type,
        title: employeeNotifications.title,
        message: employeeNotifications.message,
        to: employees.email,
      })
      .from(employeeNotifications)
      .innerJoin(
        employees,
        and(
          eq(employees.id, employeeNotifications.employeeId),
          eq(employees.tenantId, employeeNotifications.tenantId),
        ),
      )
      .where(inArray(employeeNotifications.id, ids));
  },
};

const errorCode = (err: unknown) => {
  const e = err as { code?: string; name?: string } | null;
  return e?.code ?? e?.name ?? 'unknown';
};

/**
 * Emails leave notifications. It runs after the writer's transaction has had time to finish and
 * only mails rows that were really committed, so a rolled-back change never sends a message.
 * Best effort: a failure is logged by class only and never affects the leave action.
 */
export class LeaveEmailService {
  constructor(
    private readonly store: LeaveEmailStore = dbLeaveEmailStore,
    private readonly mail: Pick<EmailService, 'send'> = defaultEmailService,
    private readonly delayMs = 2000,
  ) {}

  schedule(ids: string[]): void {
    if (ids.length === 0) return;
    const timer = setTimeout(() => void this.deliver(ids), this.delayMs);
    timer.unref?.();
  }

  async deliver(ids: string[]): Promise<number> {
    let sent = 0;
    try {
      const rows = await this.store.findCommitted(ids);
      for (const row of rows) {
        const to = row.to?.trim();
        if (!to || !EMAILED_TYPES.includes(row.type)) continue;
        try {
          await this.mail.send({ to, subject: row.title, text: row.message });
          sent++;
        } catch (err) {
          console.warn(`[leave-email] delivery failed (${errorCode(err)})`);
        }
      }
    } catch (err) {
      console.warn(`[leave-email] lookup failed (${errorCode(err)})`);
    }
    return sent;
  }
}

export const leaveEmailService = new LeaveEmailService();
