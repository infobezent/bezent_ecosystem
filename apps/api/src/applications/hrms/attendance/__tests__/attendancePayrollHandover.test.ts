import { describe, it, expect, vi } from 'vitest';
import { AttendanceSettingsService } from '../service/attendanceSettings.service.js';
import type { AttendanceSettingsRepository } from '../repository/attendanceSettings.repository.js';
import type { AttendanceRepository } from '../repository/attendance.repository.js';
import type {
  EffectivePolicyResolution,
  MonthlySummaryDayDetail,
  MonthlySummaryEmployeeRow,
} from '../types/attendance.types.js';

/** Payroll handover rules from audit findings ATT-05 and ATT-35. */
describe('Payroll handover', () => {
  const day = (status: MonthlySummaryDayDetail['status'], isLate = false) =>
    ({
      status,
      checkInTime: null,
      checkOutTime: null,
      workedMinutes: 0,
      isLate,
      isMissingPunch: false,
    }) as MonthlySummaryDayDetail;

  const rows: MonthlySummaryEmployeeRow[] = [
    {
      employeeId: 'emp_strict',
      employeeCode: 'E1',
      employeeName: 'Override Employee',
      departmentId: 'dept_ops',
      departmentName: 'Operations',
      designationName: null,
      days: {
        '2026-11-02': day('present', true),
        '2026-11-03': day('present', true),
        '2026-11-07': day('off'),
      },
      totals: {
        present: 2,
        absent: 0,
        halfDay: 0,
        onLeave: 0,
        holiday: 0,
        weeklyOff: 1,
        onDutyDays: 1.5,
        totalWorkedMinutes: 960,
        totalLateMinutes: 30,
      },
    },
    {
      employeeId: 'emp_regular',
      employeeCode: 'E2',
      employeeName: 'Company Policy Employee',
      departmentId: null,
      departmentName: null,
      designationName: null,
      days: { '2026-11-02': day('present', true) },
      totals: {
        present: 1,
        absent: 0,
        halfDay: 0,
        onLeave: 0,
        holiday: 0,
        weeklyOff: 0,
        totalWorkedMinutes: 480,
        totalLateMinutes: 10,
      },
    },
  ];

  const makeService = (periodStatus: 'open' | 'locked') => {
    const settingsRepo = {
      listPeriods: async () => [
        {
          id: 'per_2026_11',
          periodCode: '2026-11',
          startDate: '2026-11-01',
          endDate: '2026-11-30',
          status: periodStatus,
        },
      ],
      recordAuditLog: async () => {},
      createHandoverBatch: async (_t: string, _c: string, data: Record<string, unknown>) => ({
        id: 'batch_01',
        ...data,
      }),
    } as unknown as AttendanceSettingsRepository;
    const attRepo = {
      getPeriodMatrix: async () => rows,
    } as unknown as AttendanceRepository;
    const service = new AttendanceSettingsService(settingsRepo, attRepo);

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
    // Three days in the period while employed, one of them a weekly off.
    expect(strict.attendanceSummary.scheduledDays).toBe(2);
  });
});
