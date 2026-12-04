import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { createApp } from '../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../db/connection.js';
import {
  tenants,
  companies,
  users,
  roles,
  roleAssignments,
  rolePermissions,
  invitations,
} from '../../db/schema.js';
import { hashPassword } from '../auth/security.js';
import { signInForTest } from './support/testSession.js';
import { tenantAdminService } from '../tenant-admin/service/tenantAdmin.service.js';

describe('Tenant-wide Access Directory: Invitations & Roles', () => {
  const app = createApp();

  const tenantId = 'tent_tad_dir_test';
  const otherTenantId = 'tent_tad_dir_other';
  const companyId = 'comp_tad_dir_test';
  const otherCompanyId = 'comp_tad_dir_other';

  const tenantAdminId = 'usr_tad_dir_admin';
  const tenantAdminEmail = 'tad_dir_admin@tad-dir-test.example';
  const memberId = 'usr_tad_dir_member';
  const memberEmail = 'tad_dir_member@tad-dir-test.example';

  const customRoleId = 'role_tad_dir_custom';
  const invitationId = 'inv_tad_dir_test';
  const otherInvitationId = 'inv_tad_dir_other';

  let tenantAdminToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    const db = getDb();

    await db
      .insert(tenants)
      .values([
        { id: tenantId, name: 'TAD Directory Test Tenant', status: 'active' },
        { id: otherTenantId, name: 'TAD Directory Other Tenant', status: 'active' },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    await db
      .insert(companies)
      .values([
        { id: companyId, tenantId, name: 'TAD Directory Co', code: 'TADDIRCO', status: 'active' },
        {
          id: otherCompanyId,
          tenantId: otherTenantId,
          name: 'TAD Directory Other Co',
          code: 'TADDIROTHER',
          status: 'active',
        },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    const pwd = hashPassword('TestPassword2026!');
    await db
      .insert(users)
      .values([
        {
          id: tenantAdminId,
          email: tenantAdminEmail,
          passwordHash: pwd.hash,
          salt: pwd.salt,
          firstName: 'Tad',
          lastName: 'DirAdmin',
          status: 'active',
          isSuperAdmin: false,
        },
        {
          id: memberId,
          email: memberEmail,
          passwordHash: pwd.hash,
          salt: pwd.salt,
          firstName: 'Tad',
          lastName: 'DirMember',
          status: 'active',
          isSuperAdmin: false,
        },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active', isSuperAdmin: false } });

    // A custom company role, plus a system role assignment, both in `tenantId`.
    await db
      .insert(roles)
      .values({
        id: customRoleId,
        tenantId,
        companyId,
        code: 'custom_ops_lead',
        name: 'Ops Lead',
        description: 'Custom operations lead role for the directory test.',
        moduleCode: null,
        isSystem: false,
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    await db
      .insert(rolePermissions)
      .values({
        id: 'rp_tad_dir_custom',
        tenantId,
        companyId,
        roleId: customRoleId,
        permissionId: 'company.users.view',
      })
      .onDuplicateKeyUpdate({ set: { permissionId: 'company.users.view' } });

    await db
      .insert(roleAssignments)
      .values([
        {
          id: 'ra_tad_dir_custom',
          userId: memberId,
          roleId: customRoleId,
          tenantId,
          companyId,
          status: 'active',
        },
        {
          id: 'ra_tad_dir_sys_admin',
          userId: memberId,
          roleId: 'role_sys_company_admin',
          tenantId,
          companyId,
          status: 'active',
        },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'active' } });

    // One invitation in the test tenant, one in a different tenant (isolation check).
    await db
      .insert(invitations)
      .values([
        {
          id: invitationId,
          tenantId,
          companyId,
          email: 'invitee@tad-dir-test.example',
          role: 'employee',
          token: crypto.randomUUID(),
          status: 'pending',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
        {
          id: otherInvitationId,
          tenantId: otherTenantId,
          companyId: otherCompanyId,
          email: 'invitee@tad-dir-other.example',
          role: 'company_admin',
          token: crypto.randomUUID(),
          status: 'pending',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      ])
      .onDuplicateKeyUpdate({ set: { status: 'pending' } });

    await tenantAdminService.assignTenantAdmin({ tenantId, userId: tenantAdminId }).catch(() => {});

    const login = await signInForTest(tenantAdminEmail);
    tenantAdminToken = login.token;
  });

  describe('GET /tenant-admin/access/invitations', () => {
    it('lists invitations issued in this tenant, with company and role labels', async () => {
      const res = await request(app)
        .get('/api/v1/tenant-admin/access/invitations')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);

      const found = res.body.data.find((inv: { id: string }) => inv.id === invitationId);
      expect(found).toBeDefined();
      expect(found.email).toBe('invitee@tad-dir-test.example');
      expect(found.companyId).toBe(companyId);
      expect(found.companyName).toBe('TAD Directory Co');
      expect(found.roleLabel).toBe('Employee');
      expect(found.status).toBe('pending');
    });

    it('never includes invitations from a different tenant', async () => {
      const res = await request(app)
        .get('/api/v1/tenant-admin/access/invitations')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(200);
      const ids = res.body.data.map((inv: { id: string }) => inv.id);
      expect(ids).not.toContain(otherInvitationId);
    });
  });

  describe('GET /tenant-admin/access/roles', () => {
    it("lists system role templates alongside this tenant's custom company roles", async () => {
      const res = await request(app)
        .get('/api/v1/tenant-admin/access/roles')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);

      const systemRole = res.body.data.find(
        (r: { id: string }) => r.id === 'role_sys_company_admin',
      );
      expect(systemRole).toBeDefined();
      expect(systemRole.isSystem).toBe(true);
      expect(systemRole.companyName).toBe('All Companies');
      expect(systemRole.activeAssignmentCount).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(systemRole.permissions)).toBe(true);
      expect(systemRole.permissions.length).toBeGreaterThan(0);
      expect(
        systemRole.permissions.some((p: { id: string }) => p.id === 'company.profile.view'),
      ).toBe(true);

      const customRole = res.body.data.find((r: { id: string }) => r.id === customRoleId);
      expect(customRole).toBeDefined();
      expect(customRole.isSystem).toBe(false);
      expect(customRole.companyId).toBe(companyId);
      expect(customRole.companyName).toBe('TAD Directory Co');
      expect(customRole.status).toBe('active');
      expect(customRole.activeAssignmentCount).toBe(1);
      expect(customRole.permissions).toEqual([
        {
          id: 'company.users.view',
          label: 'View company users',
          description: 'View company users and invitations.',
          group: 'company_administration',
          groupLabel: 'Company Administration',
          moduleCode: null,
        },
      ]);
    });
  });
});
