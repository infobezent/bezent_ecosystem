import type {
  ApplicationNavigation,
  NavCategory,
  NavDestination,
} from '../../../shared/types/navigation';

/**
 * Tenant Administration Navigation Catalog
 *
 * 5 canonical top-level navigation groups:
 * 01. Overview           (1 child  → direct navigate to /tenant-admin/dashboard)
 * 02. Organization       (2 children → flyout: Tenant Profile, Companies)
 * 03. Access             (3 children → flyout: Members, Invitations, Roles & Permissions)
 * 04. Applications       (2 children → flyout: Application Access, Company Applications)
 * 05. Governance         (1 child  → direct navigate to /tenant-admin/governance/audit-logs)
 */

export const TENANT_ADMIN_NAV_CATEGORIES: readonly NavCategory[] = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Tenant overview, health and managed entities summary.',
    icon: 'dashboard',
  },
  {
    id: 'organization',
    label: 'Organization',
    description: 'Tenant profile, companies, organization structure, and work locations.',
    icon: 'organization',
  },
  {
    id: 'workforce-access',
    label: 'Access',
    description: 'Tenant members, invitations, and role-based access management.',
    icon: 'employees',
  },
  {
    id: 'applications',
    label: 'Applications',
    description: 'Application entitlements and company-level distribution.',
    icon: 'apps',
  },
  {
    id: 'governance',
    label: 'Governance',
    description: 'Tenant-wide audit logging and administrative governance.',
    icon: 'reports',
  },
];

export const TENANT_ADMIN_NAV_DESTINATIONS: readonly NavDestination[] = [
  // 01. Overview — single child → direct navigate to /tenant-admin/dashboard
  {
    id: 'overview',
    label: 'Overview',
    icon: 'dashboard',
    segment: 'dashboard',
    subtitle: 'Tenant Control Center',
    description: 'Executive summary of companies, users, applications, and governance.',
    categoryId: 'overview',
    sidebar: true,
    children: [
      {
        id: 'dashboard',
        label: 'Overview',
        icon: 'dashboard',
        path: 'dashboard',
      },
    ],
  },

  // 02. Organization — 2 children → SubNavFlyout
  {
    id: 'organization',
    label: 'Organization',
    flyoutTitle: 'ORGANIZATION',
    icon: 'organization',
    segment: 'tenant',
    subtitle: 'Tenant & Company Entities',
    description: 'Manage tenant profile and companies.',
    categoryId: 'organization',
    sidebar: true,
    children: [
      {
        id: 'tenant-details',
        label: 'Tenant Profile',
        icon: 'home',
        path: 'tenant/details',
      },
      {
        id: 'companies',
        label: 'Companies',
        icon: 'assets',
        path: 'tenant/companies',
      },
    ],
  },

  // 03. Access — 3 children → SubNavFlyout
  {
    id: 'workforce-access',
    label: 'Access',
    flyoutTitle: 'ACCESS',
    icon: 'employees',
    segment: 'access',
    subtitle: 'Members, Invitations & Roles',
    description: 'Tenant member directory, invitations, and role authorizations.',
    categoryId: 'workforce-access',
    sidebar: true,
    children: [
      {
        id: 'users',
        label: 'Members',
        icon: 'employees',
        path: 'access/users/members',
      },
      {
        id: 'invitations',
        label: 'Invitations',
        icon: 'mail',
        path: 'access/users/invitations',
      },
      {
        id: 'roles',
        label: 'Roles & Permissions',
        icon: 'security',
        path: 'access/roles',
      },
    ],
  },

  // 04. Applications — 2 children → SubNavFlyout
  {
    id: 'applications',
    label: 'Applications',
    flyoutTitle: 'APPLICATIONS',
    icon: 'apps',
    segment: 'applications',
    subtitle: 'Enterprise Applications',
    description: 'Application entitlements and company-level distribution.',
    categoryId: 'applications',
    sidebar: true,
    children: [
      {
        id: 'application-access',
        label: 'Application Access',
        icon: 'apps',
        path: 'applications/access',
      },
      {
        id: 'company-applications',
        label: 'Company Applications',
        icon: 'operations',
        path: 'applications/companies',
      },
    ],
  },

  // 05. Governance — single child → direct navigate to /tenant-admin/governance/audit-logs
  {
    id: 'governance',
    label: 'Governance',
    icon: 'reports',
    segment: 'governance',
    subtitle: 'Audit & Compliance',
    description: 'Tenant-wide audit logs, security events, and compliance tracking.',
    categoryId: 'governance',
    sidebar: true,
    children: [
      {
        id: 'audit-logs',
        label: 'Audit Logs',
        icon: 'reports',
        path: 'governance/audit-logs',
      },
    ],
  },
];

export const tenantAdminNavigation: ApplicationNavigation = {
  categories: TENANT_ADMIN_NAV_CATEGORIES,
  destinations: TENANT_ADMIN_NAV_DESTINATIONS,
};
