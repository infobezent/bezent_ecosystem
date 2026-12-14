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
  fetchAttendancePoliciesList,
  fetchGeneralSettings as fetchAttendanceGeneralSettings,
  updateAttendancePolicyV1,
  updateGeneralSettings as updateAttendanceGeneralSettings,
} from '../../applications/hrms/attendance/api/attendanceApi';
import {
  fetchWorkforceSettingsBundle,
  updateGeneralSettings as updateWorkforceGeneralSettings,
} from '../../applications/hrms/settings/workforce/api/workforceSettingsApi';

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
      const targetPolicy = policies.find((p) => p.scope === 'company') ?? policies[0];
      if (targetPolicy) {
        const policyPatch: Record<string, unknown> = {};
        if (typeof patch.fullDayThresholdHours === 'number') {
          policyPatch.fullDayThresholdHours = patch.fullDayThresholdHours;
        }
        if (typeof patch.halfDayThresholdHours === 'number') {
          policyPatch.halfDayThresholdHours = patch.halfDayThresholdHours;
        }
        if (typeof patch.gracePeriodMinutes === 'number') {
          policyPatch.gracePeriodMinutes = patch.gracePeriodMinutes;
          if (targetPolicy.classificationRules?.lateArrivalConfig) {
            policyPatch.classificationRules = {
              ...targetPolicy.classificationRules,
              lateArrivalConfig: {
                ...targetPolicy.classificationRules.lateArrivalConfig,
                graceMinutes: patch.gracePeriodMinutes,
              },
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
          await updateAttendancePolicyV1(targetPolicy.id, policyPatch);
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
      await updateWorkforceGeneralSettings({
        ...(bundle.general as unknown as Record<string, unknown>),
        ...patch,
      });
      return;
    }
  }
}
