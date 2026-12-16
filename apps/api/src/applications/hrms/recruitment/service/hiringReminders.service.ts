import { claimOnce } from '../../../../platform/security/publicRateLimiter.js';
import {
  HiringRemindersRepository,
  hiringRemindersRepository,
} from '../repository/hiringReminders.repository.js';
import {
  HiringNotificationService,
  hiringNotificationService,
} from './hiringNotifications.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Overdue feedback is chased for interviews held in the last this-many days. */
const FEEDBACK_LOOKBACK_DAYS = 14;
const FIRST_RUN_DELAY_MS = 2 * 60 * 1000;

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export interface HiringRemindersResult {
  companies: number;
  feedbackOverdueNotices: number;
  assessmentReminders: number;
  consentRenewalReminders: number;
}

/**
 * Daily hiring reminders, each gated by the company's hiring settings:
 * overdue interview feedback (in-app to the panel and recruiter), assessments due
 * tomorrow (email to the candidate) and talent-pool consent nearing expiry (email).
 * Each reminder is claimed once across instances, so restarts never repeat one.
 */
export class HiringRemindersService {
  private timer: NodeJS.Timeout | null = null;
  private firstRunTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: HiringRemindersRepository = hiringRemindersRepository,
    private readonly notifier: HiringNotificationService = hiringNotificationService,
    private readonly claim: (key: string, ttlMs: number) => Promise<boolean> = claimOnce,
  ) {}

  start(intervalMs = Number(process.env.HIRING_REMINDERS_INTERVAL_MS || 6 * 60 * 60 * 1000)): void {
    if (this.timer) return;
    const ms = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 6 * 60 * 60 * 1000;
    const run = () => {
      void this.runOnce().catch((err) => {
        const code = (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
        console.warn(`[hiring-reminders] run failed (${code ?? 'unknown'})`);
      });
    };
    this.firstRunTimer = setTimeout(run, Math.min(FIRST_RUN_DELAY_MS, ms));
    this.firstRunTimer.unref();
    this.timer = setInterval(run, ms);
    this.timer.unref();
  }

  stop(): void {
    if (this.firstRunTimer) clearTimeout(this.firstRunTimer);
    if (this.timer) clearInterval(this.timer);
    this.firstRunTimer = null;
    this.timer = null;
  }

  async runOnce(nowMs = Date.now(), only?: { companyId: string }): Promise<HiringRemindersResult> {
    const result: HiringRemindersResult = {
      companies: 0,
      feedbackOverdueNotices: 0,
      assessmentReminders: 0,
      consentRenewalReminders: 0,
    };
    const today = isoDate(nowMs);
    const all = await this.repo.listCompanySettings();
    const settingsRows = only ? all.filter((s) => s.companyId === only.companyId) : all;

    for (const settings of settingsRows) {
      const { tenantId, companyId } = settings;
      result.companies++;

      if (settings.notifyOnFeedbackOverdue) {
        const slaMs = settings.interviewFeedbackSlaHours * 60 * 60 * 1000;
        const interviews = await this.repo.listInterviewsAwaitingFeedback(
          tenantId,
          companyId,
          isoDate(nowMs - FEEDBACK_LOOKBACK_DAYS * DAY_MS),
          today,
        );
        for (const iv of interviews) {
          // Interview times are recorded without a UTC offset; UTC is close enough
          // for an hours-scale feedback SLA.
          const endMs = Date.parse(`${iv.scheduledDate}T${iv.endTime}:00Z`);
          if (!Number.isFinite(endMs) || endMs + slaMs > nowMs) continue;
          if (!(await this.claim(`hiring-reminder:feedback:${iv.id}`, 30 * DAY_MS))) continue;
          const panel = await this.repo.listPanelEmployeeIds(tenantId, companyId, iv.id);
          const name = `${iv.candidateFirstName} ${iv.candidateLastName ?? ''}`.trim();
          const sent = await this.notifier.notifyEmployees(
            tenantId,
            companyId,
            [...panel, iv.recruiterId],
            {
              title: 'Interview feedback overdue',
              message: `Feedback for ${iv.roundName} with ${name} (${iv.scheduledDate}) is past the ${settings.interviewFeedbackSlaHours}h deadline.`,
              type: 'action_required',
            },
          );
          if (sent > 0) result.feedbackOverdueNotices++;
        }
      }

      if (settings.assessmentAutoReminder) {
        const dueTomorrow = isoDate(nowMs + DAY_MS);
        const due = await this.repo.listAssessmentsDueOn(tenantId, companyId, dueTomorrow);
        for (const a of due) {
          if (!(await this.claim(`hiring-reminder:assessment:${a.id}:${a.dueDate}`, 7 * DAY_MS))) {
            continue;
          }
          const link = a.testLink ? `\n\nAssessment link: ${a.testLink}` : '';
          const ok = await this.notifier.email(
            a.candidateEmail,
            `Reminder: ${a.title} is due ${a.dueDate}`,
            `Hello ${a.candidateFirstName},\n\nThis is a reminder that your assessment "${a.title}" is due on ${a.dueDate}.${link}`,
          );
          if (ok) result.assessmentReminders++;
        }
      }

      if (settings.consentRenewalReminderDays > 0) {
        const reminderDays = settings.consentRenewalReminderDays;
        await this.repo.refreshConsentStatuses(
          tenantId,
          companyId,
          today,
          isoDate(nowMs + reminderDays * DAY_MS),
        );
        const expiring = await this.repo.listConsentExpiringOn(
          tenantId,
          companyId,
          isoDate(nowMs + reminderDays * DAY_MS),
        );
        for (const entry of expiring) {
          if (
            !(await this.claim(
              `hiring-reminder:consent:${entry.id}:${entry.consentExpiryDate}`,
              (reminderDays + 7) * DAY_MS,
            ))
          ) {
            continue;
          }
          const ok = await this.notifier.email(
            entry.email,
            'Would you like to stay in our talent pool?',
            `Hello ${entry.fullName},\n\nYour consent for us to keep your profile in our talent pool expires on ${entry.consentExpiryDate}. If you would like us to consider you for future roles, please reply to renew it; otherwise your details will be removed under our data retention policy.`,
          );
          if (ok) result.consentRenewalReminders++;
        }
      }
    }

    return result;
  }
}

export const hiringRemindersService = new HiringRemindersService();
