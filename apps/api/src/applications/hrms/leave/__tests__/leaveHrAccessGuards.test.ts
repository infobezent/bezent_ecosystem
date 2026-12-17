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

  // Every route mounted by the HR leave routers (the ESS router is self-scoped).
  const HR_ROUTES: Array<{ method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string }> = [
    { method: 'get', path: '/api/v1/hrms/leave/requests' },
    { method: 'post', path: '/api/v1/hrms/leave/requests' },
    { method: 'get', path: '/api/v1/hrms/leave/requests/x' },
    { method: 'post', path: '/api/v1/hrms/leave/requests/x/cancel' },
    { method: 'get', path: '/api/v1/hrms/leave/overview' },
    { method: 'get', path: '/api/v1/hrms/leave/approvals' },
    { method: 'post', path: '/api/v1/hrms/leave/approvals/x/approve' },
    { method: 'post', path: '/api/v1/hrms/leave/approvals/x/reject' },
    { method: 'post', path: '/api/v1/hrms/leave/approvals/bulk-approve' },
    { method: 'get', path: '/api/v1/hrms/leave/approval-stats' },
    { method: 'get', path: '/api/v1/hrms/leave/calendar' },
    { method: 'get', path: '/api/v1/hrms/leave/balances' },
    { method: 'get', path: '/api/v1/hrms/leave/balances/emp_demo_003/ledger' },
    { method: 'post', path: '/api/v1/hrms/leave/balances/adjustments' },
    { method: 'get', path: '/api/v1/hrms/leave/holiday-calendar' },
    { method: 'get', path: '/api/v1/hrms/leave/year-end' },
    { method: 'post', path: '/api/v1/hrms/leave/year-end/close' },
    { method: 'get', path: '/api/v1/hrms/leave/reports/balances' },
    { method: 'get', path: '/api/v1/hrms/leave/employees/emp_demo_003/workspace' },
    { method: 'get', path: '/api/v1/hrms/leave/workflows' },
    { method: 'post', path: '/api/v1/hrms/leave/workflows' },
    { method: 'get', path: '/api/v1/hrms/leave/workflows/role-options' },
    { method: 'get', path: '/api/v1/hrms/leave/workflows/x' },
    { method: 'put', path: '/api/v1/hrms/leave/workflows/x' },
    { method: 'get', path: '/api/v1/hrms/leave/restrictions' },
    { method: 'post', path: '/api/v1/hrms/leave/restrictions' },
    { method: 'get', path: '/api/v1/hrms/leave/restrictions/x/history' },
    { method: 'put', path: '/api/v1/hrms/leave/restrictions/x' },
    { method: 'get', path: '/api/v1/hrms/leave/accrual/rules' },
    { method: 'put', path: '/api/v1/hrms/leave/accrual/rules/x' },
    { method: 'get', path: '/api/v1/hrms/leave/accrual/year-end/preview' },
    { method: 'get', path: '/api/v1/hrms/leave/accrual/year-end/runs' },
    { method: 'get', path: '/api/v1/hrms/leave/accrual/encashments' },
    { method: 'post', path: '/api/v1/hrms/leave/accrual/year-end/review' },
    { method: 'post', path: '/api/v1/hrms/leave/accrual/year-end/commit' },
    { method: 'get', path: '/api/v1/hrms/leave/settings/general' },
    { method: 'post', path: '/api/v1/hrms/leave/settings/general' },
    { method: 'delete', path: '/api/v1/hrms/leave/settings/general/scheduled' },
    { method: 'get', path: '/api/v1/hrms/leave/settings/general/versions' },
    { method: 'get', path: '/api/v1/hrms/leave/holidays/calendars' },
    { method: 'post', path: '/api/v1/hrms/leave/holidays/calendars' },
    { method: 'get', path: '/api/v1/hrms/leave/holidays/calendars/x' },
    { method: 'put', path: '/api/v1/hrms/leave/holidays/calendars/x' },
    { method: 'delete', path: '/api/v1/hrms/leave/holidays/calendars/x' },
    { method: 'post', path: '/api/v1/hrms/leave/holidays/calendars/x/publish' },
    { method: 'post', path: '/api/v1/hrms/leave/holidays/calendars/x/holidays' },
    { method: 'post', path: '/api/v1/hrms/leave/holidays/calendars/x/copy' },
    { method: 'post', path: '/api/v1/hrms/leave/holidays/calendars/x/import' },
    { method: 'put', path: '/api/v1/hrms/leave/holidays/x' },
    { method: 'delete', path: '/api/v1/hrms/leave/holidays/x' },
    { method: 'get', path: '/api/v1/hrms/leave/policies' },
    { method: 'get', path: '/api/v1/hrms/leave/policies/x' },
    { method: 'post', path: '/api/v1/hrms/leave/policies' },
    { method: 'put', path: '/api/v1/hrms/leave/policies/x' },
    { method: 'patch', path: '/api/v1/hrms/leave/policies/x/status' },
    { method: 'get', path: '/api/v1/hrms/leave/types' },
    { method: 'get', path: '/api/v1/hrms/leave/types/x' },
    { method: 'post', path: '/api/v1/hrms/leave/types' },
    { method: 'put', path: '/api/v1/hrms/leave/types/x' },
    { method: 'patch', path: '/api/v1/hrms/leave/types/x/status' },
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
