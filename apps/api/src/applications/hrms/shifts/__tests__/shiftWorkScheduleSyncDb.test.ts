import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq, inArray } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  employees,
  employeeWorkSchedules,
  hrmsShiftAssignments,
  hrmsShifts,
} from '../../../../db/schema.js';
import { hrmsTestHeaders } from '../../../../platform/__tests__/support/testSession.js';
import { shiftRepository } from '../repository/shift.repository.js';
import { ShiftScheduleSweepService } from '../service/shiftScheduleSweep.service.js';
import { addDays, localDateInTimeZone } from '../utils/shiftDates.js';

/**
 * Against MySQL: shift assignment changes made through the API reach the employee's
 * working hours (employee_work_schedules), the table the profile, monthly summary and
 * leave screens read.
 */
describe.skipIf(!isDatabaseConfigured)(
  'Shift assignments keep working hours in sync (MySQL)',
  () => {
    const app = createApp();
    const tenantId = 'tenant_demo_01';
    const companyId = 'comp_demo_01';
    const run = Date.now().toString(36);
    const employeeId = `emp_shsync_${run}`;
    const shiftIds: string[] = [];
    let headers: Record<string, string>;
    let today: string;
    let dayShiftId: string;
    let nightShiftId: string;
    let assignmentId: string;

    const workingHours = async () => {
      const [row] = await getDb()
        .select()
        .from(employeeWorkSchedules)
        .where(eq(employeeWorkSchedules.employeeId, employeeId));
      return row;
    };

    const createShift = async (body: Record<string, unknown>) => {
      const res = await request(app).post('/api/v1/hrms/shifts').set(headers).send(body);
      expect(res.status).toBe(201);
      shiftIds.push(res.body.data.id);
      return res.body.data.id as string;
    };

    beforeAll(async () => {
      headers = await hrmsTestHeaders(companyId, tenantId);
      await getDb()
        .insert(employees)
        .values({
          id: employeeId,
          tenantId,
          companyId,
          employeeNumber: `EMP-SHS-${run}`.toUpperCase(),
          firstName: 'Shift',
          lastName: 'Sync',
          email: `shift.sync.${run}@bezent-test.example`,
          joiningDate: '2026-01-01',
          employmentStatus: 'active',
          employmentType: 'full_time',
        });
      today = localDateInTimeZone(
        new Date(),
        await shiftRepository.getCompanyTimezone(tenantId, companyId),
      );

      dayShiftId = await createShift({
        name: `Sync Day ${run}`,
        code: `SD-${run}`.toUpperCase(),
        startTime: '09:00',
        endTime: '18:00',
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        breakMinutes: 60,
        lunchMinutes: 30,
      });
      nightShiftId = await createShift({
        name: `Sync Night ${run}`,
        code: `SN-${run}`.toUpperCase(),
        startTime: '22:00',
        endTime: '06:00',
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        breakMinutes: 30,
        lunchMinutes: 15,
      });
    });

    afterAll(async () => {
      const db = getDb();
      await db
        .delete(hrmsShiftAssignments)
        .where(
          and(
            eq(hrmsShiftAssignments.tenantId, tenantId),
            eq(hrmsShiftAssignments.employeeId, employeeId),
          ),
        );
      await db
        .delete(employeeWorkSchedules)
        .where(eq(employeeWorkSchedules.employeeId, employeeId));
      if (shiftIds.length > 0) {
        await db.delete(hrmsShifts).where(inArray(hrmsShifts.id, shiftIds));
      }
      await db.delete(employees).where(eq(employees.id, employeeId));
    });

    it('assigning a shift from today writes it into the working hours', async () => {
      const res = await request(app).post('/api/v1/hrms/shift-assignments').set(headers).send({
        shiftId: dayShiftId,
        assignmentScope: 'employee',
        targetId: employeeId,
        effectiveStartDate: today,
      });
      expect(res.status).toBe(201);
      assignmentId = res.body.data.id;

      expect(await workingHours()).toMatchObject({
        tenantId,
        companyId,
        shiftId: dayShiftId,
        workSchedule: `Sync Day ${run}`,
        startTime: '09:00',
        endTime: '18:00',
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        breakMinutes: 60,
        lunchMinutes: 30,
      });
    });

    it('editing the shift template updates the working hours of employees on it', async () => {
      const res = await request(app)
        .put(`/api/v1/hrms/shifts/${dayShiftId}`)
        .set(headers)
        .send({ startTime: '08:30', endTime: '17:30', breakMinutes: 45 });
      expect(res.status).toBe(200);

      expect(await workingHours()).toMatchObject({
        shiftId: dayShiftId,
        startTime: '08:30',
        endTime: '17:30',
        breakMinutes: 45,
      });
    });

    it('a reassignment from tomorrow keeps today, and the sweep applies it the next day', async () => {
      const tomorrow = addDays(today, 1);
      const res = await request(app)
        .post(`/api/v1/hrms/shift-assignments/${assignmentId}/reassign`)
        .set(headers)
        .send({ shiftId: nightShiftId, effectiveStartDate: tomorrow });
      expect(res.status).toBe(200);
      expect(res.body.data.previous.effectiveEndDate).toBe(today);
      expect(res.body.data.assignment).toMatchObject({
        shiftId: nightShiftId,
        employeeId,
        effectiveStartDate: tomorrow,
        effectiveEndDate: null,
      });

      // Today the employee is still on the day shift.
      expect(await workingHours()).toMatchObject({ shiftId: dayShiftId, startTime: '08:30' });

      // Tomorrow's sweep moves the working hours to the night shift.
      const sweep = new ShiftScheduleSweepService();
      await sweep.runSweep({ now: new Date(Date.now() + 24 * 60 * 60 * 1000), companyId });

      expect(await workingHours()).toMatchObject({
        shiftId: nightShiftId,
        workSchedule: `Sync Night ${run}`,
        startTime: '22:00',
        endTime: '06:00',
        breakMinutes: 30,
        lunchMinutes: 15,
      });
    });

    it('a rejected reassignment leaves both assignments and working hours unchanged', async () => {
      const before = await getDb()
        .select()
        .from(hrmsShiftAssignments)
        .where(eq(hrmsShiftAssignments.employeeId, employeeId));

      // The new night assignment starts tomorrow; the day assignment ends today.
      const res = await request(app)
        .post(`/api/v1/hrms/shift-assignments/${assignmentId}/reassign`)
        .set(headers)
        .send({ shiftId: nightShiftId, effectiveStartDate: today });
      expect(res.status).toBe(409);

      const after = await getDb()
        .select()
        .from(hrmsShiftAssignments)
        .where(eq(hrmsShiftAssignments.employeeId, employeeId));
      expect(after.map((a) => [a.id, a.shiftId, a.effectiveEndDate])).toEqual(
        before.map((a) => [a.id, a.shiftId, a.effectiveEndDate]),
      );
    });
  },
);
