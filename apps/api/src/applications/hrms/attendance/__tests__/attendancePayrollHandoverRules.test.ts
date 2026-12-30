import { describe, it, expect, vi } from 'vitest';
import { AttendanceSettingsService } from '../service/attendanceSettings.service.js';
import type { AttendanceSettingsRepository } from '../repository/attendanceSettings.repository.js';
import type { EmployeePayrollDays } from '../service/attendancePayrollDays.service.js';
import type { EffectivePolicyResolution } from '../types/attendance.types.js';

/** Payroll handover rules from audit findings ATT-05 and ATT-35. */
describe('Payroll handover', () => {
  const row = (over: Partial<EmployeePayrollDays>): EmployeePayrollDays => ({
    employeeId: 'emp_regular',
    employeeCode: 'E2',
    employeeName: 'Company Policy Employee',
    departmentId: null,
    departmentName: null,
    employmentStatus: 'active',
    employedDays: 30,
    scheduledDays: 21,
    presentDays: 21,
    onDutyDays: 0,
    halfDays: 0,
    absentDays: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    holidayDays: 0,
    weeklyOffDays: 9,
    pendingDays: 0,
    payableDays: 30,
    workedMinutes: 10080,
    lateMinutes: 10,
    lateMarks: 1,
    unresolvedDays: 0,
    ...over,
  });

  const rows = [
    row({
      employeeId: 'emp_strict',
      employeeCode: 'E1',
      employeeName: 'Override Employee',
      departmentId: 'dept_ops',
      departmentName: 'Operations',
      onDutyDays: 1.5,
      lateMinutes: 30,
      lateMarks: 2,
    }),
    row({}),
  ];

  const makeService = (periodStatus: 'open' | 'locked') => {
    const settingsRepo = {
      getPeriodByCode: async () => ({
        id: 'per_2026_11',
        periodCode: '2026-11',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        status: periodStatus,
      }),
      recordAuditLog: async () => {},
      createHandoverBatch: async (_t: string, _c: string, data: Record<string, unknown>) => ({
        id: 'batch_01',
        ...data,
      }),
    } as unknown as AttendanceSettingsRepository;
    const service = new AttendanceSettingsService(settingsRepo, undefined, {
      calculatePeriod: async () => rows,
    });

    // emp_strict has an employee override with a late-mark penalty; everyone
    // else follows the company policy, which has none.
    const resolve = vi
      .spyOn(service, 'resolveEffectivePolicy')
      .mockImplementation(async (_t, _c, employeeId) => {
        const strict = employeeId === 'emp_strict';
        return {
          policy: {
            id: strict ? 'pol_emp_override' : 'pol_company',
            penaltyRules: strict
              ? {
                  enabled: true,
                  lateMarksThreshold: 1,
                  penaltyUnit: 'half_day_deduction',
                  period: 'calendar_month',
                  isRepeating: true,
                }
              : null,
          },
          provenance: {},
          activeOverridesCount: strict ? 1 : 0,
          effectiveDate: '2026-11-30',
        } as unknown as EffectivePolicyResolution;
      });
    return { service, resolve };
  };

  it('refuses a handover for a period that is not locked (ATT-05)', async () => {
    const { service } = makeService('open');

    await expect(
      service.generatePayrollHandover('tenant_01', 'comp_01', '2026-11', 'json'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'PERIOD_NOT_LOCKED' });
  });

  it("applies each employee's policy for the period, not today's company policy (ATT-35)", async () => {
    const { service, resolve } = makeService('locked');

    const { exportData } = await service.generatePayrollHandover(
      'tenant_01',
      'comp_01',
      '2026-11',
      'json',
    );
    const records = JSON.parse(exportData) as Array<{
      employeeId: string;
      penaltyRecommendations: Array<{ policyVersionId: string; dayEquivalentUnits: number }>;
      attendanceSummary: { approvedOdDays: number; scheduledDays: number };
    }>;
    const strict = records.find((r) => r.employeeId === 'emp_strict')!;
    const regular = records.find((r) => r.employeeId === 'emp_regular')!;

    expect(resolve).toHaveBeenCalledWith(
      'tenant_01',
      'comp_01',
      'emp_strict',
      'dept_ops',
      '2026-11-30',
    );
    expect(strict.penaltyRecommendations[0]!.policyVersionId).toBe('pol_emp_override');
    expect(strict.penaltyRecommendations[0]!.dayEquivalentUnits).toBeGreaterThan(0);
    expect(regular.penaltyRecommendations[0]!.policyVersionId).toBe('pol_company');
    expect(regular.penaltyRecommendations[0]!.dayEquivalentUnits).toBe(0);
  });

  it('reports approved on-duty days and working days instead of fixed values', async () => {
    const { service } = makeService('locked');

    const { exportData } = await service.generatePayrollHandover(
      'tenant_01',
      'comp_01',
      '2026-11',
      'json',
    );
    const strict = (
      JSON.parse(exportData) as Array<{
        employeeId: string;
        attendanceSummary: { approvedOdDays: number; scheduledDays: number };
      }>
    ).find((r) => r.employeeId === 'emp_strict')!;

    expect(strict.attendanceSummary.approvedOdDays).toBe(1.5);
    expect(strict.attendanceSummary.scheduledDays).toBe(21);
  });
});
