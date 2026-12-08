import { ValidationError } from '../../../app/errors/AppError.js';
import type {
  InviteTenantMemberDto,
  GrantCompanyAccessDto,
  AssignCompanyRolesDto,
  TenantMemberAuthority,
  UpdateTenantProfileDto,
  AssignCompanyUserDto,
  InviteCompanyUserDto,
  UpdateCompanyUserRoleDto,
  CompanyAccessRole,
  AssignTenantAdminDto,
  TenantAdminStatus,
  TenantMemberListFilter,
  TenantAuditLogFilter,
  TenantInvitationFilter,
} from '../types/tenantAdmin.types.js';

export function validateInviteTenantMember(body: unknown): InviteTenantMemberDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }

  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  if (typeof data.email !== 'string' || !data.email.trim()) {
    errors.email = 'Email address is required';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
    errors.email = 'Valid email address is required';
  }

  if (typeof data.firstName !== 'string' || !data.firstName.trim()) {
    errors.firstName = 'First name is required';
  } else if (data.firstName.trim().length > 100) {
    errors.firstName = 'First name cannot exceed 100 characters';
  }

  if (typeof data.lastName !== 'string' || !data.lastName.trim()) {
    errors.lastName = 'Last name is required';
  } else if (data.lastName.trim().length > 100) {
    errors.lastName = 'Last name cannot exceed 100 characters';
  }

  let phone: string | undefined;
  if (data.phone !== undefined && data.phone !== null && data.phone !== '') {
    if (typeof data.phone !== 'string' || data.phone.trim().length > 50) {
      errors.phone = 'Phone number cannot exceed 50 characters';
    } else {
      phone = data.phone.trim();
    }
  }

  let authority: TenantMemberAuthority = 'standard';
  if (data.authority !== undefined && data.authority !== null) {
    if (data.authority !== 'standard' && data.authority !== 'tenant_admin') {
      errors.authority = "Authority must be either 'standard' or 'tenant_admin'";
    } else {
      authority = data.authority;
    }
  }

  let companyAccess:
    Array<{ companyId: string; roleCodes?: string[]; roles?: string[] }> | undefined;

  if (authority === 'standard') {
    if (
      data.companyAccess === undefined ||
      data.companyAccess === null ||
      !Array.isArray(data.companyAccess) ||
      data.companyAccess.length === 0
    ) {
      // Also support single companyId shorthand for convenience
      if (typeof data.companyId === 'string' && data.companyId.trim()) {
        const roleCodes = Array.isArray(data.roleCodes)
          ? data.roleCodes.map((r) => String(r).trim())
          : Array.isArray(data.roles)
            ? data.roles.map((r) => String(r).trim())
            : undefined;
        companyAccess = [{ companyId: data.companyId.trim(), roleCodes }];
      } else {
        errors.companyAccess = 'Standard users require explicit access to at least one company';
      }
    } else {
      companyAccess = [];
      for (let i = 0; i < data.companyAccess.length; i++) {
        const item = data.companyAccess[i];
        if (typeof item !== 'object' || item === null) {
          errors[`companyAccess.${i}`] = 'Invalid company access item';
          continue;
        }
        const itemObj = item as Record<string, unknown>;
        if (typeof itemObj.companyId !== 'string' || !itemObj.companyId.trim()) {
          errors[`companyAccess.${i}.companyId`] = 'companyId is required';
          continue;
        }
        const roleCodes = Array.isArray(itemObj.roleCodes)
          ? itemObj.roleCodes.map((r) => String(r).trim())
          : Array.isArray(itemObj.roles)
            ? itemObj.roles.map((r) => String(r).trim())
            : undefined;
        companyAccess.push({ companyId: itemObj.companyId.trim(), roleCodes });
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return {
    email: (data.email as string).toLowerCase().trim(),
    firstName: (data.firstName as string).trim(),
    lastName: (data.lastName as string).trim(),
    phone,
    authority,
    companyAccess,
  };
}

export function validateGrantCompanyAccess(body: unknown): GrantCompanyAccessDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }

  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  if (typeof data.companyId !== 'string' || !data.companyId.trim()) {
    errors.companyId = 'companyId is required';
  }

  const roleCodes = Array.isArray(data.roleCodes)
    ? data.roleCodes.map((r) => String(r).trim())
    : Array.isArray(data.roles)
      ? data.roles.map((r) => String(r).trim())
      : undefined;

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return {
    companyId: (data.companyId as string).trim(),
    roleCodes,
  };
}

export function validateAssignCompanyRoles(body: unknown): AssignCompanyRolesDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }

  const data = body as Record<string, unknown>;
  const roleIds = Array.isArray(data.roleIds)
    ? data.roleIds.map((r) => String(r).trim())
    : undefined;
  const roleCodes = Array.isArray(data.roleCodes)
    ? data.roleCodes.map((r) => String(r).trim())
    : Array.isArray(data.roles)
      ? data.roles.map((r) => String(r).trim())
      : undefined;

  if ((!roleIds || roleIds.length === 0) && (!roleCodes || roleCodes.length === 0)) {
    throw new ValidationError('Validation failed', {
      roles: 'At least one roleId or roleCode must be provided',
    });
  }

  return {
    roleIds,
    roleCodes,
  };
}

export function validateUpdateTenantProfile(body: unknown): UpdateTenantProfileDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }

  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  if (data.name !== undefined) {
    if (typeof data.name !== 'string' || !data.name.trim()) {
      errors.name = 'Tenant name cannot be empty';
    } else if (data.name.trim().length > 255) {
      errors.name = 'Tenant name cannot exceed 255 characters';
    }
  }

  if (data.contactEmail !== undefined && data.contactEmail !== null && data.contactEmail !== '') {
    if (
      typeof data.contactEmail !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail.trim())
    ) {
      errors.contactEmail = 'Invalid contact email format';
    }
  }

  if (data.contactPhone !== undefined && data.contactPhone !== null && data.contactPhone !== '') {
    if (typeof data.contactPhone !== 'string' || data.contactPhone.trim().length > 50) {
      errors.contactPhone = 'Phone number cannot exceed 50 characters';
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  const dto: UpdateTenantProfileDto = {};
  if (data.name !== undefined) {
    dto.name = (data.name as string).trim();
  }
  if (data.contactEmail !== undefined) {
    dto.contactEmail = data.contactEmail ? String(data.contactEmail).trim() : null;
  }
  if (data.contactPhone !== undefined) {
    dto.contactPhone = data.contactPhone ? String(data.contactPhone).trim() : null;
  }

  return dto;
}

export function validateAssignCompanyUser(body: unknown): AssignCompanyUserDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }
  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  if (typeof data.userId !== 'string' || !data.userId.trim()) {
    errors.userId = 'User ID is required';
  }

  const role = data.role as string;
  if (!role || (role !== 'company_admin' && role !== 'member')) {
    errors.role = "Role must be either 'member' or 'company_admin'";
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return {
    userId: (data.userId as string).trim(),
    role: role as CompanyAccessRole,
  };
}

export function validateInviteCompanyUser(body: unknown): InviteCompanyUserDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }
  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  if (typeof data.email !== 'string' || !data.email.trim()) {
    errors.email = 'Email address is required';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
    errors.email = 'Valid email address is required';
  }

  const firstName =
    typeof data.firstName === 'string' && data.firstName.trim() ? data.firstName.trim() : undefined;
  const lastName =
    typeof data.lastName === 'string' && data.lastName.trim() ? data.lastName.trim() : undefined;

  const role = data.role as string;
  if (!role || (role !== 'company_admin' && role !== 'member')) {
    errors.role = "Role must be either 'member' or 'company_admin'";
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return {
    email: (data.email as string).toLowerCase().trim(),
    firstName,
    lastName,
    role: role as CompanyAccessRole,
  };
}

export function validateUpdateCompanyUserRole(body: unknown): UpdateCompanyUserRoleDto {
  if (typeof body !== 'object' || body === null) {
    throw new ValidationError('Invalid request body');
  }
  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const role = data.role as string;
  if (!role || (role !== 'company_admin' && role !== 'member')) {
    errors.role = "Role must be either 'member' or 'company_admin'";
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return {
    role: role as CompanyAccessRole,
  };
}

function validateNewAdminUser(
  rawNewUser: unknown,
  errors: Record<string, string>,
): AssignTenantAdminDto['newUser'] | undefined {
  if (typeof rawNewUser !== 'object' || rawNewUser === null || Array.isArray(rawNewUser)) {
    errors.newUser = 'newUser must be an object';
    return undefined;
  }
  const u = rawNewUser as Record<string, unknown>;
  const email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
  const firstName = typeof u.firstName === 'string' ? u.firstName.trim() : '';
  const lastName = typeof u.lastName === 'string' ? u.lastName.trim() : '';
  const phone = typeof u.phone === 'string' && u.phone.trim() ? u.phone.trim() : undefined;

  if (!email) {
    errors['newUser.email'] = 'Email address is required';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors['newUser.email'] = 'Valid email address is required';
  }
  if (!firstName) {
    errors['newUser.firstName'] = 'First name is required';
  } else if (firstName.length > 100) {
    errors['newUser.firstName'] = 'First name cannot exceed 100 characters';
  }
  if (!lastName) {
    errors['newUser.lastName'] = 'Last name is required';
  } else if (lastName.length > 100) {
    errors['newUser.lastName'] = 'Last name cannot exceed 100 characters';
  }
  if (u.phone !== undefined && u.phone !== null && u.phone !== '') {
    if (typeof u.phone !== 'string' || u.phone.trim().length > 50) {
      errors['newUser.phone'] = 'Phone number cannot exceed 50 characters';
    }
  }

  if (Object.keys(errors).length > 0) return undefined;
  return { email, firstName, lastName, phone };
}

export function validateAssignTenantAdminBody(
  body: unknown,
  options?: { requireTenantId?: boolean },
): Omit<AssignTenantAdminDto, 'tenantId'> & { tenantId?: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('Invalid request body');
  }
  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  let tenantId: string | undefined;
  if (options?.requireTenantId) {
    if (typeof data.tenantId !== 'string' || !data.tenantId.trim()) {
      errors.tenantId = 'Tenant ID is required';
    } else {
      tenantId = data.tenantId.trim();
    }
  }

  const userId =
    typeof data.userId === 'string' && data.userId.trim() ? data.userId.trim() : undefined;
  if (data.userId !== undefined && data.userId !== null && typeof data.userId !== 'string') {
    errors.userId = 'userId must be a string';
  }

  let newUser: AssignTenantAdminDto['newUser'] | undefined;
  if (data.newUser !== undefined && data.newUser !== null) {
    newUser = validateNewAdminUser(data.newUser, errors);
  }

  if (!userId && !newUser && !errors.newUser) {
    errors.user = 'Either userId or newUser details must be provided';
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Validation failed', errors);
  }

  return { tenantId, userId, newUser };
}

export function validatePlatformListTenantAdminsQuery(query: unknown): {
  tenantId?: string;
  status?: TenantAdminStatus;
} {
  if (typeof query !== 'object' || query === null) {
    return {};
  }
  const q = query as Record<string, unknown>;
  const errors: Record<string, string> = {};

  let tenantId: string | undefined;
  if (q.tenantId !== undefined && q.tenantId !== '') {
    if (typeof q.tenantId !== 'string' || !q.tenantId.trim()) {
      errors.tenantId = 'tenantId must be a non-empty string';
    } else {
      tenantId = q.tenantId.trim();
    }
  }

  let status: TenantAdminStatus | undefined;
  if (q.status !== undefined && q.status !== '') {
    if (q.status !== 'active' && q.status !== 'revoked') {
      errors.status = "status must be 'active' or 'revoked'";
    } else {
      status = q.status;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Invalid query parameters', errors);
  }

  return { tenantId, status };
}

function parsePositiveInt(
  raw: unknown,
  field: string,
  min: number,
  max: number,
  errors: Record<string, string>,
): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    errors[field] = `${field} must be an integer between ${min} and ${max}`;
    return undefined;
  }
  return num;
}

export function validateListMembersQuery(query: unknown): TenantMemberListFilter {
  if (typeof query !== 'object' || query === null) {
    return {};
  }
  const q = query as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim() : undefined;
  const companyId =
    typeof q.companyId === 'string' && q.companyId.trim() ? q.companyId.trim() : undefined;

  let authority: TenantMemberAuthority | undefined;
  if (q.authority !== undefined && q.authority !== '') {
    if (q.authority !== 'tenant_admin' && q.authority !== 'standard') {
      errors.authority = "authority must be 'tenant_admin' or 'standard'";
    } else {
      authority = q.authority;
    }
  }

  const limit = parsePositiveInt(q.limit, 'limit', 1, 100, errors);
  const offset = parsePositiveInt(q.offset, 'offset', 0, 100000, errors);
  const page = parsePositiveInt(q.page, 'page', 1, 100000, errors);

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Invalid query parameters', errors);
  }

  return { search, authority, companyId, limit, offset, page };
}

export function validateListAuditLogsQuery(query: unknown): TenantAuditLogFilter {
  if (typeof query !== 'object' || query === null) {
    return {};
  }
  const q = query as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim() : undefined;
  const action = typeof q.action === 'string' && q.action.trim() ? q.action.trim() : undefined;
  const companyId =
    typeof q.companyId === 'string' && q.companyId.trim() ? q.companyId.trim() : undefined;

  const limit = parsePositiveInt(q.limit, 'limit', 1, 100, errors);
  const offset = parsePositiveInt(q.offset, 'offset', 0, 100000, errors);
  const page = parsePositiveInt(q.page, 'page', 1, 100000, errors);

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Invalid query parameters', errors);
  }

  return { search, action, companyId, limit, offset, page };
}

export function validateListInvitationsQuery(query: unknown): TenantInvitationFilter {
  if (typeof query !== 'object' || query === null) {
    return {};
  }
  const q = query as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim() : undefined;
  const companyId =
    typeof q.companyId === 'string' && q.companyId.trim() ? q.companyId.trim() : undefined;

  let status: TenantInvitationFilter['status'];
  if (q.status !== undefined && q.status !== '') {
    if (
      q.status !== 'pending' &&
      q.status !== 'accepted' &&
      q.status !== 'expired' &&
      q.status !== 'cancelled'
    ) {
      errors.status = "status must be 'pending', 'accepted', 'expired', or 'cancelled'";
    } else {
      status = q.status;
    }
  }

  const limit = parsePositiveInt(q.limit, 'limit', 1, 100, errors);
  const offset = parsePositiveInt(q.offset, 'offset', 0, 100000, errors);
  const page = parsePositiveInt(q.page, 'page', 1, 100000, errors);

  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Invalid query parameters', errors);
  }

  return { search, status, companyId, limit, offset, page };
}
