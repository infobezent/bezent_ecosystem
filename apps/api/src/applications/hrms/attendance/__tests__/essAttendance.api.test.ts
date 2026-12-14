import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceRegularizations,
  attendanceRegularizationSettings,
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
});
