import { eq } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { attendancePolicies, type AttendancePolicy } from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import type { UpdateAttendancePolicyInput } from '../types/attendance.types.js';

export const FALLBACK_ATTENDANCE_POLICY: AttendancePolicy = {
  id: 'att_pol_default',
  tenantId: 'default',
  companyId: 'default',
  policyName: 'Default Standard Policy',
  version: 1,
  status: 'published',
  description: 'Default standard attendance policy',
  scope: 'company',
  scopeId: null,
  overridesPriority: 10,
  captureMethods: ['web', 'mobile', 'biometric'],
  breakDeductionMethod: 'scheduled',
  enableLateTracking: true,
  gracePeriodMinutes: 15,
  enableEarlyExitTracking: true,
  halfDayThresholdHours: '4.00',
  fullDayThresholdHours: '8.00',
  missingPunchPolicy: 'flag_exception',
  allowRegularization: true,
  regularizationCutoffDays: 7,
  requiresApproval: true,
  effectiveFrom: '2026-01-01',
  penaltyRules: null,
  odRules: null,
  classificationRules: null,
  overriddenFields: null,
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

import { attendanceSettingsService } from './attendanceSettings.service.js';
import { UNRESOLVED_ATTENDANCE_POLICY_ID } from './attendanceCalculation.service.js';

export class AttendancePolicyService {
  async getEffectivePolicy(
    tenantId: string,
    companyId: string,
    date?: string,
    employeeId?: string,
    departmentId?: string,
  ): Promise<AttendancePolicy> {
    try {
      const resolution = await attendanceSettingsService.resolveEffectivePolicy(
        tenantId,
        companyId,
        employeeId,
        departmentId,
        date,
      );
      return resolution.policy;
    } catch (err) {
      // Calculate with the built-in defaults but say so: the engine holds
      // days calculated this way for review (audit ATT-32).
      console.error(
        `[attendance] Policy resolution failed for company ${companyId}, employee ${employeeId ?? '(any)'}, date ${date ?? '(today)'}; using built-in defaults:`,
        err,
      );
      return {
        ...FALLBACK_ATTENDANCE_POLICY,
        id: UNRESOLVED_ATTENDANCE_POLICY_ID,
        tenantId,
        companyId,
      };
    }
  }

  async getPolicy(tenantId: string, companyId: string): Promise<AttendancePolicy> {
    return this.getEffectivePolicy(tenantId, companyId);
  }

  async updatePolicy(
    tenantId: string,
    companyId: string,
    input: UpdateAttendancePolicyInput,
    userId?: string,
  ): Promise<AttendancePolicy> {
    const existing = await this.getPolicy(tenantId, companyId);

    if (existing.id === UNRESOLVED_ATTENDANCE_POLICY_ID) {
      throw new Error('The attendance policy could not be loaded. Try again.');
    }
    if (existing.id && existing.id !== 'att_pol_default') {
      // Route through attendanceSettingsService to strictly enforce policy immutability on published/archived policies (P0)
      return attendanceSettingsService.updatePolicy(
        tenantId,
        companyId,
        existing.id,
        input,
        userId,
      );
    }

    return attendanceSettingsService.createPolicy(
      tenantId,
      companyId,
      {
        policyName: input.policyName ?? 'Standard Corporate Attendance Policy',
        scope: 'company',
        status: 'draft',
        ...input,
      },
      userId,
    );
  }
}

export const attendancePolicyService = new AttendancePolicyService();
