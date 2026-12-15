import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import { createApp } from '../../../app/server/createApp.js';
import { pingDatabase } from '../../../db/connection.js';

/** The single Overview request returns the same data as the separate list endpoints. */
describe('Workforce Overview endpoint', { timeout: 30_000 }, () => {
  const app = createApp();
  let hrms: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    hrms = request.agent(app).set(await hrmsTestHeaders());
    if (!(await pingDatabase())) throw new Error('MySQL database is unreachable.');
  });

  it('returns every section, matching the individual endpoints', async () => {
    const [overview, employees, actions, documents] = await Promise.all([
      hrms.get('/api/v1/hrms/workforce/overview'),
      hrms.get('/api/v1/hrms/employees').query({ pageSize: 1 }),
      hrms.get('/api/v1/hrms/employee-actions').query({ category: 'separation', pageSize: 100 }),
      hrms.get('/api/v1/hrms/employee-documents').query({ view: 'pending_review', pageSize: 1 }),
    ]);
    expect(overview.status, JSON.stringify(overview.body)).toBe(200);
    const s = overview.body.data;
    for (const key of [
      'total',
      'active',
      'newHires',
      'list',
      'pendingActions',
      'pendingDocuments',
      'expiringDocuments',
      'recentActions',
      'transfers',
      'promotions',
      'separations',
      'pendingTransfers',
      'pendingPromotions',
      'pendingSeparations',
      'requisitions',
    ]) {
      expect(s[key]?.ok, `${key}: ${JSON.stringify(s[key])}`).toBe(true);
    }
    expect(s.total.body.pagination.totalItems).toBe(employees.body.pagination.totalItems);
    expect(s.separations.body.pagination.totalItems).toBe(actions.body.pagination.totalItems);
    expect(s.pendingDocuments.body.pagination.totalItems).toBe(
      documents.body.pagination.totalItems,
    );
  });

  it('applies the department scope to employee sections', async () => {
    const masters = (await hrms.get('/api/v1/hrms/organization/masters')).body.data;
    const departmentId = masters.departments[0]?.id;
    if (!departmentId) return;
    const [overview, employees] = await Promise.all([
      hrms.get('/api/v1/hrms/workforce/overview').query({ departmentId }),
      hrms.get('/api/v1/hrms/employees').query({ departmentId, pageSize: 1 }),
    ]);
    expect(overview.body.data.total.body.pagination.totalItems).toBe(
      employees.body.pagination.totalItems,
    );
  });
});
