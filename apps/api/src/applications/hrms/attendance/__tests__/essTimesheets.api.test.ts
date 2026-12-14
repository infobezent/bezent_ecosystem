import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../../db/connection.js';
import { essFixture, seedEssApiFixture } from '../../ess/__tests__/support/essApiFixture.js';

describe('ESS Timesheets API (Phase 3)', () => {
  const app = createApp();

  const { companyId } = essFixture;

  let employeeToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    ({ employeeToken } = await seedEssApiFixture());
  });

  describe('Timesheets', () => {
    it('rejects timesheet entry with invalid hours (> 24)', async () => {
      const res = await request(app)
        .post('/api/v1/ess/timesheets/log')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: '2026-09-29',
          projectName: 'Project Alpha',
          taskDescription: 'Architecture design',
          hours: 26,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('between 1 and 24');
    });

    it('logs timesheet hours draft', async () => {
      const res = await request(app)
        .post('/api/v1/ess/timesheets/log')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: '2026-09-29',
          projectName: 'BEZENT Core',
          taskDescription: 'Employee Self Service development',
          hours: 8,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.hours).toBe(8);
    });

    it('submits timesheet drafts', async () => {
      const res = await request(app)
        .post('/api/v1/ess/timesheets/submit')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.submittedCount).toBeGreaterThan(0);
    });

    it('updates a draft timesheet entry', async () => {
      // 1. Create a draft entry
      const createRes = await request(app)
        .post('/api/v1/ess/timesheets/log')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: '2026-09-30',
          projectName: 'Initial Project',
          taskDescription: 'Initial task',
          hours: 4,
        });
      expect(createRes.status).toBe(201);
      const entryId = createRes.body.data.id;

      // 2. Update it
      const updateRes = await request(app)
        .patch(`/api/v1/ess/timesheets/${entryId}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          taskDescription: 'Updated task description',
          hours: 6,
        });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.hours).toBe(6);
      expect(updateRes.body.data.taskDescription).toBe('Updated task description');
    });

    it('deletes a draft timesheet entry', async () => {
      // 1. Create draft entry
      const createRes = await request(app)
        .post('/api/v1/ess/timesheets/log')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          date: '2026-09-30',
          projectName: 'To Delete',
          taskDescription: 'Will be deleted',
          hours: 2,
        });
      expect(createRes.status).toBe(201);
      const entryId = createRes.body.data.id;

      // 2. Delete it
      const deleteRes = await request(app)
        .delete(`/api/v1/ess/timesheets/${entryId}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.data.success).toBe(true);

      // 3. Attempting to delete again should fail
      const repeatDelete = await request(app)
        .delete(`/api/v1/ess/timesheets/${entryId}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);
      expect(repeatDelete.status).toBe(400);
    });
  });
});
