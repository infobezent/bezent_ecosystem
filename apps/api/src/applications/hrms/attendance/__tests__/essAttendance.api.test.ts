import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceRegularizations,
  attendanceRegularizationSettings,
  employeeAttendance,
  holidayCalendars,
  holidays,
} from '../../../../db/schema.js';
import { essFixture, seedEssApiFixture } from '../../ess/__tests__/support/essApiFixture.js';

describe('ESS Attendance API (Phase 3)', () => {
  const app = createApp();

  const { tenantId, companyId, employeeId } = essFixture;

  let employeeToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    ({ employeeToken } = await seedEssApiFixture());
  });

  describe('Attendance Tracking', () => {
    it('records attendance check-in', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/check-in')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          workLocation: 'office',
          notes: 'Working from Bengaluru HQ',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.checkInTime).toBeDefined();
      expect(res.body.data.status).toBe('present');
    });

    it('rejects duplicate check-in on the same day with 409', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/check-in')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({ workLocation: 'office' });

      expect(res.status).toBe(409);
    });

    it('records attendance check-out', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/check-out')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.checkOutTime).toBeDefined();
    });

    it('rejects duplicate check-out on the same day with 409', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/check-out')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(409);
    });

    const isoDaysAgo = (days: number): string => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - days);
      return d.toISOString().slice(0, 10);
    };

    it('submits an attendance regularization request', async () => {
      const regDate = isoDaysAgo(2);
      if (isDatabaseConfigured) {
        const db = getDb();
        await db
          .insert(attendanceRegularizationSettings)
          .values({
            id: 'reg_set_ess_01',
            tenantId,
            companyId,
            isEnabled: true,
            allowedCorrectionTypes: null,
            submissionWindowDays: 30,
            maxRequestsPerMonth: 20,
          })
          .onDuplicateKeyUpdate({
            set: {
              isEnabled: true,
              allowedCorrectionTypes: null,
              submissionWindowDays: 30,
              maxRequestsPerMonth: 20,
            },
          });
        await db
          .delete(attendanceRegularizations)
          .where(
            and(
              eq(attendanceRegularizations.tenantId, tenantId),
              eq(attendanceRegularizations.companyId, companyId),
              eq(attendanceRegularizations.employeeId, employeeId),
            ),
          );
      }

      const res = await request(app)
        .post('/api/v1/ess/attendance/regularize')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: regDate,
          checkInTime: '09:15',
          checkOutTime: '18:30',
          reason: 'Biometric device scanner glitch',
        });

      expect(res.status).toBe(201);
      expect(['attendance_regularization', 'incorrect_time']).toContain(res.body.data.requestType);
      expect(res.body.data.status).toBe('pending');
    });

    it('rejects a regularization request outside the configured submission window', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/regularize')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: isoDaysAgo(60),
          checkInTime: '09:15',
          checkOutTime: '18:30',
          reason: 'Too old to regularize',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('ineligible');
    });

    it('rejects a regularization request with a malformed date', async () => {
      const res = await request(app)
        .post('/api/v1/ess/attendance/regularize')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: '28/09/2026',
          checkInTime: '09:15',
          checkOutTime: '18:30',
          reason: 'Bad date format',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('Attendance workspace of a future month', () => {
    // January of next year is in another leave year, so its holidays sit in another calendar
    const nextYear = new Date().getUTCFullYear() + 1;
    const month = `${nextYear}-01`;
    const calendarId = `hcal_ess_test_${nextYear}`;
    const getMonth = (value: string) =>
      request(app)
        .get('/api/v1/ess/attendance')
        .query({ month: value })
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

    beforeAll(async () => {
      if (!isDatabaseConfigured) return;
      const db = getDb();
      const [calendar] = await db
        .select({ id: holidayCalendars.id })
        .from(holidayCalendars)
        .where(eq(holidayCalendars.id, calendarId));
      expect(calendar).toBeDefined();
      await db.delete(holidays).where(eq(holidays.calendarId, calendarId));
      await db.insert(holidays).values({
        id: 'hol_ess_future_01',
        tenantId,
        companyId,
        calendarId,
        date: `${month}-26`,
        name: 'Republic Day',
      });
      await db.insert(employeeAttendance).values([
        {
          id: 'att_ess_future_absent',
          tenantId,
          companyId,
          employeeId,
          date: `${month}-12`,
          status: 'absent',
        },
        {
          id: 'att_ess_future_missing',
          tenantId,
          companyId,
          employeeId,
          date: `${month}-13`,
          status: 'present',
          isLate: true,
          isMissingPunch: true,
        },
      ]);
    });

    it('returns the holidays and weekly offs of that month', async () => {
      const res = await getMonth(month);

      expect(res.status).toBe(200);
      expect(res.body.data.calendar.month).toBe(month);
      expect(res.body.data.calendar.holidays).toEqual([
        { date: `${month}-26`, name: 'Republic Day', type: 'mandatory' },
      ]);
      const weekends = Array.from(
        { length: 31 },
        (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`,
      ).filter((d) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
      expect(res.body.data.calendar.weeklyOffs).toEqual(weekends);
    });

    it('never counts or lists a day still to come as absent, late or missing a punch', async () => {
      const res = await getMonth(month);

      expect(res.body.data.summary).toMatchObject({
        presentDays: 0,
        absentDays: 0,
        lateMarksCount: 0,
        missingPunchesCount: 0,
        attendancePercent: 0,
        totalWorkingDays: 0,
      });
      const listed = (res.body.data.history as Array<{ date: string }>).map((r) => r.date);
      expect(listed.filter((d) => d.startsWith(month))).toEqual([]);
    });

    it('rejects a malformed month with 400', async () => {
      expect((await getMonth(`${nextYear}-13`)).status).toBe(400);
    });
  });
});
