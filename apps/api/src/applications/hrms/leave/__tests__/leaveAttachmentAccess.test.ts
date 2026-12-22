import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../../../app/server/createApp.js';
import { getDb, isDatabaseConfigured } from '../../../../db/connection.js';
import {
  employeeLeaveRequests,
  employees,
  leaveRequestApprovals,
  leaveTypes,
  users,
} from '../../../../db/schema.js';
import { signInForTest } from '../../../../platform/__tests__/support/testSession.js';

const tenantId = 'tenant_demo_01';
const companyId = 'comp_demo_01';

describe.skipIf(!isDatabaseConfigured)('Leave attachments — who may open the file', () => {
  const app = createApp();
  const requestId = `test_att_${randomUUID().slice(0, 8)}`;
  const key = `tenants/${tenantId}/ess/leave/${requestId}.pdf`;
  const saved = { provider: process.env.STORAGE_PROVIDER, dir: process.env.STORAGE_LOCAL_DIR };
  let dir: string;
  let owner: Record<string, string>;
  let colleague: Record<string, string>;
  let hr: Record<string, string>;
  let colleagueEmployeeId: string;

  const signIn = async (email: string) => ({
    authorization: `Bearer ${(await signInForTest(email)).token}`,
  });
  const employeeIdOf = async (email: string) => {
    const [row] = await getDb()
      .select({ id: employees.id })
      .from(employees)
      .innerJoin(users, eq(users.id, employees.userId))
      .where(and(eq(users.email, email), eq(employees.companyId, companyId)));
    return row!.id;
  };
  const open = (who: Record<string, string>, file = key) =>
    request(app).get(`/api/v1/platform/media/${file}`).set(who);

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent_leave_att_'));
    process.env.STORAGE_PROVIDER = 'local';
    process.env.STORAGE_LOCAL_DIR = dir;
    await fs.mkdir(path.join(dir, path.dirname(key)), { recursive: true });
    await fs.writeFile(path.join(dir, key), '%PDF-1.4 test');

    owner = await signIn('employee@bezent.com');
    colleague = await signIn('kavya.iyer@bezent-demo.example');
    hr = await signIn('hr@bezent.com');
    colleagueEmployeeId = await employeeIdOf('kavya.iyer@bezent-demo.example');

    const [type] = await getDb()
      .select({ id: leaveTypes.id })
      .from(leaveTypes)
      .where(and(eq(leaveTypes.companyId, companyId), eq(leaveTypes.code, 'SL')));
    await getDb()
      .insert(employeeLeaveRequests)
      .values({
        id: requestId,
        tenantId,
        companyId,
        employeeId: await employeeIdOf('employee@bezent.com'),
        leaveTypeId: type!.id,
        startDate: '2025-01-06',
        endDate: '2025-01-06',
        totalDays: '1',
        reason: 'Attachment access test',
        status: 'rejected',
        attachmentName: 'certificate.pdf',
        attachmentStorageKey: key,
      });
  });

  afterAll(async () => {
    await getDb().delete(employeeLeaveRequests).where(eq(employeeLeaveRequests.id, requestId));
    process.env.STORAGE_PROVIDER = saved.provider;
    process.env.STORAGE_LOCAL_DIR = saved.dir;
    if (saved.provider === undefined) delete process.env.STORAGE_PROVIDER;
    if (saved.dir === undefined) delete process.env.STORAGE_LOCAL_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('opens for the employee and for HR, without caching', async () => {
    const mine = await open(owner);
    expect(mine.status).toBe(200);
    expect(mine.headers['cache-control']).toBe('private, no-store');
    expect((await open(hr)).status).toBe(200);
  });

  it('refuses a colleague who has nothing to do with the request', async () => {
    expect((await open(colleague)).status).toBe(403);
    expect((await open(colleague, key.replace('ess/leave', 'ESS/Leave'))).status).toBe(403);
    expect((await open(colleague, key.replace('ess/leave', 'ess//leave'))).status).toBe(400);
    expect((await open(colleague, key.replace('leave/', 'leave./'))).status).toBe(400);
  });

  it('opens for a colleague once they are asked to approve it', async () => {
    await getDb().insert(leaveRequestApprovals).values({
      id: requestId,
      tenantId,
      companyId,
      requestId,
      level: 1,
      approverEmployeeId: colleagueEmployeeId,
      action: 'rejected',
    });
    expect((await open(colleague)).status).toBe(200);
  });
});
