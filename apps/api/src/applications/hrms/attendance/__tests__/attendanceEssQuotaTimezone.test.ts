import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceGeneralSettings,
  attendanceRegularizationSettings,
  attendanceRegularizations,
  companies,
  employeeAttendance,
  employees,
} from '../../../../db/schema.js';
import { payableDays } from '../service/attendancePayableDays.js';
import { EssAttendanceService } from '../service/essAttendance.service.js';
import { attendanceRegularizationEligibilityService } from '../service/attendanceRegularizationEligibility.service.js';
import type { LeaveService } from '../../leave/service/leave.service.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';

/**
 * Audit ATT-27: ESS showed a monthly regularization quota fixed at 3 and its
 * own payable-day formula. Audit ATT-37: the regularization "today" was the
 * UTC date, so just after local midnight east of UTC it was still yesterday.
 */
describe('Payable days rule (ATT-27)', () => {
  it('counts present, half days as half, leave and holidays', () => {
    expect(payableDays({ presentDays: 18, halfDays: 2, leaveDays: 1, holidayDays: 2 })).toBe(22);
  });
});

describe.skipIf(!isDatabaseConfigured)('ESS summary and regularization dates', () => {
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_ess_quota_test';
  const employeeId = 'emp_att_ess_quota';
  const month = '2026-11';

  const ctx = {
    id: employeeId,
    tenantId,
    companyId,
    employeeNumber: 'EQT-001',
    firstName: 'Quota',
    lastName: 'Check',
    email: `${employeeId}@example.com`,
    departmentId: null,
    designationId: null,
    locationId: null,
    reportingManagerId: null,
    employmentType: 'full_time',
    employmentStatus: 'active',
    joiningDate: '2024-01-01',
  } satisfies EmployeeContext;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db
      .delete(attendanceRegularizations)
      .where(eq(attendanceRegularizations.companyId, companyId));
    await db
      .delete(attendanceRegularizationSettings)
      .where(eq(attendanceRegularizationSettings.companyId, companyId));
    await db
      .delete(attendanceGeneralSettings)
      .where(eq(attendanceGeneralSettings.companyId, companyId));
    await db.delete(employeeAttendance).where(eq(employeeAttendance.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
  };

  const day = (date: string, status: 'present' | 'half_day' | 'holiday') => ({
    id: `att_ess_quota_${date}`,
    tenantId,
    companyId,
    employeeId,
    date,
    status,
    processingState: 'finalized' as const,
    workedMinutes: status === 'present' ? 480 : status === 'half_day' ? 240 : 0,
  });

  const request = (n: number, workday: string) => ({
    id: `reg_ess_quota_${n}`,
    requestNumber: `EQT-REG-${n}`,
    tenantId,
    companyId,
    employeeId,
    workday,
    requestType: 'missing_out' as const,
    reason: 'Forgot to punch out',
  });

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'ESS Quota Test', code: 'EQT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      employeeNumber: 'EQT-001',
      firstName: 'Quota',
      lastName: 'Check',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });
    await db.insert(attendanceGeneralSettings).values({
      id: 'gen_att_ess_quota',
      tenantId,
      companyId,
      timezone: 'Asia/Kolkata',
    });
    await db.insert(attendanceRegularizationSettings).values({
      id: 'regset_att_ess_quota',
      tenantId,
      companyId,
      maxRequestsPerMonth: 5,
      submissionWindowDays: 30,
    });
    await db
      .insert(employeeAttendance)
      .values([
        day('2026-11-02', 'present'),
        day('2026-11-03', 'present'),
        day('2026-11-04', 'half_day'),
        day('2026-11-05', 'holiday'),
      ]);
    await db
      .insert(attendanceRegularizations)
      .values([request(1, '2026-11-02'), request(2, '2026-11-03')]);
  });

  afterEach(() => vi.useRealTimers());

  afterAll(removeCompanyRows);

  it("shows the company's quota and the shared payable days (ATT-27)", async () => {
    // 6 November is a calendar holiday with no attendance record.
    const leave = {
      getWorkspace: vi.fn(async () => ({ requests: [], holidays: [{ date: '2026-11-06' }] })),
    } as unknown as Pick<LeaveService, 'getWorkspace'>;
    const service = new EssAttendanceService(undefined, leave);

    const workspace = await service.getAttendanceWorkspace(ctx, month);

    expect(workspace.summary.regularizationQuotaLimit).toBe(5);
    expect(workspace.summary.regularizationQuotaUsed).toBe(2);
    expect(workspace.summary.holidayDays).toBe(2);
    // 2 present + 1 half day × 0.5 + 2 holidays
    expect(workspace.summary.payableDays).toBe(4.5);
  });

  it("uses the company's date, not the UTC date, for today (ATT-37)", async () => {
    // 00:30 on 10 December in India is still 9 December in UTC.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T19:00:00Z'));

    const result = await attendanceRegularizationEligibilityService.checkEligibility(
      tenantId,
      companyId,
      { employeeId, workday: '2026-12-10', requestType: 'missing_out' },
    );

    expect(result.reasons.join(' ')).not.toContain('future date');
  });
});
