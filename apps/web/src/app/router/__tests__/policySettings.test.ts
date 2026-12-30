import { describe, it, expect, vi, beforeEach } from 'vitest';

const recruitmentMocks = vi.hoisted(() => ({
  fetchRecruitmentSettings: vi.fn(),
  updateRecruitmentSettings: vi.fn(),
}));

const workforceMocks = vi.hoisted(() => ({
  fetchWorkforceSettingsBundle: vi.fn(),
  updateGeneralSettings: vi.fn(),
  updateProbationPolicy: vi.fn(),
  updateOffboardingPolicy: vi.fn(),
}));

vi.mock(
  '../../../applications/hrms/recruitment/api/recruitmentExtendedApi',
  () => recruitmentMocks,
);
vi.mock(
  '../../../applications/hrms/settings/workforce/api/workforceSettingsApi',
  () => workforceMocks,
);

import { policySettings } from '../policySettings';

describe('policySettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('merges and saves hiring settings', async () => {
    recruitmentMocks.fetchRecruitmentSettings.mockResolvedValue({
      requisitionSlaDays: 20,
      interviewFeedbackSlaHours: 48,
    });
    recruitmentMocks.updateRecruitmentSettings.mockResolvedValue({});

    await policySettings.save('hiring', { requisitionSlaDays: 30 });

    expect(recruitmentMocks.updateRecruitmentSettings).toHaveBeenCalledWith({
      requisitionSlaDays: 30,
      interviewFeedbackSlaHours: 48,
    });
  });

  it('does not read or save Leave and Attendance settings', async () => {
    for (const module of ['leave', 'attendance'] as const) {
      expect(await policySettings.readCurrent(module)).toBeNull();
      await expect(policySettings.save(module, { gracePeriodMinutes: 5 })).rejects.toThrow(
        'settings page',
      );
      expect(policySettings.pagePath(module)).toBe(`/hrms/settings?module=${module}`);
    }
  });

  it('updates workforce general, probation, and offboarding settings selectively', async () => {
    workforceMocks.fetchWorkforceSettingsBundle.mockResolvedValue({
      general: { idPrefix: 'EMP', allowManualOverride: false },
      probation: {
        defaultProbationDays: 90,
        confirmationMode: 'manager_review',
        reminderLeadDays: 14,
        maxExtensionDays: 30,
        maxExtensionsAllowed: 2,
        autoGenerateLetter: false,
      },
      offboarding: {
        probationNoticeDays: 15,
        confirmedNoticeDays: 30,
        leadershipNoticeDays: 60,
        allowNoticeBuyout: false,
        allowLeaveOffset: false,
        resignationWithdrawalWindowDays: 7,
      },
    });
    workforceMocks.updateGeneralSettings.mockResolvedValue({});
    workforceMocks.updateProbationPolicy.mockResolvedValue({});
    workforceMocks.updateOffboardingPolicy.mockResolvedValue({});

    await policySettings.save('workforce', {
      idPrefix: 'BZT',
      defaultProbationDays: 120,
      confirmedNoticeDays: 60,
    });

    expect(workforceMocks.updateGeneralSettings).toHaveBeenCalled();
    expect(workforceMocks.updateProbationPolicy).toHaveBeenCalledWith(
      expect.objectContaining({ defaultProbationDays: 120, confirmationMode: 'manager_review' }),
    );
    expect(workforceMocks.updateOffboardingPolicy).toHaveBeenCalledWith(
      expect.objectContaining({ confirmedNoticeDays: 60, allowNoticeBuyout: false }),
    );
  });
});
