import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AccessResolverService } from '../access/service/accessResolver.service.js';
import type { AccessRepository } from '../access/repository/access.repository.js';
import type { ModuleService } from '../modules/service/module.service.js';
import type { TenantAdminRepository } from '../../administration/tenant-admin/repository/tenantAdmin.repository.js';
import { effectiveEntitlementService } from '../entitlements/service/effectiveEntitlement.service.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import type { Company, Role, Tenant } from '../../db/schema.js';

/**
 * Regression coverage for the fail-open entitlement-resolution bug: when
 * `effectiveEntitlementService.resolveEffectiveEntitlements` throws, every
 * permission scoped to that application must be denied, never left granted.
 */
describe('AccessResolverService: entitlement resolution failure is deny-by-default', () => {
  const tenantId = 'tent_facl_01';
  const companyId = 'comp_facl_01';
  const userId = 'usr_facl_01';

  const company: Company = {
    id: companyId,
    tenantId,
    name: 'FailClosed Co',
    code: 'FACL',
    displayName: 'FailClosed Co',
    status: 'active',
  } as Company;

  const tenant: Tenant = {
    id: tenantId,
    name: 'FailClosed Tenant',
    status: 'active',
  } as Tenant;

  const hrManagerRole: Role = {
    id: 'role_sys_hr_manager',
    tenantId: null,
    companyId: null,
    code: 'hr_manager',
    name: 'HR Manager',
    isSystem: true,
    moduleCode: 'hrms',
    status: 'active',
  } as unknown as Role;

  const user: AuthenticatedUser = {
    id: userId,
    email: 'hr-manager@failclosed.example',
    firstName: 'HR',
    lastName: 'Manager',
    status: 'active',
    isSuperAdmin: false,
    memberships: [
      {
        tenantId,
        companyId,
        role: 'hr_manager',
        status: 'active',
      },
    ],
  };

  let mockRepo: Partial<AccessRepository>;
  let mockModules: Partial<ModuleService>;
  let mockTenantAdminRepo: Partial<TenantAdminRepository>;
  let service: AccessResolverService;

  beforeEach(() => {
    mockRepo = {
      findCompanyWithTenant: vi.fn().mockResolvedValue({ company, tenant }),
      listActiveRolesForUser: vi.fn().mockResolvedValue([hrManagerRole]),
      listCustomRolePermissions: vi.fn().mockResolvedValue([]),
      findEssEligibleEmployee: vi.fn().mockResolvedValue(null),
    };
    mockModules = {
      getEnabledModules: vi.fn().mockResolvedValue(new Set(['hrms'])),
    };
    mockTenantAdminRepo = {
      hasActiveTenantAdmin: vi.fn().mockResolvedValue(false),
    };
    service = new AccessResolverService(
      mockRepo as AccessRepository,
      mockModules as ModuleService,
      mockTenantAdminRepo as TenantAdminRepository,
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('denies every permission for an application whose entitlement resolution throws', async () => {
    vi.spyOn(effectiveEntitlementService, 'resolveEffectiveEntitlements').mockRejectedValue(
      new Error('entitlement lookup boom'),
    );

    const access = await service.resolveCompanyAccess(user, companyId);

    expect(access.permissions).not.toContain('hrms.employees.view');
    expect(access.permissions.some((p) => p.startsWith('hrms.'))).toBe(false);
    expect(access.workspaces).not.toContain('hrms');
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("denying all 'hrms' module access"),
      expect.any(Error),
    );
  });

  it('still grants the permission when entitlement resolution succeeds and the module is enabled', async () => {
    vi.spyOn(effectiveEntitlementService, 'resolveEffectiveEntitlements').mockResolvedValue({
      tenantId,
      companyId,
      applicationCode: 'hrms',
      isEntitled: true,
      source: 'commercial_subscription',
      modules: [{ moduleCode: 'employees', isEnabled: true, source: 'plan' }],
    });

    const access = await service.resolveCompanyAccess(user, companyId);

    expect(access.permissions).toContain('hrms.employees.view');
    expect(access.workspaces).toContain('hrms');
  });
});
