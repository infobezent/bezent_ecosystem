import type { PolicySettingsHost, PolicyTargetModule } from '../../platform/ai';
import {
  fetchRecruitmentSettings,
  updateRecruitmentSettings,
} from '../../applications/hrms/recruitment/api/recruitmentExtendedApi';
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

const HR_SETTINGS_PATH = '/hrms/settings';

/**
 * Leave and Attendance rules live in leave types and in dated policy versions,
 * which this card cannot change correctly, so they are only linked (ADR-032).
 */
async function readCurrent(module: PolicyTargetModule): Promise<Record<string, unknown> | null> {
  switch (module) {
    case 'hiring':
      return { ...(await fetchRecruitmentSettings()) };
    case 'workforce': {
      const { general, probation, offboarding } = await fetchWorkforceSettingsBundle();
      return { ...general, ...probation, ...offboarding };
    }
    default:
      return null;
  }
}

/** Merges the chosen values onto the module's current settings before saving. */
async function save(module: PolicyTargetModule, patch: Record<string, unknown>): Promise<void> {
  switch (module) {
    case 'hiring': {
      const current = await fetchRecruitmentSettings();
      await updateRecruitmentSettings({ ...current, ...patch });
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
    default:
      throw new Error('These settings can only be changed on their settings page.');
  }
}

/** Joins policy suggestions in BEZENT AI to the HRMS settings they change. */
export const policySettings: PolicySettingsHost = {
  readCurrent,
  save,
  pagePath: (module) => `${HR_SETTINGS_PATH}?module=${module}`,
};
