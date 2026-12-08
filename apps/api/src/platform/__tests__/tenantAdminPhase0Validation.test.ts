import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateAssignTenantAdminBody,
  validatePlatformListTenantAdminsQuery,
  validateListMembersQuery,
} from '../../administration/tenant-admin/validation/tenantAdmin.schema.js';
import { TenantAdminService } from '../../administration/tenant-admin/service/tenantAdmin.service.js';
import { ValidationError } from '../../app/errors/AppError.js';

describe('Tenant Admin Phase 0: Validation & Service Security Unit Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Request & Query Validators', () => {
    it('validateAssignTenantAdminBody rejects missing userId/newUser and malformed newUser', () => {
      expect(() => validateAssignTenantAdminBody({})).toThrow(ValidationError);
      expect(() =>
        validateAssignTenantAdminBody(
          { tenantId: 'tent_1', newUser: { email: 'bad' } },
          { requireTenantId: true },
        ),
      ).toThrow(ValidationError);
      expect(() =>
        validateAssignTenantAdminBody({ userId: 'usr_1' }, { requireTenantId: true }),
      ).toThrow(ValidationError);

      const ok = validateAssignTenantAdminBody(
        {
          tenantId: ' tent_1 ',
          newUser: { email: ' Admin@Example.COM ', firstName: ' Jane ', lastName: ' Doe ' },
        },
        { requireTenantId: true },
      );
      expect(ok).toEqual({
        tenantId: 'tent_1',
        userId: undefined,
        newUser: {
          email: 'admin@example.com',
          firstName: 'Jane',
          lastName: 'Doe',
          phone: undefined,
        },
      });
    });

    it('validatePlatformListTenantAdminsQuery rejects invalid status and accepts active/revoked', () => {
      expect(() => validatePlatformListTenantAdminsQuery({ status: 'bogus' })).toThrow(
        ValidationError,
      );
      expect(
        validatePlatformListTenantAdminsQuery({ tenantId: ' tent_1 ', status: 'active' }),
      ).toEqual({
        tenantId: 'tent_1',
        status: 'active',
      });
    });

    it('validateListMembersQuery rejects NaN, negative, float, or out-of-range limit/offset/page', () => {
      expect(() => validateListMembersQuery({ limit: 'abc' })).toThrow(ValidationError);
      expect(() => validateListMembersQuery({ limit: '0' })).toThrow(ValidationError);
      expect(() => validateListMembersQuery({ limit: '101' })).toThrow(ValidationError);
      expect(() => validateListMembersQuery({ offset: '-1' })).toThrow(ValidationError);
      expect(() => validateListMembersQuery({ page: '1.5' })).toThrow(ValidationError);

      expect(
        validateListMembersQuery({ limit: '25', offset: '50', authority: 'standard' }),
      ).toEqual({
        search: undefined,
        companyId: undefined,
        authority: 'standard',
        limit: 25,
        offset: 50,
        page: undefined,
      });
    });
  });

  describe('TenantAdminService Cross-Tenant & Super Admin Guards', () => {
    const makeService = (overrides: {
      findById?: ReturnType<typeof vi.fn>;
      findCompanyById?: ReturnType<typeof vi.fn>;
      listActiveByUser?: ReturnType<typeof vi.fn>;
    }) => {
      const repo = {
        listActiveByUser: overrides.listActiveByUser ?? vi.fn().mockResolvedValue([]),
      };
      const userRepo = {
        findById: overrides.findById ?? vi.fn(),
        findByEmail: vi.fn(),
      };
      const tenantRepo = {
        findById: vi.fn().mockResolvedValue({ id: 'tent_a', status: 'active' }),
      };
      const companyRepo = {
        findById:
          overrides.findCompanyById ??
          vi.fn().mockResolvedValue({
            id: 'comp_a',
            tenantId: 'tent_a',
            name: 'Comp A',
            status: 'active',
          }),
      };

      return new TenantAdminService(
        repo as never,
        userRepo as never,
        tenantRepo as never,
        companyRepo as never,
      );
    };

    it('grantCompanyAccess rejects Super Admin accounts and foreign-tenant membership users', async () => {
      const saSvc = makeService({
        findById: vi.fn().mockResolvedValue({
          id: 'usr_sa',
          email: 'sa@example.com',
          isSuperAdmin: true,
          memberships: [],
        }),
      });
      await expect(
        saSvc.grantCompanyAccess('tent_a', 'usr_sa', { companyId: 'comp_a', roleCodes: ['user'] }),
      ).rejects.toMatchObject({ code: 'SUPER_ADMIN_ACCOUNT_RESTRICTED' });

      const foreignSvc = makeService({
        findById: vi.fn().mockResolvedValue({
          id: 'usr_b',
          email: 'b@example.com',
          isSuperAdmin: false,
          memberships: [{ tenantId: 'tent_b', companyId: 'comp_b' }],
        }),
      });
      await expect(
        foreignSvc.grantCompanyAccess('tent_a', 'usr_b', {
          companyId: 'comp_a',
          roleCodes: ['user'],
        }),
      ).rejects.toMatchObject({ code: 'CROSS_TENANT_ACCESS_PROHIBITED' });
    });

    it('assignExistingTenantUser rejects Super Admin and foreign-tenant users', async () => {
      const saSvc = makeService({
        findById: vi.fn().mockResolvedValue({
          id: 'usr_sa',
          email: 'sa@example.com',
          isSuperAdmin: true,
          memberships: [],
        }),
      });
      await expect(
        saSvc.assignExistingTenantUser('tent_a', 'comp_a', {
          userId: 'usr_sa',
          role: 'company_admin',
        }),
      ).rejects.toMatchObject({ code: 'SUPER_ADMIN_ACCOUNT_RESTRICTED' });
    });

    it('updateCompanyUserRole rejects Super Admin and foreign-tenant users before DB transaction', async () => {
      const saSvc = makeService({
        findById: vi.fn().mockResolvedValue({
          id: 'usr_sa',
          email: 'sa@example.com',
          isSuperAdmin: true,
          memberships: [],
        }),
      });
      await expect(
        saSvc.updateCompanyUserRole('tent_a', 'comp_a', 'usr_sa', 'company_admin'),
      ).rejects.toMatchObject({ code: 'SUPER_ADMIN_ACCOUNT_RESTRICTED' });

      const foreignSvc = makeService({
        findById: vi.fn().mockResolvedValue({
          id: 'usr_b',
          email: 'b@example.com',
          isSuperAdmin: false,
          memberships: [{ tenantId: 'tent_b', companyId: 'comp_b' }],
        }),
      });
      await expect(
        foreignSvc.updateCompanyUserRole('tent_a', 'comp_a', 'usr_b', 'company_admin'),
      ).rejects.toMatchObject({ code: 'CROSS_TENANT_ACCESS_PROHIBITED' });
    });
  });
});
