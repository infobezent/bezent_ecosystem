import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { attendancePolicies, departments } from '../../../../db/schema.js';
import { hrmsTestHeaders } from '../../../../platform/__tests__/support/testSession.js';

/**
 * Publishing rules for attendance policies (audit ATT-06, ATT-20, ATT-22).
 *
 * The policies live on a department created for this suite with no employees,
 * so no other suite's attendance calculations ever resolve them. The tests run
 * in order and share the scope's version history.
 */
describe.skipIf(!isDatabaseConfigured)('Attendance policy publishing', () => {
  const app = createApp();
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_demo_01';
  const deptId = 'dept_att_publish_test';
  const base = '/api/v1/hrms/attendance/settings/policies';
  const today = new Date().toISOString().slice(0, 10);
  const pastDate = '2026-01-05';

  let headers: Record<string, string>;

  const removeScopePolicies = () =>
    getDb()
      .delete(attendancePolicies)
      .where(
        and(
          eq(attendancePolicies.tenantId, tenantId),
          eq(attendancePolicies.companyId, companyId),
          eq(attendancePolicies.scope, 'department'),
          eq(attendancePolicies.scopeId, deptId),
        ),
      );

  const createPolicy = (body: Record<string, unknown> = {}) =>
    request(app)
      .post(base)
      .set(headers)
      .send({
        policyName: 'Publish rules test policy',
        scope: 'department',
        scopeId: deptId,
        ...body,
      });

  const publish = (id: string, effectiveFrom: string) =>
    request(app)
      .post(`${base}/${id}/publish`)
      .set(headers)
      .send({ changeReason: 'Publish rules regression test', effectiveFrom });

  const statusOf = async (id: string) =>
    (await request(app).get(`${base}/${id}`).set(headers)).body.data.status as string;

  beforeAll(async () => {
    headers = await hrmsTestHeaders(companyId, tenantId);
    await getDb()
      .insert(departments)
      .values({ id: deptId, tenantId, companyId, name: 'Policy Publish Test', code: 'PPT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeScopePolicies();
  });

  afterAll(async () => {
    await removeScopePolicies();
    await getDb().delete(departments).where(eq(departments.id, deptId));
  });

  it('creates a policy as a draft when no status is given (ATT-22)', async () => {
    const res = await createPolicy();

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('draft');
  });

  it('replaces a version published earlier today and moves the version number (ATT-06, ATT-20)', async () => {
    const first = await createPolicy();
    const v1 = await publish(first.body.data.id, today);
    expect(v1.status).toBe(200);
    expect(v1.body.data.version).toBe(1);

    const second = await createPolicy({ gracePeriodMinutes: 20 });
    const v2 = await publish(second.body.data.id, today);
    expect(v2.status).toBe(200);
    expect(v2.body.data.version).toBe(2);
    expect(v2.body.data.effectiveFrom).toBe(today);
    expect(v2.body.data.gracePeriodMinutes).toBe(20);

    expect(await statusOf(first.body.data.id)).toBe('archived');
  });

  it('refuses with 409, not 500, to replace a version that took effect in the past (ATT-06)', async () => {
    const first = await createPolicy();
    const published = await publish(first.body.data.id, pastDate);
    expect(published.status).toBe(200);
    expect(published.body.data.version).toBe(3);

    const second = await createPolicy();
    const res = await publish(second.body.data.id, pastDate);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('POLICY_EFFECTIVE_DATE_CONFLICT');
    expect(await statusOf(first.body.data.id)).toBe('published');
    expect(await statusOf(second.body.data.id)).toBe('draft');
  });

  it('publishes a policy created as published under the same rules', async () => {
    const res = await createPolicy({ status: 'published', effectiveFrom: today });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('published');
    expect(res.body.data.version).toBe(4);
  });

  it('publishes through the same rules when a draft is saved as published', async () => {
    const draft = await createPolicy();
    const res = await request(app)
      .put(`${base}/${draft.body.data.id}`)
      .set(headers)
      .send({ status: 'published', effectiveFrom: today });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('published');
    expect(res.body.data.version).toBe(5);
  });

  it('rolls back by publishing the next version of the same scope', async () => {
    const list = await request(app).get(base).set(headers);
    const v3 = (list.body.data as Array<{ id: string; scopeId: string | null; version: number }>)
      .filter((p) => p.scopeId === deptId)
      .find((p) => p.version === 3);
    expect(v3).toBeDefined();

    const res = await request(app).post(`${base}/${v3!.id}/rollback`).set(headers);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('published');
    expect(res.body.data.version).toBe(6);
    expect(res.body.data.scopeId).toBe(deptId);
  });
});
