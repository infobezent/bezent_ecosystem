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
  fetchGeneralSettings as fetchAttendanceGeneralSettings,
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
