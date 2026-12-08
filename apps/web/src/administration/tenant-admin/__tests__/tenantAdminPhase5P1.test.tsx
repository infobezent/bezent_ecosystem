import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { tenantAdminRoutes, RequireTenantAdminWorkspace } from '../routes/tenantAdminRoutes';
import { TenantAdminDashboardPage } from '../pages/TenantAdminDashboardPage';
import { TenantProfilePage } from '../pages/TenantProfilePage';
import { TenantAdminContext, type TenantAdminContextValue } from '../context/TenantAdminContext';
import { AuthContext, type AuthContextValue } from '../../../platform/auth/AuthProvider';
import { ThemeProvider } from '../../../app/providers/ThemeProvider';
import { tenantAdminApi } from '../api/tenantAdminApi';

const mockAuth: AuthContextValue = {
  status: 'authenticated',
  error: null,
  errorKind: null,
  access: {
    user: {
      id: 'usr_ta_1',
      email: 'admin@tenant.example',
      firstName: 'Tenant',
      lastName: 'Admin',
      isSuperAdmin: false,
    },
    platformWorkspaces: ['tenant_admin'],
    isTenantAdmin: true,
    companies: [],
  },
  activeCompany: null,
  can: () => false,
  canAny: () => false,
  canAll: () => false,
  hasApplicationAccess: () => true,
  isSuperAdmin: false,
  isCompanyAdmin: false,
  completeSignIn: () => {},
  selectCompany: () => true,
  refreshAccess: async () => {},
  signOut: async () => {},
};

const mockTenantCtx: TenantAdminContextValue = {
  tenantId: 'tent_1',
  tenantName: 'Acme Enterprise',
  tenant: {
    id: 'tent_1',
    name: 'Acme Enterprise',
    code: 'ACME-01',
    status: 'active',
    maxCompanies: 5,
    contactEmail: 'admin@tenant.example',
    contactPhone: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  user: {
    id: 'usr_ta_1',
    email: 'admin@tenant.example',
    firstName: 'Tenant',
    lastName: 'Admin',
  },
  tenantAdmin: null,
  isTenantAdmin: true,
  isSuperAdmin: false,
  companies: [
    {
      id: 'comp_1',
      name: 'Acme India',
      code: 'ACME-IN',
      status: 'active',
    },
  ],
  capacity: {
    maxCompanies: 5,
    currentCompanies: 1,
    remaining: 4,
    used: 1,
    max: 5,
    canCreateCompany: true,
  },
  isSingleCompany: true,
  entitlements: ['hrms'],
  selectedCompanyId: null,
  selectedCompany: null,
  selectCompany: vi.fn(),
  isLoading: false,
  error: null,
  authorizationDenied: false,
  refreshContext: vi.fn(),
  refresh: vi.fn(),
};

describe('Phase 5 P1 Frontend Regression Tests (F-03, F-06)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(tenantAdminApi, 'listMembersPaged').mockResolvedValue({ items: [], total: 35 });
    vi.spyOn(tenantAdminApi, 'listApplications').mockResolvedValue([]);
    vi.spyOn(tenantAdminApi, 'listAuditLogs').mockResolvedValue({ items: [], total: 0 });
  });

  it('1. tenantAdminRoutes does NOT double-mount RequireTenantAdminWorkspace (AppRouter owns it)', () => {
    const rootRoute = tenantAdminRoutes[0];
    expect(rootRoute).toBeDefined();
    expect(rootRoute?.element).toBeUndefined();
    expect(typeof RequireTenantAdminWorkspace).toBe('function');
  });

  it('2. TenantAdminDashboardPage & TenantProfilePage render cleanly with paged member counts', () => {
    const dashboardHtml = renderToStaticMarkup(
      <ThemeProvider>
        <AuthContext.Provider value={mockAuth}>
          <TenantAdminContext.Provider value={mockTenantCtx}>
            <MemoryRouter>
              <TenantAdminDashboardPage initialApplications={[]} />
            </MemoryRouter>
          </TenantAdminContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>,
    );
    expect(dashboardHtml).toContain('Acme Enterprise');
    expect(dashboardHtml).toContain('Unique Tenant Users');

    const profileHtml = renderToStaticMarkup(
      <ThemeProvider>
        <AuthContext.Provider value={mockAuth}>
          <TenantAdminContext.Provider value={mockTenantCtx}>
            <MemoryRouter>
              <TenantProfilePage />
            </MemoryRouter>
          </TenantAdminContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>,
    );
    expect(profileHtml).toContain('Acme Enterprise');
  });
});
