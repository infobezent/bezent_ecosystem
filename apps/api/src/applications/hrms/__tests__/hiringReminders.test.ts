import { describe, it, expect, vi } from 'vitest';
import { HiringRemindersService } from '../recruitment/service/hiringReminders.service.js';
import type { HiringRemindersRepository } from '../recruitment/repository/hiringReminders.repository.js';
import type { HiringNotificationService } from '../recruitment/service/hiringNotifications.service.js';
import type { RecruitmentSettingsRow } from '../../../db/schema.js';

const NOW = Date.parse('2026-06-10T12:00:00Z');

function settings(overrides: Partial<RecruitmentSettingsRow>): RecruitmentSettingsRow {
  return {
    tenantId: 't1',
    companyId: 'c1',
    interviewFeedbackSlaHours: 24,
    notifyOnFeedbackOverdue: false,
    assessmentAutoReminder: false,
    consentRenewalReminderDays: 0,
    ...overrides,
  } as RecruitmentSettingsRow;
}

function setup(rows: RecruitmentSettingsRow[]) {
  const repo = {
    listCompanySettings: vi.fn().mockResolvedValue(rows),
    listInterviewsAwaitingFeedback: vi.fn().mockResolvedValue([
      {
        id: 'int_old',
        roundName: 'Tech',
        scheduledDate: '2026-06-08',
        endTime: '11:00',
        candidateFirstName: 'Asha',
        candidateLastName: 'K',
        recruiterId: 'emp_rec',
      },
      {
        id: 'int_today',
        roundName: 'HR',
        scheduledDate: '2026-06-10',
        endTime: '10:00',
        candidateFirstName: 'Ravi',
        candidateLastName: null,
        recruiterId: null,
      },
    ]),
    listPanelEmployeeIds: vi.fn().mockResolvedValue(['emp_panel']),
    listAssessmentsDueOn: vi.fn().mockResolvedValue([]),
    listConsentExpiringOn: vi.fn().mockResolvedValue([
      {
        id: 'tp_1',
        fullName: 'Meena',
        email: 'meena@example.com',
        consentExpiryDate: '2026-07-10',
      },
    ]),
    refreshConsentStatuses: vi.fn().mockResolvedValue(undefined),
  };
  const notifier = {
    notifyEmployees: vi.fn().mockResolvedValue(1),
    email: vi.fn().mockResolvedValue(true),
  };
  const claimed = new Set<string>();
  const claim = vi.fn(async (key: string) => {
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  });
  const service = new HiringRemindersService(
    repo as unknown as HiringRemindersRepository,
    notifier as unknown as HiringNotificationService,
    claim,
  );
  return { repo, notifier, service };
}

describe('Hiring reminders', () => {
  it('does nothing for a company with every reminder switched off', async () => {
    const { repo, notifier, service } = setup([settings({})]);
    await service.runOnce(NOW);
    expect(repo.listInterviewsAwaitingFeedback).not.toHaveBeenCalled();
    expect(repo.listAssessmentsDueOn).not.toHaveBeenCalled();
    expect(repo.refreshConsentStatuses).not.toHaveBeenCalled();
    expect(notifier.notifyEmployees).not.toHaveBeenCalled();
    expect(notifier.email).not.toHaveBeenCalled();
  });

  it('chases feedback only past the SLA, and only once', async () => {
    const { notifier, service } = setup([settings({ notifyOnFeedbackOverdue: true })]);
    const first = await service.runOnce(NOW);
    // int_old ended 2 days ago (past 24h); int_today ended 2h ago (within SLA)
    expect(first.feedbackOverdueNotices).toBe(1);
    expect(notifier.notifyEmployees).toHaveBeenCalledWith(
      't1',
      'c1',
      ['emp_panel', 'emp_rec'],
      expect.objectContaining({ title: 'Interview feedback overdue', type: 'action_required' }),
    );
    const second = await service.runOnce(NOW);
    expect(second.feedbackOverdueNotices).toBe(0);
  });

  it('keeps consent statuses current and asks for renewal ahead of expiry', async () => {
    const { repo, notifier, service } = setup([settings({ consentRenewalReminderDays: 30 })]);
    const result = await service.runOnce(NOW);
    expect(repo.refreshConsentStatuses).toHaveBeenCalledWith(
      't1',
      'c1',
      '2026-06-10',
      '2026-07-10',
    );
    expect(repo.listConsentExpiringOn).toHaveBeenCalledWith('t1', 'c1', '2026-07-10');
    expect(result.consentRenewalReminders).toBe(1);
    expect(notifier.email).toHaveBeenCalledWith(
      'meena@example.com',
      expect.stringContaining('talent pool'),
      expect.stringContaining('2026-07-10'),
    );
  });
});
