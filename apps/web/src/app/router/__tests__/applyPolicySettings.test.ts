import { describe, it, expect, vi, beforeEach } from 'vitest';

const recruitmentMocks = vi.hoisted(() => ({
  fetchRecruitmentSettings: vi.fn(),
  updateRecruitmentSettings: vi.fn(),
}));

const leaveMocks = vi.hoisted(() => ({
  fetchLeaveGeneralSettings: vi.fn(),
  updateLeaveGeneralSettings: vi.fn(),
}));

const attendanceMocks = vi.hoisted(() => ({
  fetchAttendancePoliciesList: vi.fn(),
  updateAttendancePolicyV1: vi.fn(),
  createAttendancePolicy: vi.fn(),
  publishAttendancePolicy: vi.fn(),
  fetchGeneralSettings: vi.fn(),
  updateGeneralSettings: vi.fn(),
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
vi.mock('../../../applications/hrms/settings/leave/api/leaveSettingsApi', () => leaveMocks);
vi.mock('../../../applications/hrms/attendance/api/attendanceApi', () => attendanceMocks);
vi.mock(
  '../../../applications/hrms/settings/workforce/api/workforceSettingsApi',
  () => workforceMocks,
);

import { applyPolicySettings } from '../applyPolicySettings';

describe('applyPolicySettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('merges and saves hiring settings', async () => {
    recruitmentMocks.fetchRecruitmentSettings.mockResolvedValue({
      requisitionSlaDays: 20,
      interviewFeedbackSlaHours: 48,
    });
    recruitmentMocks.updateRecruitmentSettings.mockResolvedValue({});

    await applyPolicySettings('hiring', { requisitionSlaDays: 30 });

    expect(recruitmentMocks.updateRecruitmentSettings).toHaveBeenCalledWith({
      requisitionSlaDays: 30,
      interviewFeedbackSlaHours: 48,
    });
  });

  it('merges and saves leave general settings', async () => {
    leaveMocks.fetchLeaveGeneralSettings.mockResolvedValue({
      settings: { maxCarryForwardDays: 5, sandwichRuleEnabled: false },
    });
    leaveMocks.updateLeaveGeneralSettings.mockResolvedValue({});

    await applyPolicySettings('leave', { maxCarryForwardDays: 10 });

    expect(leaveMocks.updateLeaveGeneralSettings).toHaveBeenCalledWith({
      maxCarryForwardDays: 10,
      sandwichRuleEnabled: false,
    });
  });

  it('updates and publishes an existing draft attendance policy', async () => {
    attendanceMocks.fetchAttendancePoliciesList.mockResolvedValue([
      {
        id: 'pol_draft_1',
        scope: 'company',
        status: 'draft',
        classificationRules: {
          lateArrivalConfig: { graceMinutes: 10, enabled: true },
        },
      },
    ]);
    attendanceMocks.updateAttendancePolicyV1.mockResolvedValue({});
    attendanceMocks.publishAttendancePolicy.mockResolvedValue({});
    attendanceMocks.fetchGeneralSettings.mockResolvedValue({ autoClockOutHour: 22 });
    attendanceMocks.updateGeneralSettings.mockResolvedValue({});

    await applyPolicySettings('attendance', { gracePeriodMinutes: 15 });

    expect(attendanceMocks.updateAttendancePolicyV1).toHaveBeenCalledWith(
      'pol_draft_1',
      expect.objectContaining({
        gracePeriodMinutes: 15,
        classificationRules: {
          lateArrivalConfig: { graceMinutes: 15, enabled: true },
        },
      }),
    );
    expect(attendanceMocks.publishAttendancePolicy).toHaveBeenCalledWith('pol_draft_1', {
      changeReason: 'Applied from BEZENT AI HR Policy upload',
    });
    expect(attendanceMocks.createAttendancePolicy).not.toHaveBeenCalled();
  });

  it('clones and publishes a new policy when only a published attendance policy exists', async () => {
    attendanceMocks.fetchAttendancePoliciesList.mockResolvedValue([
      {
        id: 'pol_pub_1',
        policyName: 'Standard Policy',
        scope: 'company',
        scopeId: null,
        status: 'published',
        fullDayThresholdHours: 8,
        halfDayThresholdHours: 4,
        breakDeductionMethod: 'none',
        enableLateTracking: true,
        gracePeriodMinutes: 10,
        enableEarlyExitTracking: false,
        missingPunchPolicy: 'flag',
        allowRegularization: true,
        regularizationCutoffDays: 7,
        requiresApproval: true,
        effectiveFrom: '2026-01-01',
        classificationRules: {},
        penaltyRules: {},
        odRules: {},
      },
    ]);
    attendanceMocks.createAttendancePolicy.mockResolvedValue({ id: 'pol_new_2' });
    attendanceMocks.publishAttendancePolicy.mockResolvedValue({});
    attendanceMocks.fetchGeneralSettings.mockResolvedValue({});
    attendanceMocks.updateGeneralSettings.mockResolvedValue({});

    await applyPolicySettings('attendance', { fullDayThresholdHours: 9 });

    expect(attendanceMocks.createAttendancePolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'draft',
        fullDayThresholdHours: 9,
        halfDayThresholdHours: 4,
      }),
    );
    expect(attendanceMocks.publishAttendancePolicy).toHaveBeenCalledWith(
      'pol_new_2',
      expect.objectContaining({
        changeReason: 'Applied from BEZENT AI HR Policy upload',
        // The published version took effect on 2026-01-01; changes apply from today
        // instead of replacing that past version.
        effectiveFrom: new Date().toISOString().slice(0, 10),
      }),
    );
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

    await applyPolicySettings('workforce', {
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
