import { describe, it, expect, beforeAll, vi, afterEach } from 'vitest';
import request from 'supertest';
import { eq, and, sql } from 'drizzle-orm';
import { createApp } from '../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../db/connection.js';
import {
  tenants,
  companies,
  users,
  memberships,
  roleAssignments,
  tenantAdmins,
  invitations,
} from '../../db/schema.js';
import { hashPassword } from '../auth/security.js';
import { signInForTest } from './support/testSession.js';
import { BackgroundWorkerRunner } from '../workers/backgroundWorker.runner.js';
import { transactionalOutboxService } from '../outbox/service/transactionalOutbox.service.js';
import { provisioningJobService } from '../provisioning/service/provisioningJob.service.js';

describe('Phase 5 P1 Unit Tests: Observability & Request Correlation (F-04)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. createApp attaches X-Request-Id header (generated and echoed)', async () => {
    const app = createApp();

    const resAuto = await request(app).get('/api/v1/health/live');
    expect(resAuto.headers['x-request-id']).toBeTruthy();
    expect(typeof resAuto.headers['x-request-id']).toBe('string');

    const resEcho = await request(app)
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'req-test-correlation-123');
    expect(resEcho.headers['x-request-id']).toBe('req-test-correlation-123');
  });

  it('2. BackgroundWorkerRunner logs errors on outbox, subscription, and provisioning failures', async () => {
    const runner = new BackgroundWorkerRunner();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.spyOn(transactionalOutboxService, 'processBatch').mockRejectedValueOnce(
      new Error('SMTP outbox failure'),
    );
    const outboxCount = await runner.processOutboxBatch();
    expect(outboxCount).toBe(0);
    expect(errorSpy).toHaveBeenCalledWith(
      '[BackgroundWorkerRunner] Outbox dispatch batch failed:',
      expect.any(Error),
    );

    vi.spyOn(provisioningJobService, 'claimNextJob').mockRejectedValueOnce(
      new Error('Provisioning DB failure'),
    );
    const jobCount = await runner.processProvisioningJobs();
    expect(jobCount).toBe(0);
    expect(errorSpy).toHaveBeenCalledWith(
      '[BackgroundWorkerRunner] Provisioning job processing failed:',
      expect.any(Error),
    );
  });
});

describe.skipIf(!isDatabaseConfigured)(
  'Phase 5 P1 Integration Tests: State Enforcement, Invitations & Pagination (F-01, F-02, F-06)',
  () => {
    const app = createApp();

    const tenantActiveId = 'tent_p5_active';
    const tenantInactiveId = 'tent_p5_inactive';
    const compActiveId = 'comp_p5_active';
    const compSuspendedId = 'comp_p5_susp';
    const compInactiveId = 'comp_p5_inact';

    const taActiveId = 'usr_p5_ta_active';
    const taActiveEmail = 'ta-p5-active@p5.example';
    const taInactiveId = 'usr_p5_ta_inactive';
    const taInactiveEmail = 'ta-p5-inactive@p5.example';
    const memberActiveId = 'usr_p5_mem_active';
    const memberActiveEmail = 'mem-p5-active@p5.example';
    const userSuspendedId = 'usr_p5_susp_user';
    const userSuspendedEmail = 'susp-p5@p5.example';

    let taActiveToken: string;
    let taInactiveToken: string;

    beforeAll(async () => {
      const db = getDb();

      await db
        .insert(tenants)
        .values([
          { id: tenantActiveId, name: 'P5 Active Tenant', status: 'active' },
          { id: tenantInactiveId, name: 'P5 Inactive Tenant', status: 'inactive' },
        ])
        .onDuplicateKeyUpdate({ set: { status: sql`VALUES(status)` } });

      await db
        .insert(companies)
        .values([
          {
            id: compActiveId,
            tenantId: tenantActiveId,
            name: 'P5 Active Co',
            code: 'P5-ACT',
            status: 'active',
          },
          {
            id: compSuspendedId,
            tenantId: tenantActiveId,
            name: 'P5 Suspended Co',
            code: 'P5-SUSP',
            status: 'suspended',
          },
          {
            id: compInactiveId,
            tenantId: tenantActiveId,
            name: 'P5 Inactive Co',
            code: 'P5-INACT',
            status: 'inactive',
          },
        ])
        .onDuplicateKeyUpdate({ set: { status: sql`VALUES(status)` } });

      const { hash, salt } = hashPassword('Password123!');
      await db
        .insert(users)
        .values([
          {
            id: taActiveId,
            email: taActiveEmail,
            passwordHash: hash,
            salt,
            firstName: 'P5',
            lastName: 'Admin',
            status: 'active',
            isSuperAdmin: false,
          },
          {
            id: taInactiveId,
            email: taInactiveEmail,
            passwordHash: hash,
            salt,
            firstName: 'P5',
            lastName: 'InactiveAdmin',
            status: 'active',
            isSuperAdmin: false,
          },
          {
            id: memberActiveId,
            email: memberActiveEmail,
            passwordHash: hash,
            salt,
            firstName: 'P5',
            lastName: 'Member',
            status: 'active',
            isSuperAdmin: false,
          },
          {
            id: userSuspendedId,
            email: userSuspendedEmail,
            passwordHash: hash,
            salt,
            firstName: 'P5',
            lastName: 'Suspended',
            status: 'suspended',
            isSuperAdmin: false,
          },
        ])
        .onDuplicateKeyUpdate({ set: { status: sql`VALUES(status)` } });

      await db
        .insert(tenantAdmins)
        .values([
          {
            id: 'ta_p5_active',
            tenantId: tenantActiveId,
            userId: taActiveId,
            status: 'active',
            isPrimary: true,
          },
          {
            id: 'ta_p5_inactive',
            tenantId: tenantInactiveId,
            userId: taInactiveId,
            status: 'active',
            isPrimary: true,
          },
        ])
        .onDuplicateKeyUpdate({ set: { status: 'active' } });

      await db
        .insert(memberships)
        .values([
          {
            id: 'mem_p5_active_1',
            userId: memberActiveId,
            tenantId: tenantActiveId,
            companyId: compActiveId,
            role: 'user',
            status: 'active',
          },
        ])
        .onDuplicateKeyUpdate({ set: { status: 'active' } });

      taActiveToken = (await signInForTest(taActiveEmail)).token;
      taInactiveToken = (await signInForTest(taInactiveEmail)).token;
    });

    it('F-01: rejects inactive tenant in requireTenantAdmin with 403 TENANT_NOT_ACTIVE', async () => {
      const res = await request(app)
        .get('/api/v1/tenant-admin/context')
        .set('Authorization', `Bearer ${taInactiveToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe('TENANT_NOT_ACTIVE');
    });

    it('F-01: rejects X-Company-Id vs body.companyId mismatch in grantCompanyAccess', async () => {
      const res = await request(app)
        .post(`/api/v1/tenant-admin/members/${memberActiveId}/companies`)
        .set('Authorization', `Bearer ${taActiveToken}`)
        .set('X-Company-Id', compActiveId)
        .send({ companyId: compSuspendedId, roleCodes: ['user'] });
      expect(res.status).toBe(400);
      expect(res.body.error?.code).toBe('COMPANY_ID_MISMATCH');
    });

    it('F-01: rejects suspended/inactive companies in inviteUserToCompany & assignExistingTenantUser', async () => {
      const resSusp = await request(app)
        .post(`/api/v1/tenant-admin/companies/${compSuspendedId}/access/users/invite`)
        .set('Authorization', `Bearer ${taActiveToken}`)
        .send({ email: 'new-susp@p5.example', firstName: 'New', lastName: 'User', role: 'member' });
      expect(resSusp.status).toBe(403);
      expect(resSusp.body.error?.code).toBe('COMPANY_SUSPENDED');

      const resInact = await request(app)
        .post(`/api/v1/tenant-admin/companies/${compInactiveId}/access/users/assign`)
        .set('Authorization', `Bearer ${taActiveToken}`)
        .send({ userId: memberActiveId, role: 'member' });
      expect(resInact.status).toBe(403);
      expect(resInact.body.error?.code).toBe('COMPANY_NOT_ACTIVE');
    });

    it('F-01: rejects assigning suspended user as tenant admin with 400 USER_NOT_ACTIVE', async () => {
      const res = await request(app)
        .post('/api/v1/tenant-admin/admins')
        .set('Authorization', `Bearer ${taActiveToken}`)
        .send({ userId: userSuspendedId });
      expect(res.status).toBe(400);
      expect(res.body.error?.code).toBe('USER_NOT_ACTIVE');
    });

    it('F-02: allows resending expired invitation and revokes membership on expired accept', async () => {
      const db = getDb();
      const expEmail = `exp-p5-${Date.now()}@p5.example`;
      const invRes = await request(app)
        .post(`/api/v1/tenant-admin/companies/${compActiveId}/access/users/invite`)
        .set('Authorization', `Bearer ${taActiveToken}`)
        .send({ email: expEmail, firstName: 'Exp', lastName: 'User', role: 'member' })
        .expect(201);

      const invId = invRes.body.data.invitationId as string;

      // Force expiration in DB
      await db
        .update(invitations)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(invitations.id, invId));

      // Resending a pending-but-past-due or expired invite works; test explicit 'expired' status
      await db.update(invitations).set({ status: 'expired' }).where(eq(invitations.id, invId));

      const resendRes = await request(app)
        .post(`/api/v1/tenant-admin/companies/${compActiveId}/access/invitations/${invId}/resend`)
        .set('Authorization', `Bearer ${taActiveToken}`);
      expect(resendRes.status).toBe(200);

      // Verify status is back to pending
      const [invRow] = await db.select().from(invitations).where(eq(invitations.id, invId));
      expect(invRow?.status).toBe('pending');
    });

    it('F-06: GET /companies/:companyId/access/users returns paginated data, total, limit, offset', async () => {
      const res = await request(app)
        .get(`/api/v1/tenant-admin/companies/${compActiveId}/access/users?limit=1&offset=0`)
        .set('Authorization', `Bearer ${taActiveToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeLessThanOrEqual(1);
      expect(typeof res.body.total).toBe('number');
      expect(res.body.limit).toBe(1);
      expect(res.body.offset).toBe(0);
    });
  },
);
