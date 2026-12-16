import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../../db/connection.js';
import {
  hrmsTestHeaders,
  signInForTest,
} from '../../../../platform/__tests__/support/testSession.js';

/**
 * HR leave screens are backed by company-wide endpoints. An ordinary employee must be
 * refused on all of them, while HR gets through, so hiding the pages in the UI is never
 * the only protection.
 */
describe.skipIf(!isDatabaseConfigured)('Leave — HR endpoints refuse ordinary employees', () => {
  const app = createApp();
  const companyId = 'comp_demo_01';

  const HR_ROUTES: Array<{ method: 'get' | 'post'; path: string }> = [
    { method: 'get', path: '/api/v1/hrms/leave/requests' },
    { method: 'post', path: '/api/v1/hrms/leave/requests' },
    { method: 'get', path: '/api/v1/hrms/leave/balances' },
    { method: 'get', path: '/api/v1/hrms/leave/calendar' },
    { method: 'get', path: '/api/v1/hrms/leave/approval-stats' },
    { method: 'post', path: '/api/v1/hrms/leave/approvals/bulk-approve' },
    { method: 'get', path: '/api/v1/hrms/leave/employees/emp_demo_003/workspace' },
  ];

  let hr: Record<string, string>;
  let employee: Record<string, string>;

  beforeAll(async () => {
    hr = await hrmsTestHeaders(companyId);
    const token = (await signInForTest('employee@bezent.com')).token;
    employee = { authorization: `Bearer ${token}`, 'x-company-id': companyId };
  });

  it.each(HR_ROUTES)('$method $path: 401 without a session', async ({ method, path }) => {
    const res = await request(app)[method](path).set('x-company-id', companyId).send({});
    expect(res.status).toBe(401);
  });

  it.each(HR_ROUTES)('$method $path: 403 for an ordinary employee', async ({ method, path }) => {
    const res = await request(app)[method](path).set(employee).send({});
    expect(res.status).toBe(403);
  });

  it('lets HR read the same endpoints', async () => {
    const res = await request(app).get('/api/v1/hrms/leave/balances').set(hr);
    expect(res.status).toBe(200);
    expect(res.body.data ?? res.body).toBeDefined();
  });
});
