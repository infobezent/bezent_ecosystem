import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { companies, employeeAttendance, employees } from '../../../../db/schema.js';
import {
  AttendanceCalculationService,
  DEFAULT_WORK_SCHEDULE,
  UNRESOLVED_ATTENDANCE_POLICY_ID,
} from '../service/attendanceCalculation.service.js';
import {
  AttendancePolicyService,
  FALLBACK_ATTENDANCE_POLICY,
} from '../service/attendancePolicy.service.js';
import { attendanceSettingsService } from '../service/attendanceSettings.service.js';
import { AttendanceHolidayService } from '../service/attendanceHoliday.service.js';
import { AttendanceOvertimeService } from '../service/attendanceOvertime.service.js';
import { AttendanceCompOffService } from '../service/attendanceCompOff.service.js';
import type { LeaveHolidaysService } from '../../leave/service/leaveHolidays.service.js';
import type { AttendancePolicy } from '../../../../db/schema.js';

/**
 * Audit ATT-32: when the policy or the holiday calendar could not be read,
 * days were calculated on built-in defaults ("no holiday") and finalized
 * without a trace. Audit ATT-31: the overtime and comp-off baselines read
 * whichever published policy the database returned first.
 */
describe('Days calculated on a guess are held for review (ATT-32)', () => {
  const engine = new AttendanceCalculationService();
  const unresolved = { ...FALLBACK_ATTENDANCE_POLICY, id: UNRESOLVED_ATTENDANCE_POLICY_ID };

  afterEach(() => vi.restoreAllMocks());

  it('holds a day calculated with the built-in policy after a resolution error', () => {
    const result = engine.calculate({
      date: '2026-10-09',
      checkInTime: '09:00',
      checkOutTime: '18:00',
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: unresolved,
    });

    expect(result.status).toBe('present');
    expect(result.processingState).toBe('pending_review');
    expect(result.isPayrollReady).toBe(false);
    expect(result.calculationMetadata.reviewReason).toContain('policy could not be loaded');
  });

  it('holds an absent day when the holiday calendar could not be read', () => {
    const result = engine.calculate({
      date: '2026-10-09',
      checkInTime: null,
      checkOutTime: null,
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: FALLBACK_ATTENDANCE_POLICY,
      holidayLookupFailed: true,
    });

    expect(result.status).toBe('absent');
    expect(result.processingState).toBe('pending_review');
    expect(result.calculationMetadata.reviewReason).toContain('Holiday calendar could not be read');
  });

  it('leaves leave days and normal days alone', () => {
    const leave = engine.calculate({
      date: '2026-10-09',
      checkInTime: null,
      checkOutTime: null,
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: FALLBACK_ATTENDANCE_POLICY,
      isOnApprovedLeave: true,
      holidayLookupFailed: true,
    });
    const normal = engine.calculate({
      date: '2026-10-09',
      checkInTime: '09:00',
      checkOutTime: '18:00',
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: FALLBACK_ATTENDANCE_POLICY,
    });

    expect(leave.processingState).toBe('finalized');
    expect(normal.processingState).toBe('finalized');
  });

  it('logs a policy resolution error and marks the returned policy', async () => {
    vi.spyOn(attendanceSettingsService, 'resolveEffectivePolicy').mockRejectedValue(
      new Error('connection lost'),
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const policy = await new AttendancePolicyService().getEffectivePolicy(
      'tenant_x',
      'comp_x',
      '2026-10-09',
      'emp_x',
    );

    expect(policy.id).toBe(UNRESOLVED_ATTENDANCE_POLICY_ID);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('Policy resolution failed'),
      expect.any(Error),
    );
  });

  it.skipIf(!isDatabaseConfigured)(
    'reports a failed holiday lookup instead of "no holiday"',
    async () => {
      const failing = {
        resolveForEmployee: vi.fn().mockRejectedValue(new Error('calendar table missing')),
      } as unknown as LeaveHolidaysService;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const missing = {
        resolveForEmployee: vi.fn().mockResolvedValue(null),
      } as unknown as LeaveHolidaysService;

      const failed = await new AttendanceHolidayService(failing).resolveHolidayForEmployee(
        'tenant_x',
        'comp_x',
        'emp_x',
        '2026-10-09',
      );
      const none = await new AttendanceHolidayService(missing).resolveHolidayForEmployee(
        'tenant_x',
        'comp_x',
        'emp_x',
        '2026-10-09',
      );

      expect(failed).toMatchObject({ isHoliday: false, lookupFailed: true });
      expect(none.lookupFailed).toBeUndefined();
    },
  );
});

describe.skipIf(!isDatabaseConfigured)(
  "Overtime and comp-off use the employee's effective policy (ATT-31)",
  () => {
    const tenantId = 'tenant_demo_01';
    const companyId = 'comp_att_policy_resolution_test';
    const employeeId = 'emp_att_policy_resolution';
    const workDate = '2026-12-02'; // Wednesday

    // A six-hour full day that only this employee's effective policy has
    const policyService = {
      getEffectivePolicy: vi.fn(async () => ({
        ...FALLBACK_ATTENDANCE_POLICY,
        id: 'att_pol_employee_override',
        fullDayThresholdHours: '6.00',
        halfDayThresholdHours: '3.00',
      })) as unknown as (...args: unknown[]) => Promise<AttendancePolicy>,
    };

    const removeCompanyRows = async () => {
      const db = getDb();
      await db.delete(employeeAttendance).where(eq(employeeAttendance.companyId, companyId));
      await db.delete(employees).where(eq(employees.companyId, companyId));
    };

    beforeAll(async () => {
      const db = getDb();
      await db
        .insert(companies)
        .values({ id: companyId, tenantId, name: 'Policy Resolution Test', code: 'PRT' })
        .onDuplicateKeyUpdate({ set: { status: 'active' } });
      await removeCompanyRows();
      await db.insert(employees).values({
        id: employeeId,
        tenantId,
        companyId,
        employeeNumber: 'PRT-001',
        firstName: 'Policy',
        lastName: 'Resolution',
        email: `${employeeId}@example.com`,
        joiningDate: '2024-01-01',
        employmentStatus: 'active',
        employmentType: 'full_time',
      });
      await db.insert(employeeAttendance).values({
        id: 'att_policy_resolution_day',
        tenantId,
        companyId,
        employeeId,
        date: workDate,
        checkInTime: '09:00:00',
        checkOutTime: '16:00:00',
        status: 'present',
        processingState: 'finalized',
        workedMinutes: 420,
      });
    });

    afterAll(removeCompanyRows);

    it('overtime counts from the effective full day', async () => {
      const service = new AttendanceOvertimeService(undefined, undefined, policyService);
      const { context } = await service.getWorkdayContext(
        tenantId,
        companyId,
        employeeId,
        workDate,
      );

      expect(policyService.getEffectivePolicy).toHaveBeenCalledWith(
        tenantId,
        companyId,
        workDate,
        employeeId,
      );
      expect(context.scheduledMinutes).toBe(360);
    });

    it('comp-off counts from the effective full day', async () => {
      const service = new AttendanceCompOffService(undefined, undefined, undefined, policyService);
      const { context } = await service.getWorkdayContext(
        tenantId,
        companyId,
        employeeId,
        workDate,
      );

      expect(context.scheduledMinutes).toBe(360);
    });
  },
);
