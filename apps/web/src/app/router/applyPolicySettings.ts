import type { PolicyTargetModule } from '../../platform/ai';
import {
  fetchRecruitmentSettings,
  updateRecruitmentSettings,
} from '../../applications/hrms/recruitment/api/recruitmentExtendedApi';
import {
  fetchLeaveGeneralSettings,
  updateLeaveGeneralSettings,
} from '../../applications/hrms/settings/leave/api/leaveSettingsApi';
import {
  createAttendancePolicy,
  fetchAttendancePoliciesList,
  fetchGeneralSettings as fetchAttendanceGeneralSettings,
  publishAttendancePolicy,
  updateAttendancePolicyV1,
  updateGeneralSettings as updateAttendanceGeneralSettings,
} from '../../applications/hrms/attendance/api/attendanceApi';
import {
  fetchWorkforceSettingsBundle,
  updateGeneralSettings as updateWorkforceGeneralSettings,
  updateOffboardingPolicy,
  updateProbationPolicy,
} from '../../applications/hrms/settings/workforce/api/workforceSettingsApi';

/**
 * Who may upload a policy to BEZENT AI: the same permissions the API requires
 * on `POST /platform/ai/parse-policy`, so the option is never shown to
 * someone whose upload would be refused.
 */
export const POLICY_UPLOAD_PERMISSIONS = [
  'company.profile.edit',
  'hrms.settings.manage',
  'hrms.workforce.manage',
  'hrms.recruitment.requisitions_manage',
] as const;

/**
 * Composition-root dispatcher for BEZENT AI policy-to-settings proposals.
 * Merges AI-extracted fields onto each module's current settings before saving.
 */
export async function applyPolicySettings(
  module: PolicyTargetModule,
  patch: Record<string, unknown>,
): Promise<void> {
  switch (module) {
    case 'hiring': {
      const current = await fetchRecruitmentSettings();
      await updateRecruitmentSettings({ ...current, ...patch });
      return;
    }
    case 'leave': {
      const current = await fetchLeaveGeneralSettings();
      const merged = {
        ...(current.settings as unknown as Record<string, unknown>),
        ...patch,
      } as unknown as Parameters<typeof updateLeaveGeneralSettings>[0];
      await updateLeaveGeneralSettings(merged);
      return;
    }
    case 'attendance': {
      const policies = await fetchAttendancePoliciesList({ scope: 'company' });
      const draftPolicy = policies.find((p) => p.scope === 'company' && p.status === 'draft');
      const targetPolicy =
        draftPolicy ??
        policies.find((p) => p.scope === 'company' && p.status === 'published') ??
        policies[0];
      if (targetPolicy) {
        const policyPatch: Record<string, unknown> = {};
        if (typeof patch.fullDayThresholdHours === 'number') {
          policyPatch.fullDayThresholdHours = patch.fullDayThresholdHours;
        }
        if (typeof patch.halfDayThresholdHours === 'number') {
          policyPatch.halfDayThresholdHours = patch.halfDayThresholdHours;
        }
        if (
          typeof patch.gracePeriodMinutes === 'number' ||
          typeof patch.earlyExitGraceMinutes === 'number'
        ) {
          if (typeof patch.gracePeriodMinutes === 'number') {
            policyPatch.gracePeriodMinutes = patch.gracePeriodMinutes;
          }
          if (targetPolicy.classificationRules) {
            policyPatch.classificationRules = {
              ...targetPolicy.classificationRules,
              ...(typeof patch.gracePeriodMinutes === 'number' &&
              targetPolicy.classificationRules.lateArrivalConfig
                ? {
                    lateArrivalConfig: {
                      ...targetPolicy.classificationRules.lateArrivalConfig,
                      graceMinutes: patch.gracePeriodMinutes,
                    },
                  }
                : {}),
              ...(typeof patch.earlyExitGraceMinutes === 'number' &&
              targetPolicy.classificationRules.earlyExitConfig
                ? {
                    earlyExitConfig: {
                      ...targetPolicy.classificationRules.earlyExitConfig,
                      graceMinutes: patch.earlyExitGraceMinutes,
                    },
                  }
                : {}),
            };
          }
        }
        if (typeof patch.autoRegularizeEnabled === 'boolean') {
          policyPatch.allowRegularization = patch.autoRegularizeEnabled;
        }
        if (typeof patch.regularizationWindowDays === 'number') {
          policyPatch.regularizationCutoffDays = patch.regularizationWindowDays;
        }
        if (Object.keys(policyPatch).length > 0) {
          if (targetPolicy.status === 'draft') {
            await updateAttendancePolicyV1(targetPolicy.id, policyPatch);
            await publishAttendancePolicy(targetPolicy.id, {
              changeReason: 'Applied from BEZENT AI HR Policy upload',
            });
          } else {
            const created = await createAttendancePolicy({
              policyName: targetPolicy.policyName,
              scope: targetPolicy.scope,
              scopeId: targetPolicy.scopeId ?? null,
              description: targetPolicy.description ?? '',
              status: 'draft',
              fullDayThresholdHours:
                typeof policyPatch.fullDayThresholdHours === 'number'
                  ? policyPatch.fullDayThresholdHours
                  : Number(targetPolicy.fullDayThresholdHours),
              halfDayThresholdHours:
                typeof policyPatch.halfDayThresholdHours === 'number'
                  ? policyPatch.halfDayThresholdHours
                  : Number(targetPolicy.halfDayThresholdHours),
              breakDeductionMethod: targetPolicy.breakDeductionMethod,
              enableLateTracking: targetPolicy.enableLateTracking,
              gracePeriodMinutes:
                typeof policyPatch.gracePeriodMinutes === 'number'
                  ? policyPatch.gracePeriodMinutes
                  : targetPolicy.gracePeriodMinutes,
              enableEarlyExitTracking: targetPolicy.enableEarlyExitTracking,
              missingPunchPolicy: targetPolicy.missingPunchPolicy,
              allowRegularization:
                typeof policyPatch.allowRegularization === 'boolean'
                  ? policyPatch.allowRegularization
                  : targetPolicy.allowRegularization,
              regularizationCutoffDays:
                typeof policyPatch.regularizationCutoffDays === 'number'
                  ? policyPatch.regularizationCutoffDays
                  : targetPolicy.regularizationCutoffDays,
              requiresApproval: targetPolicy.requiresApproval,
              effectiveFrom: targetPolicy.effectiveFrom ?? new Date().toISOString().slice(0, 10),
              classificationRules:
                (policyPatch.classificationRules as typeof targetPolicy.classificationRules) ??
                targetPolicy.classificationRules,
              penaltyRules: targetPolicy.penaltyRules,
              odRules: targetPolicy.odRules,
              captureMethods: targetPolicy.captureMethods ?? ['web', 'mobile', 'biometric'],
            });
            await publishAttendancePolicy(created.id, {
              changeReason: 'Applied from BEZENT AI HR Policy upload',
              effectiveFrom: targetPolicy.effectiveFrom ?? new Date().toISOString().slice(0, 10),
            });
          }
        }
      }

      const current = await fetchAttendanceGeneralSettings();
      const sanitized: Record<string, unknown> = {};
      for (const [k, v] of Object.entries({ ...current, ...patch })) {
        if (v !== null && v !== undefined) {
          sanitized[k] = v;
        }
      }
      await updateAttendanceGeneralSettings(
        sanitized as Parameters<typeof updateAttendanceGeneralSettings>[0],
      );
      return;
    }
    case 'workforce': {
      const bundle = await fetchWorkforceSettingsBundle();
      const generalKeys = [
        'idPrefix',
        'allowManualOverride',
        'preventIdReuse',
        'autoProvisionUser',
      ];
      if (generalKeys.some((k) => patch[k] !== undefined)) {
        await updateWorkforceGeneralSettings({
          ...(bundle.general as unknown as Record<string, unknown>),
          ...patch,
        });
      }
      const probationPatch: Record<string, unknown> = {};
      if (typeof patch.defaultProbationDays === 'number') {
        probationPatch.defaultProbationDays = patch.defaultProbationDays;
      }
      if (typeof patch.confirmationMode === 'string') {
        probationPatch.confirmationMode = patch.confirmationMode;
      }
      if (typeof patch.autoGenerateLetter === 'boolean') {
        probationPatch.autoGenerateLetter = patch.autoGenerateLetter;
      }
      if (Object.keys(probationPatch).length > 0) {
        await updateProbationPolicy({
          defaultProbationDays:
            (probationPatch.defaultProbationDays as number | undefined) ??
            bundle.probation.defaultProbationDays,
          confirmationMode:
            (probationPatch.confirmationMode as 'manager_review' | 'auto_confirm' | undefined) ??
            bundle.probation.confirmationMode,
          reminderLeadDays: bundle.probation.reminderLeadDays,
          maxExtensionDays: bundle.probation.maxExtensionDays,
          maxExtensionsAllowed: bundle.probation.maxExtensionsAllowed,
          autoGenerateLetter:
            (probationPatch.autoGenerateLetter as boolean | undefined) ??
            bundle.probation.autoGenerateLetter,
        });
      }
      const offboardingPatch: Record<string, unknown> = {};
      if (typeof patch.confirmedNoticeDays === 'number') {
        offboardingPatch.confirmedNoticeDays = patch.confirmedNoticeDays;
      }
      if (typeof patch.allowNoticeBuyout === 'boolean') {
        offboardingPatch.allowNoticeBuyout = patch.allowNoticeBuyout;
      }
      if (Object.keys(offboardingPatch).length > 0) {
        await updateOffboardingPolicy({
          probationNoticeDays: bundle.offboarding.probationNoticeDays,
          confirmedNoticeDays:
            (offboardingPatch.confirmedNoticeDays as number | undefined) ??
            bundle.offboarding.confirmedNoticeDays,
          leadershipNoticeDays: bundle.offboarding.leadershipNoticeDays,
          allowNoticeBuyout:
            (offboardingPatch.allowNoticeBuyout as boolean | undefined) ??
            bundle.offboarding.allowNoticeBuyout,
          allowLeaveOffset: bundle.offboarding.allowLeaveOffset,
          resignationWithdrawalWindowDays: bundle.offboarding.resignationWithdrawalWindowDays,
        });
      }
      return;
    }
  }
}
