import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../../db/connection.js';
import { essNotificationRepository } from '../shared/essNotification.repository.js';
import { essFixture, seedEssApiFixture } from './support/essApiFixture.js';

// ESS shell endpoints: authentication, dashboard, tasks, notifications and
// payslips. Each HRMS module tests its own self-service endpoints in its folder.
describe('Employee Self Service (ESS) Backend API (Phase 3)', () => {
  const app = createApp();

  const { tenantId, companyId, employeeId } = essFixture;

  let employeeToken: string;
  let nonEmployeeToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    ({ employeeToken, nonEmployeeToken } = await seedEssApiFixture());
  });

  describe('ESS Identity & Access Control', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/ess/dashboard');
      expect(res.status).toBe(401);
    });

    it('rejects users without an employee record with 403', async () => {
      const res = await request(app)
        .get('/api/v1/ess/dashboard')
        .set('Authorization', `Bearer ${nonEmployeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(403);
      expect(res.body.error.message).toContain('No eligible employee record');
    });

    it('allows eligible employee to access ESS dashboard', async () => {
      const res = await request(app)
        .get('/api/v1/ess/dashboard')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
      expect(res.body.data.employee.employeeNumber).toBe('EMP-ESS-01');
      expect(res.body.data.todayAttendance).toBeDefined();
      expect(Array.isArray(res.body.data.leaveBalances)).toBe(true);
    });
  });

  describe('Unknown record ids', () => {
    it.each([['patch', '/api/v1/ess/notifications/missing-id/read']] as const)(
      '%s %s answers 404 instead of 500',
      async (method, url) => {
        const res = await request(app)
          [method](url)
          .set('Authorization', `Bearer ${employeeToken}`)
          .set('X-Company-Id', companyId)
          .send({});

        expect(res.status).toBe(404);
      },
    );
  });

  describe('Tasks & Notifications', () => {
    // Module actions (check-in, leave application, document upload...) post to
    // the employee's notification feed. This suite runs on its own, so it posts
    // one itself.
    beforeAll(async () => {
      if (!isDatabaseConfigured) return;
      await essNotificationRepository.createNotification({
        tenantId,
        companyId,
        employeeId,
        title: 'ESS Test Notification',
        message: 'Posted by the ESS shell test suite.',
        type: 'info',
      });
    });

    it('retrieves assigned tasks', async () => {
      const res = await request(app)
        .get('/api/v1/ess/tasks')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data.tasks)).toBe(true);
    });

    it('retrieves notifications and marks them as read', async () => {
      const notifsRes = await request(app)
        .get('/api/v1/ess/notifications')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(notifsRes.status).toBe(200);
      expect(notifsRes.body.data.notifications.length).toBeGreaterThan(0);

      const firstNotif = notifsRes.body.data.notifications[0];
      const readRes = await request(app)
        .patch(`/api/v1/ess/notifications/${firstNotif.id}/read`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(readRes.status).toBe(200);
      expect(readRes.body.data.isRead).toBe(true);

      const readAllRes = await request(app)
        .post('/api/v1/ess/notifications/read-all')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(readAllRes.status).toBe(200);
    });
  });

  describe('Payslips Status (Conditional)', () => {
    it('returns unconfigured status when payroll is not enabled', async () => {
      const res = await request(app)
        .get('/api/v1/ess/payslips')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(false);
      expect(res.body.data.message).toContain('not configured');
    });
  });
});
