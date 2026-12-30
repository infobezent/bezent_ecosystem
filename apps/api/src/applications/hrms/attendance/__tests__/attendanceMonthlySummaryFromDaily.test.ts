import { describe, it, expect } from 'vitest';
import { AttendanceMonthlySummaryEngineService } from '../service/attendanceMonthlySummaryEngine.service.js';
import type { AttendanceMonthlySummaryRepository } from '../repository/attendanceMonthlySummary.repository.js';

/**
 * Audit ATT-10/16: the monthly summary classified days with fixed 480/240
 * minute cut-offs, counted a half-day leave as a full day, assumed 8 scheduled
 * hours, and saw a holiday only when an attendance row existed.
 *
 * October 2026: the 2nd is a Friday, the 3rd and 4th a weekend; 22 weekdays.
 * Every case runs on past days, so none is "upcoming".
 */
type Sources = Awaited<
  ReturnType<AttendanceMonthlySummaryRepository['getDailySourcesForEmployeeMonth']>
>;

const tenantId = 'tenant_unit';
const companyId = 'comp_unit';
const employeeId = 'emp_unit';
const month = '2026-10';

function sources(overrides: Partial<Sources> = {}): Sources {
  return {
    dailyRecords: [],
    odWorkdays: [],
    leaveRequests: [],
    regularizations: [],
    exceptions: [],
    punches: [],
    periods: [],
    overtimeRequests: [],
    overtimePolicies: [],
    holidays: [],
    schedule: {
      employeeId,
      tenantId,
      companyId,
      workingCalendar: 'general',
      workSchedule: 'General',
      workingDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
      startTime: '09:00',
      endTime: '18:00',
      breakMinutes: 60,
      lunchMinutes: 0,
      timeZone: 'UTC',
      updatedAt: new Date(),
    },
    ...overrides,
  } as Sources;
}

function dayRecord(date: string, status: string, workedMinutes: number) {
  return {
    id: `att_${date}`,
    tenantId,
    companyId,
    employeeId,
    date,
    status,
    workedMinutes,
    lateMinutes: 0,
    earlyMinutes: 0,
    checkInTime: '09:00:00',
    checkOutTime: '18:00:00',
  } as unknown as Sources['dailyRecords'][number];
}

async function calculate(src: Sources) {
  const engine = new AttendanceMonthlySummaryEngineService({
    getSummaryByEmployeeMonth: async () => null,
  } as unknown as AttendanceMonthlySummaryRepository);
  return engine.calculateEmployeeMonth(tenantId, companyId, employeeId, month, {
    prefetchedSources: src,
    prefetchedJoiningDate: '2024-01-01',
  });
}

describe('Monthly summary built from daily statuses (ATT-10/16)', () => {
  it('counts a public holiday with no attendance row as a holiday, not an absence', async () => {
    const result = await calculate(
      sources({
        holidays: [
          { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'mandatory' },
          { date: '2026-10-05', name: 'Optional day', type: 'optional' },
        ] as unknown as Sources['holidays'],
      }),
    );

    expect(result.dailyRecords.find((d) => d.date === '2026-10-02')?.classification).toBe(
      'holiday',
    );
    expect(result.summaryData.holidayDays).toBe(1);
    expect(result.summaryData.scheduledDays).toBe(21);
    expect(Number(result.summaryData.absentDays)).toBe(21);
  });

  it('uses the stored daily status instead of fixed 480/240 minute cut-offs', async () => {
    const result = await calculate(
      sources({
        dailyRecords: [
          // Half day by the policy (e.g. a long shift), though over 480 minutes.
          dayRecord('2026-10-05', 'half_day', 500),
          // Absent by the below-minimum action, though over 240 minutes.
          dayRecord('2026-10-06', 'absent', 300),
        ],
      }),
    );

    const byDate = new Map(result.dailyRecords.map((d) => [d.date, d.classification]));
    expect(byDate.get('2026-10-05')).toBe('half_day');
    expect(byDate.get('2026-10-06')).toBe('absent');
    expect(Number(result.summaryData.presentDays)).toBe(0.5);
  });

  it('counts a half-day leave session as half a day', async () => {
    const result = await calculate(
      sources({
        leaveRequests: [
          {
            id: 'lr_unit',
            startDate: '2026-10-07',
            endDate: '2026-10-07',
            session: 'first_half',
            totalDays: '0.50',
            leaveTypeCode: 'CL',
          } as unknown as Sources['leaveRequests'][number],
        ],
      }),
    );

    const day = result.dailyRecords.find((d) => d.date === '2026-10-07');
    expect(day?.classification).toBe('on_leave');
    expect(day?.leaveType).toBe('CL');
    expect(day?.leaveMinutes).toBe(240);
    expect(Number(result.summaryData.leaveDays)).toBe(0.5);
    expect(Number(result.summaryData.absentDays)).toBe(21.5);
  });

  it('keeps a day marked on leave as leave when no request is on file', async () => {
    const result = await calculate(
      sources({ dailyRecords: [dayRecord('2026-10-07', 'on_leave', 0)] }),
    );

    expect(result.dailyRecords.find((d) => d.date === '2026-10-07')?.classification).toBe(
      'on_leave',
    );
    expect(Number(result.summaryData.leaveDays)).toBe(1);
  });

  it("uses the shift's net minutes as the scheduled minutes", async () => {
    const base = sources();
    const result = await calculate(
      sources({ schedule: { ...base.schedule!, startTime: '08:00', endTime: '18:00' } }),
    );

    expect(result.summaryData.scheduledDays).toBe(22);
    expect(result.summaryData.scheduledMinutes).toBe(22 * 540);
  });
});
