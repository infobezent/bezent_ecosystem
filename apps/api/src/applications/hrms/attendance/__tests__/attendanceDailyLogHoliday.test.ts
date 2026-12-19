import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { companies, employees } from '../../../../db/schema.js';
import { AttendanceRepository } from '../repository/attendance.repository.js';

/**
 * Audit ATT-16: with no attendance record, the Daily Log showed a public
 * holiday as Absent, and the employee day detail also showed a weekly off as
 * Absent. Uses a company created for this suite and a fixed holiday lookup.
 *
 * October 2026: the 2nd is a Friday (the holiday here), the 3rd a Saturday,
 * the 5th a Monday.
 */
describe.skipIf(!isDatabaseConfigured)('Daily Log: days without a record (ATT-16)', () => {
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_daily_holiday_test';
  const employeeId = 'emp_att_daily_holiday';
  const repo = new AttendanceRepository();
  const holidays = { resolveHolidayDates: async () => new Set(['2026-10-02']) };

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Daily Log Holiday Test', code: 'DLH' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await db.delete(employees).where(eq(employees.companyId, companyId));
    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      employeeNumber: 'DLH-001',
      firstName: 'Holiday',
      lastName: 'Check',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(employees).where(eq(employees.companyId, companyId));
    await db.delete(companies).where(eq(companies.id, companyId));
  });

  it('shows a public holiday as Holiday in the list, not as a scheduled absence', async () => {
    const result = await repo.getDailyAttendanceLog(
      tenantId,
      companyId,
      { date: '2026-10-02' },
      holidays,
    );

    expect(result.items.find((i) => i.employeeId === employeeId)?.status).toBe('holiday');
    expect(result.counters.absent).toBe(0);
    expect(result.counters.scheduled).toBe(0);
  });

  it('still shows an ordinary working day without a record as Absent', async () => {
    const result = await repo.getDailyAttendanceLog(
      tenantId,
      companyId,
      { date: '2026-10-05' },
      holidays,
    );

    expect(result.items.find((i) => i.employeeId === employeeId)?.status).toBe('absent');
  });

  it('shows a holiday and a weekly off as Holiday in the employee day detail', async () => {
    const holiday = await repo.getEmployeeDailyDetail(
      tenantId,
      companyId,
      employeeId,
      '2026-10-02',
      holidays,
    );
    const weeklyOff = await repo.getEmployeeDailyDetail(
      tenantId,
      companyId,
      employeeId,
      '2026-10-03',
      holidays,
    );
    const workday = await repo.getEmployeeDailyDetail(
      tenantId,
      companyId,
      employeeId,
      '2026-10-05',
      holidays,
    );

    expect(holiday?.attendanceSummary.status).toBe('holiday');
    expect(weeklyOff?.attendanceSummary.status).toBe('holiday');
    expect(workday?.attendanceSummary.status).toBe('absent');
  });
});
