import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendancePunches,
  companies,
  employeeAttendance,
  employees,
} from '../../../../db/schema.js';
import {
  hrmsTestHeaders,
  removeHrmsTestAccess,
} from '../../../../platform/__tests__/support/testSession.js';
import {
  AttendanceCalculationService,
  DEFAULT_WORK_SCHEDULE,
} from '../service/attendanceCalculation.service.js';
import { FALLBACK_ATTENDANCE_POLICY } from '../service/attendancePolicy.service.js';

/** Audit ATT-29, ATT-30 and ATT-41: rules that did not work as configured. */
describe('Attendance engine rules', () => {
  const engine = new AttendanceCalculationService();

  it('deducts the whole scheduled break, not at most 60 minutes (ATT-29)', () => {
    const result = engine.calculate({
      date: '2026-10-09', // Friday
      checkInTime: '09:00',
      checkOutTime: '18:30',
      schedule: { ...DEFAULT_WORK_SCHEDULE, endTime: '18:30', breakMinutes: 90 },
      policy: FALLBACK_ATTENDANCE_POLICY,
    });

    // 570 minutes on site minus the 90-minute break
    expect(result.workedMinutes).toBe(480);
    expect(result.status).toBe('present');
  });

  it('"Flag for review" on an extended late arrival holds the day for HR (ATT-30)', () => {
    const result = engine.calculate({
      date: '2026-10-09',
      checkInTime: '10:10', // 70 minutes late
      checkOutTime: '19:10',
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: {
        ...FALLBACK_ATTENDANCE_POLICY,
        classificationRules: {
          lateArrivalConfig: {
            countingMode: 'from_start',
            extendedLateThresholdMinutes: 60,
            extendedLateAction: 'flag_review',
          },
        },
      },
    });

    expect(result.isLate).toBe(true);
    expect(result.status).toBe('present');
    expect(result.processingState).toBe('pending_review');
    expect(result.isPayrollReady).toBe(false);
    expect(result.calculationMetadata.reviewReason).toContain('Late by 70 min');
  });

  it('"Flag for review" on an extended early exit holds the day for HR (ATT-30)', () => {
    const result = engine.calculate({
      date: '2026-10-09',
      checkInTime: '08:00',
      checkOutTime: '16:50', // 70 minutes early
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: {
        ...FALLBACK_ATTENDANCE_POLICY,
        fullDayThresholdHours: '7.00',
        classificationRules: {
          earlyExitConfig: {
            graceMinutes: 0,
            extendedEarlyExitThresholdMinutes: 60,
            extendedEarlyExitAction: 'flag_review',
          },
        },
      },
    });

    expect(result.isEarlyExit).toBe(true);
    expect(result.status).toBe('present');
    expect(result.processingState).toBe('pending_review');
    expect(result.calculationMetadata.reviewReason).toContain('Left 70 min early');
  });

  it('a day under the review threshold is finalized as before (ATT-30)', () => {
    const result = engine.calculate({
      date: '2026-10-09',
      checkInTime: '09:30',
      checkOutTime: '18:30',
      schedule: DEFAULT_WORK_SCHEDULE,
      policy: {
        ...FALLBACK_ATTENDANCE_POLICY,
        classificationRules: {
          lateArrivalConfig: {
            extendedLateThresholdMinutes: 60,
            extendedLateAction: 'flag_review',
          },
        },
      },
    });

    expect(result.processingState).toBe('finalized');
    expect(result.calculationMetadata.reviewReason).toBeUndefined();
  });
});

describe.skipIf(!isDatabaseConfigured)('Correcting a day to absent (ATT-41)', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_engine_rules_test';
  const employeeId = 'emp_att_engine_rules';
  let headers: Record<string, string>;

  const removeCompanyRows = async () => {
    const db = getDb();
    await db.delete(attendancePunches).where(eq(attendancePunches.companyId, companyId));
    await db.delete(employeeAttendance).where(eq(employeeAttendance.companyId, companyId));
    await db.delete(employees).where(eq(employees.companyId, companyId));
  };

  beforeAll(async () => {
    const db = getDb();
    await db
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Engine Rules Test', code: 'ERT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
    headers = await hrmsTestHeaders(companyId, tenantId);
    await db.insert(employees).values({
      id: employeeId,
      tenantId,
      companyId,
      employeeNumber: 'ERT-001',
      firstName: 'Engine',
      lastName: 'Rules',
      email: `${employeeId}@example.com`,
      joiningDate: '2024-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    });
  });

  afterAll(async () => {
    await removeCompanyRows();
    await removeHrmsTestAccess([companyId]);
  });

  it('keeps the time worked visible; the status alone makes the day unpaid', async () => {
    const res = await request(app)
      .post('/api/v1/hrms/attendance/manual-correction')
      .set(headers)
      .send({
        employeeId,
        date: '2026-12-02',
        checkInTime: '09:00',
        checkOutTime: '11:00',
        status: 'absent',
        reason: 'Left after two hours without approval',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('absent');
    expect(res.body.data.workedMinutes).toBe(120);
  });
});
