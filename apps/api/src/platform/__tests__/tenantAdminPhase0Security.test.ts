import { describe, it, expect, beforeAll } from 'vitest';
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

describe('Tenant Admin Phase 0: Security & Data Integrity Regression Suite', () => {
  const app = createApp();

  const tenantAId = 'tent_p0_a';
  const tenantBId = 'tent_p0_b';

  const companyA1Id = 'comp_p0_a1';
  const companyASuspId = 'comp_p0_a_susp';
  const companyB1Id = 'comp_p0_b1';

  const taAId = 'usr_p0_ta_a';
  const taAEmail = 'ta-a@p0.example';
  const taA2Id = 'usr_p0_ta_a2';
  const taA2Email = 'ta-a2@p0.example';

  const taBId = 'usr_p0_ta_b';
  const taBEmail = 'ta-b@p0.example';

  const superAdminId = 'usr_p0_sa';
  const superAdminEmail = 'sa@p0.example';

  const foreignUserId = 'usr_p0_foreign';
  const foreignUserEmail = 'foreign@p0.example';

  const foreignInviteEmail = 'foreign-invite@p0.example';
  const foreignInviteUserId = 'usr_p0_foreign_inv';

  const sameTenantUserId = 'usr_p0_same_a';
  const sameTenantUserEmail = 'same-a@p0.example';

  const cancelInviteEmail = 'cancel-inv@p0.example';

  let tokenTaA = '';
  let tokenSa = '';

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    const db = getDb();

    await db
      .insert(tenants)
      .values([
        { id: tenantAId, name: 'Phase 0 Tenant A', maxCompanies: 5, status: 'active' },
        { id: tenantBId, name: 'Phase 0 Tenant B', maxCompanies: 5, status: 'active' },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    await db
      .insert(companies)
      .values([
        {
          id: companyA1Id,
          tenantId: tenantAId,
          name: 'P0 Company A1',
          code: 'P0A1',
          status: 'active',
        },
        {
          id: companyASuspId,
          tenantId: tenantAId,
          name: 'P0 Suspended A',
          code: 'P0AS',
          status: 'suspended',
        },
        {
          id: companyB1Id,
          tenantId: tenantBId,
          name: 'P0 Company B1',
          code: 'P0B1',
          status: 'active',
        },
      ])
      .onDuplicateKeyUpdate({
        set: {
          status: sql`VALUES(status)`,
        },
      });

    const { hash, salt } = hashPassword('P0SecurityTest!123');
    const baseUsers = [
      { id: taAId, email: taAEmail, firstName: 'TA', lastName: 'A1', isSuperAdmin: false },
      { id: taA2Id, email: taA2Email, firstName: 'TA', lastName: 'A2', isSuperAdmin: false },
      { id: taBId, email: taBEmail, firstName: 'TA', lastName: 'B', isSuperAdmin: false },
      {
        id: superAdminId,
        email: superAdminEmail,
        firstName: 'Super',
        lastName: 'Admin',
        isSuperAdmin: true,
      },
      {
        id: foreignUserId,
        email: foreignUserEmail,
        firstName: 'Foreign',
        lastName: 'User',
        isSuperAdmin: false,
      },
      {
        id: foreignInviteUserId,
        email: foreignInviteEmail,
        firstName: 'Foreign',
        lastName: 'Invited',
        isSuperAdmin: false,
      },
      {
        id: sameTenantUserId,
        email: sameTenantUserEmail,
        firstName: 'Same',
        lastName: 'Tenant',
        isSuperAdmin: false,
      },
    ];

    for (const u of baseUsers) {
      await db
        .insert(users)
        .values({
          id: u.id,
          email: u.email,
          passwordHash: hash,
          salt,
          firstName: u.firstName,
          lastName: u.lastName,
          status: 'active',
          isSuperAdmin: u.isSuperAdmin,
        })
        .onDuplicateKeyUpdate({ set: { status: 'active', isSuperAdmin: u.isSuperAdmin } });
    }

    // Bulk 25 members in Tenant A to test >20 lookup & pagination
    for (let i = 1; i <= 25; i++) {
      const uid = `usr_p0_bulk_${i}`;
      const uemail = `bulk-${i}@p0.example`;
      await db
        .insert(users)
        .values({
          id: uid,
          email: uemail,
          passwordHash: hash,
          salt,
          firstName: 'Bulk',
          lastName: `User${String(i).padStart(2, '0')}`,
          status: 'active',
          isSuperAdmin: false,
        })
        .onDuplicateKeyUpdate({ set: { status: 'active' } });

      await db
        .insert(memberships)
        .values({
          id: `mem_p0_bulk_${i}`,
          userId: uid,
          tenantId: tenantAId,
          companyId: companyA1Id,
          role: 'user',
          status: 'active',
        })
        .onDuplicateKeyUpdate({ set: { status: 'active' } });
    }

    await db
      .insert(tenantAdmins)
      .values([
        { id: 'ta_p0_a1', tenantId: tenantAId, userId: taAId, status: 'active', isPrimary: true },
        { id: 'ta_p0_a2', tenantId: tenantAId, userId: taA2Id, status: 'active', isPrimary: false },
        { id: 'ta_p0_b1', tenantId: tenantBId, userId: taBId, status: 'active', isPrimary: true },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    await db
      .insert(memberships)
      .values([
        {
          id: 'mem_p0_foreign_b',
          userId: foreignUserId,
          tenantId: tenantBId,
          companyId: companyB1Id,
          role: 'user',
          status: 'active',
        },
        {
          id: 'mem_p0_same_a',
          userId: sameTenantUserId,
          tenantId: tenantAId,
          companyId: companyA1Id,
          role: 'user',
          status: 'active',
        },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    await db
      .insert(invitations)
      .values({
        id: 'inv_p0_foreign_b',
        tenantId: tenantBId,
        companyId: companyB1Id,
        email: foreignInviteEmail,
        role: 'user',
        token: 'tok_p0_foreign_b',
        status: 'pending',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .onDuplicateKeyUpdate({ set: { status: 'pending' } });

    tokenTaA = (await signInForTest(taAEmail)).token;
    tokenSa = (await signInForTest(superAdminEmail)).token;
  });

  const authTaA = () => ({ Authorization: `Bearer ${tokenTaA}`, 'x-tenant-id': tenantAId });
  const authSa = () => ({ Authorization: `Bearer ${tokenSa}` });

  it('1. Tenant A cannot attach Tenant B user via grantCompanyAccess, assignExistingTenantUser, or updateCompanyUserRole', async () => {
    if (!isDatabaseConfigured) return;

    const r1 = await request(app)
      .post(`/api/v1/tenant-admin/members/${foreignUserId}/companies`)
      .set(authTaA())
      .send({ companyId: companyA1Id, roleCodes: ['user'] });
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('CROSS_TENANT_ACCESS_PROHIBITED');

    const r2 = await request(app)
      .post(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/assign`)
      .set(authTaA())
      .send({ userId: foreignUserId, role: 'member' });
    expect(r2.status).toBe(400);
    expect(r2.body.error.code).toBe('CROSS_TENANT_USER_ASSIGNMENT_PROHIBITED');

    // Foreign Tenant Admin with no membership rows in Tenant B
    const r3 = await request(app)
      .post(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/assign`)
      .set(authTaA())
      .send({ userId: taBId, role: 'member' });
    expect(r3.status).toBe(400);
    expect(r3.body.error.code).toBe('CROSS_TENANT_USER_ASSIGNMENT_PROHIBITED');

    // Orphan role injection attempt on foreign user
    const r4 = await request(app)
      .patch(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/${foreignUserId}/role`)
      .set(authTaA())
      .send({ role: 'company_admin' });
    expect(r4.status).toBe(400);
  });

  it('2. Tenant Admin cannot attach Super Admin accounts to tenant memberships or roles', async () => {
    if (!isDatabaseConfigured) return;

    const r1 = await request(app)
      .post(`/api/v1/tenant-admin/members/${superAdminId}/companies`)
      .set(authTaA())
      .send({ companyId: companyA1Id, roleCodes: ['user'] });
    expect(r1.status).toBe(403);
    expect(r1.body.error.code).toBe('SUPER_ADMIN_ACCOUNT_RESTRICTED');

    const r2 = await request(app)
      .post(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/assign`)
      .set(authTaA())
      .send({ userId: superAdminId, role: 'company_admin' });
    expect(r2.status).toBe(403);
    expect(r2.body.error.code).toBe('SUPER_ADMIN_ACCOUNT_RESTRICTED');

    const r3 = await request(app)
      .post('/api/v1/tenant-admin/admins')
      .set(authTaA())
      .send({ userId: superAdminId });
    expect(r3.status).toBe(403);
    expect(r3.body.error.code).toBe('SUPER_ADMIN_ACCOUNT_RESTRICTED');
  });

  it('3. Foreign tenant pending invitations cannot be reused in Tenant A', async () => {
    if (!isDatabaseConfigured) return;

    const r1 = await request(app)
      .post(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/assign`)
      .set(authTaA())
      .send({ userId: foreignInviteUserId, role: 'member' });
    expect(r1.status).toBe(400);

    const r2 = await request(app)
      .post('/api/v1/tenant-admin/admins')
      .set(authTaA())
      .send({
        newUser: {
          email: foreignInviteEmail,
          firstName: 'Foreign',
          lastName: 'Inv',
        },
      });
    expect(r2.status).toBe(400);
    expect(r2.body.error.code).toBe('CROSS_TENANT_ADMIN_PROHIBITED');
  });

  it('4. Unauthorized role injection without active membership and invalid role codes are rejected', async () => {
    if (!isDatabaseConfigured) return;

    // taA2Id has no membership in companyA1Id -> updateCompanyUserRole must fail with ACTIVE_MEMBERSHIP_REQUIRED
    const r1 = await request(app)
      .patch(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/${taA2Id}/role`)
      .set(authTaA())
      .send({ role: 'company_admin' });
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('ACTIVE_MEMBERSHIP_REQUIRED');

    // Invalid roleCode must be rejected, not silently ignored
    const r2 = await request(app)
      .post(`/api/v1/tenant-admin/members/${sameTenantUserId}/companies/${companyA1Id}/roles`)
      .set(authTaA())
      .send({ roleCodes: ['non_existent_role_xyz'] });
    expect(r2.status).toBe(400);
    expect(r2.body.error.code).toBe('INVALID_ROLE');
  });

  it('5. Cancelled invitations revoke active membership and role assignments', async () => {
    if (!isDatabaseConfigured) return;
    const db = getDb();

    const invRes = await request(app)
      .post(`/api/v1/tenant-admin/companies/${companyA1Id}/access/users/invite`)
      .set(authTaA())
      .send({
        email: cancelInviteEmail,
        firstName: 'Cancel',
        lastName: 'Target',
        role: 'member',
      });
    expect(invRes.status).toBe(201);

    const [invRow] = await db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, tenantAId),
          eq(invitations.companyId, companyA1Id),
          eq(invitations.email, cancelInviteEmail),
          eq(invitations.status, 'pending'),
        ),
      );
    expect(invRow).toBeDefined();

    const cancelRes = await request(app)
      .delete(`/api/v1/tenant-admin/companies/${companyA1Id}/access/invitations/${invRow!.id}`)
      .set(authTaA());
    expect(cancelRes.status).toBe(200);

    const [invitedUser] = await db.select().from(users).where(eq(users.email, cancelInviteEmail));
    expect(invitedUser).toBeDefined();

    const activeMems = await db
      .select()
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, invitedUser!.id),
          eq(memberships.companyId, companyA1Id),
          eq(memberships.status, 'active'),
        ),
      );
    expect(activeMems.length).toBe(0);

    const activeRoles = await db
      .select()
      .from(roleAssignments)
      .where(
        and(
          eq(roleAssignments.userId, invitedUser!.id),
          eq(roleAssignments.companyId, companyA1Id),
          eq(roleAssignments.status, 'active'),
        ),
      );
    expect(activeRoles.length).toBe(0);

    // Re-cancelling an already cancelled invitation must be rejected (INVITATION_NOT_PENDING)
    const retryCancelRes = await request(app)
      .delete(`/api/v1/tenant-admin/companies/${companyA1Id}/access/invitations/${invRow!.id}`)
      .set(authTaA());
    expect(retryCancelRes.status).toBe(400);
    expect(retryCancelRes.body.error.code).toBe('INVITATION_NOT_PENDING');
  });

  it('6. Suspended companies cannot be accessed through legacy member-company routes', async () => {
    if (!isDatabaseConfigured) return;

    const r1 = await request(app)
      .post(`/api/v1/tenant-admin/members/${sameTenantUserId}/companies`)
      .set(authTaA())
      .send({ companyId: companyASuspId, roleCodes: ['user'] });
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .delete(`/api/v1/tenant-admin/members/${sameTenantUserId}/companies/${companyASuspId}`)
      .set(authTaA());
    expect(r2.status).toBe(403);

    const r3 = await request(app)
      .post(`/api/v1/tenant-admin/members/${sameTenantUserId}/companies/${companyASuspId}/roles`)
      .set(authTaA())
      .send({ roleCodes: ['user'] });
    expect(r3.status).toBe(403);
  });

  it('7. Member lookup works beyond 20 users and pagination returns non-overlapping records', async () => {
    if (!isDatabaseConfigured) return;

    const lookupRes = await request(app)
      .get('/api/v1/tenant-admin/members/usr_p0_bulk_1')
      .set(authTaA());
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.id).toBe('usr_p0_bulk_1');

    const page1 = await request(app)
      .get('/api/v1/tenant-admin/members?limit=5&offset=0')
      .set(authTaA());
    const page2 = await request(app)
      .get('/api/v1/tenant-admin/members?limit=5&offset=5')
      .set(authTaA());
    expect(page1.status).toBe(200);
    expect(page2.status).toBe(200);
    expect(page1.body.data.length).toBe(5);
    expect(page2.body.data.length).toBe(5);

    const ids1 = new Set(page1.body.data.map((m: { id: string }) => m.id));
    for (const m of page2.body.data as Array<{ id: string }>) {
      expect(ids1.has(m.id)).toBe(false);
    }

    const badLimit = await request(app)
      .get('/api/v1/tenant-admin/members?limit=abc')
      .set(authTaA());
    expect(badLimit.status).toBe(400);
  });

  it('8. Platform & Tenant Admin endpoints reject invalid payloads and concurrent last-admin removal', async () => {
    if (!isDatabaseConfigured) return;

    const badAssign = await request(app)
      .post('/api/v1/platform/tenant-admins/assign')
      .set(authSa())
      .send({ tenantId: tenantAId, newUser: { email: 'not-an-email' } });
    expect(badAssign.status).toBe(400);

    const badStatus = await request(app)
      .get('/api/v1/platform/tenant-admins?status=invalid_status')
      .set(authSa());
    expect(badStatus.status).toBe(400);

    // Concurrent revocation of taA2Id and taAId: one succeeds, one must fail with CANNOT_REMOVE_LAST_TENANT_ADMIN
    const [resA, resB] = await Promise.all([
      request(app).post(`/api/v1/tenant-admin/admins/${taA2Id}/revoke`).set(authTaA()),
      request(app).post(`/api/v1/tenant-admin/admins/${taAId}/revoke`).set(authTaA()),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 400]);
  });
});
