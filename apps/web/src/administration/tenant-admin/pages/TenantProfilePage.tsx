import { useState, useEffect, type ReactNode } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Section,
  Card,
  Grid,
  Stack,
  Inline,
  Badge,
  Button,
  Alert,
  LoadingState,
  ProgressBar,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import {
  EditTenantProfileDrawer,
  type ProfileGeneralData,
} from '../components/EditTenantProfileDrawer';

interface CanonicalAppDef {
  code: string;
  name: string;
  shortName: string;
  description: string;
  icon: 'organization' | 'apps' | 'settings';
  variant: 'tint-blue' | 'tint-green' | 'tint-amber';
  iconBoxClass: string;
}

const CANONICAL_APPLICATIONS: readonly CanonicalAppDef[] = [
  {
    code: 'hrms',
    name: 'Human Resource Management (HRMS)',
    shortName: 'HRMS',
    description: 'Human Resource Management',
    icon: 'organization',
    variant: 'tint-blue',
    iconBoxClass: 'bezent-entitlement-icon-box--blue',
  },
  {
    code: 'crm',
    name: 'Customer Relationship Management (CRM)',
    shortName: 'CRM',
    description: 'Customer Relationship Management',
    icon: 'apps',
    variant: 'tint-green',
    iconBoxClass: 'bezent-entitlement-icon-box--green',
  },
  {
    code: 'project_management',
    name: 'Project Management',
    shortName: 'PM',
    description: 'Project Management',
    icon: 'settings',
    variant: 'tint-amber',
    iconBoxClass: 'bezent-entitlement-icon-box--amber',
  },
];

function formatDate(val: string | Date | undefined | null): string {
  if (!val) return '—';
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(val);
  }
}

function getInitials(name?: string | null): string {
  if (!name) return 'TN';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TN';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export interface TenantProfilePageProps {
  initialEditMode?: boolean;
}

function RouterSafeButton({
  to,
  variant = 'secondary',
  size = 'sm',
  children,
}: {
  to: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <Button variant={variant} size={size} onClick={() => navigate(to)}>
      {children}
    </Button>
  );
}

/** A compact icon tile inside the "Quick Actions" card that navigates via the
 * router. Kept separate from the non-router tile so the navigate hook only
 * mounts when a Router is actually present. */
function QuickActionTileRouter({
  to,
  icon,
  children,
}: {
  to: string;
  icon: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <button type="button" className="bezent-quick-action-tile" onClick={() => navigate(to)}>
      <span className="bezent-quick-action-tile__icon">
        <BezentIcon name={icon} size={18} />
      </span>
      <span className="bezent-quick-action-tile__label">{children}</span>
    </button>
  );
}

/** A single compact icon tile inside the "Quick Actions" card. Router-safe:
 * the hook that performs navigation only mounts when a Router is present. */
function QuickActionNav({
  to,
  icon,
  inRouter,
  children,
}: {
  to: string;
  icon: string;
  inRouter: boolean;
  children: ReactNode;
}) {
  if (inRouter) {
    return (
      <QuickActionTileRouter to={to} icon={icon}>
        {children}
      </QuickActionTileRouter>
    );
  }

  return (
    <button
      type="button"
      className="bezent-quick-action-tile"
      onClick={() => {
        if (typeof window !== 'undefined') {
          window.location.href = to;
        }
      }}
    >
      <span className="bezent-quick-action-tile__icon">
        <BezentIcon name={icon} size={18} />
      </span>
      <span className="bezent-quick-action-tile__label">{children}</span>
    </button>
  );
}

export function TenantProfilePage({ initialEditMode = false }: TenantProfilePageProps = {}) {
  const inRouter = useInRouterContext();
  const handleNavigateToApps = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/tenant-admin/applications/access';
    }
  };
  const {
    tenant,
    user,
    companies = [],
    capacity,
    entitlements = [],
    isLoading,
    error,
    refresh,
  } = useTenantAdmin();
  const toast = useToast();

  const derivedAdminName =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    tenant?.contactEmail?.split('@')[0] ||
    'Tenant Administrator';
  const derivedCountry = companies[0]?.country || '';

  // Canonical member count loaded from backend directory
  const [memberCount, setMemberCount] = useState<number | null>(null);

  // Edit Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(initialEditMode);

  // Profile state synced with tenant and branding state
  const [profileData, setProfileData] = useState<ProfileGeneralData>({
    name: tenant?.name || '',
    industry: '',
    country: derivedCountry,
    state: '',
    city: '',
    contactName: derivedAdminName,
    contactEmail: tenant?.contactEmail || user?.email || '',
    contactPhone: tenant?.contactPhone || '',
    logoUrl: tenant?.logoUrl ?? null,
    bannerUrl: tenant?.bannerUrl ?? null,
  });

  // Sync profile data when tenant or user changes
  useEffect(() => {
    if (tenant || user) {
      setProfileData((prev) => ({
        ...prev,
        name: tenant?.name || prev.name,
        country: prev.country || derivedCountry,
        contactName: prev.contactName || derivedAdminName,
        contactEmail: tenant?.contactEmail || user?.email || prev.contactEmail,
        contactPhone: tenant?.contactPhone || prev.contactPhone,
        logoUrl: tenant?.logoUrl !== undefined ? tenant.logoUrl : prev.logoUrl,
        bannerUrl: tenant?.bannerUrl !== undefined ? tenant.bannerUrl : prev.bannerUrl,
      }));
    }
  }, [tenant, user, derivedAdminName, derivedCountry]);

  useEffect(() => {
    let active = true;
    tenantAdminApi
      .listMembers()
      .then((members) => {
        if (active && Array.isArray(members)) {
          setMemberCount(members.length);
        }
      })
      .catch(() => {
        if (active) {
          setMemberCount(null);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return <LoadingState label="Loading tenant profile..." fill />;
  }

  // Graceful field fallbacks (never fabricate fake demo values)
  const tenantName = profileData.name || tenant?.name || 'Tenant Account';
  const tenantCode = tenant?.code || '—';
  const tenantStatus = tenant?.status || 'active';
  const tenantId = tenant?.id || '—';
  const tenantEmail = profileData.contactEmail || tenant?.contactEmail || user?.email || '—';
  const tenantPhone = profileData.contactPhone || tenant?.contactPhone || '—';
  const tenantCreated = tenant?.createdAt ? formatDate(tenant.createdAt) : '—';
  const locationParts = [profileData.city, profileData.country || derivedCountry]
    .map((v) => v?.trim())
    .filter(Boolean);
  const locationString = locationParts.length > 0 ? locationParts.join(', ') : 'Not set';
  const industryLabel = profileData.industry?.trim() || 'Industry not set';
  const contactDisplayName = profileData.contactName?.trim() || derivedAdminName;

  // Capacity calculations
  const capacityUsed = capacity?.used ?? companies.length;
  const capacityMax = capacity?.max ?? 5;
  const capacityRemaining = capacity?.remaining ?? Math.max(0, capacityMax - capacityUsed);

  const initials = getInitials(tenantName);
  const statusLabel = tenantStatus.toUpperCase();

  const handleSaveSuccess = (updated: ProfileGeneralData) => {
    setProfileData(updated);
    toast.success('Tenant profile updated successfully.');
    void refresh();
  };

  return (
    <Page>
      {/* 1. PAGE HEADER */}
      <PageHeader
        title="Tenant Profile"
        actions={
          <Inline gap="sm" align="center">
            <Badge variant="info">Platform Governed</Badge>
            <Button
              variant="primary"
              size="md"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Edit Profile"
            >
              <Inline gap="xs" align="center">
                <BezentIcon name="edit" size={16} />
                <span>Edit</span>
              </Inline>
            </Button>
          </Inline>
        }
      />

      <Stack gap="xl">
        {error && (
          <Stack gap="sm">
            <Alert variant="error">{error}</Alert>
            <Inline>
              <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                Retry
              </Button>
            </Inline>
          </Stack>
        )}

        {/* 2. TENANT IDENTITY HERO */}
        <Section
          title="Tenant Information"
          subtitle="Official tenant identity, organization profile, and workspace setup."
        >
          <Card variant="hero" padding="none">
            <div className="bezent-profile-hero">
              {/* Banner / Cover */}
              <div className="bezent-profile-banner">
                {profileData.bannerUrl && (
                  <img
                    src={profileData.bannerUrl}
                    alt="Tenant cover"
                    className="bezent-profile-banner__img"
                  />
                )}
                <button
                  type="button"
                  className="bezent-profile-banner__action"
                  onClick={() => setIsDrawerOpen(true)}
                  aria-label="Change Cover"
                >
                  <BezentIcon name="camera" size={16} />
                  <span>Change Cover</span>
                </button>
              </div>

              {/* Hero Content Overlay */}
              <div className="bezent-profile-hero__content">
                {/* Left Identity Group */}
                <div className="bezent-profile-hero__identity">
                  {/* Logo Box */}
                  <div className="bezent-profile-logo-box">
                    {profileData.logoUrl ? (
                      <img
                        src={profileData.logoUrl}
                        alt={`${tenantName} logo`}
                        className="bezent-profile-logo-img"
                      />
                    ) : (
                      <span className="bezent-profile-logo-fallback">{initials}</span>
                    )}
                    <button
                      type="button"
                      className="bezent-profile-logo__badge-btn"
                      onClick={() => setIsDrawerOpen(true)}
                      title="Change Logo"
                      aria-label="Change Logo"
                    >
                      <BezentIcon name="camera" size={14} />
                    </button>
                  </div>

                  {/* Name & Metadata */}
                  <div className="bezent-profile-hero__meta">
                    <div className="bezent-profile-hero__title-row">
                      <h2 className="bezent-profile-hero__title">{tenantName}</h2>
                      <Badge variant={tenantStatus === 'active' ? 'success' : 'neutral'} showDot>
                        {statusLabel}
                      </Badge>
                    </div>
                    <p className="bezent-profile-hero__subtitle">
                      Enterprise Workspace &bull; {industryLabel}
                    </p>
                    <div className="bezent-profile-hero__tags">
                      <span className="bezent-profile-hero__tag-item">
                        <BezentIcon name="organization" size={15} />
                        <strong>{tenantCode}</strong>
                        <span className="bezent-profile-hero__tag-label">Tenant Code</span>
                      </span>
                      <span className="bezent-profile-hero__tag-item">
                        <BezentIcon name="pin" size={15} />
                        <code>{tenantId}</code>
                        <span className="bezent-profile-hero__tag-label">Tenant ID</span>
                      </span>
                      <span className="bezent-profile-hero__tag-item">
                        <BezentIcon name="pin" size={15} />
                        <span>{locationString}</span>
                        <span className="bezent-profile-hero__tag-label">Location</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Workspace Setup Card */}
                <div className="bezent-workspace-setup-card">
                  <div className="bezent-workspace-setup-card__header">Workspace Setup</div>
                  <div className="bezent-workspace-setup-list">
                    <div className="bezent-workspace-setup-item">
                      <span className="bezent-workspace-setup-item__left">
                        <span className="bezent-workspace-setup-item__check">
                          <BezentIcon name="check" size={14} />
                        </span>
                        <span>Tenant Profile</span>
                      </span>
                      <span className="bezent-workspace-setup-item__val">Complete</span>
                    </div>

                    <div className="bezent-workspace-setup-item">
                      <span className="bezent-workspace-setup-item__left">
                        <span className="bezent-workspace-setup-item__check">
                          <BezentIcon name="check" size={14} />
                        </span>
                        <span>Companies</span>
                      </span>
                      <span className="bezent-workspace-setup-item__val">
                        {capacityUsed} configured
                      </span>
                    </div>

                    <div className="bezent-workspace-setup-item">
                      <span className="bezent-workspace-setup-item__left">
                        <span className="bezent-workspace-setup-item__check">
                          <BezentIcon name="check" size={14} />
                        </span>
                        <span>Applications</span>
                      </span>
                      <span className="bezent-workspace-setup-item__val">
                        {`${entitlements.length} available`}
                      </span>
                    </div>

                    <div className="bezent-workspace-setup-item">
                      <span className="bezent-workspace-setup-item__left">
                        <span className="bezent-workspace-setup-item__check">
                          <BezentIcon name="check" size={14} />
                        </span>
                        <span>Access</span>
                      </span>
                      <span className="bezent-workspace-setup-item__val">
                        {`${memberCount ?? 0} users`}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </Section>

        {/* 3. FOUR SUMMARY CARDS */}
        <Grid columns={4} gap="md">
          {/* Card 1: Companies */}
          <div className="bezent-stat-card">
            <div className="bezent-stat-card__header">
              <span className="bezent-stat-card__title">
                <BezentIcon name="organization" size={16} />
                <span>Companies</span>
              </span>
            </div>
            <h3 className="bezent-stat-card__num">
              {capacityUsed} / {capacityMax}
            </h3>
            <ProgressBar value={capacityUsed} max={capacityMax} size="sm" variant="primary" />
            <span className="bezent-stat-card__subtext">
              {capacityUsed} companies used • {capacityRemaining} remaining capacity
            </span>
          </div>

          {/* Card 2: Users */}
          <div className="bezent-stat-card">
            <div className="bezent-stat-card__header">
              <span className="bezent-stat-card__title">
                <BezentIcon name="user" size={16} />
                <span>Users</span>
              </span>
            </div>
            <h3 className="bezent-stat-card__num">{memberCount ?? 0}</h3>
            <span className="bezent-stat-card__subtext">
              <BezentIcon name="clock" size={14} />
              <span>Active members</span>
            </span>
          </div>

          {/* Card 3: Applications */}
          <div className="bezent-stat-card">
            <div className="bezent-stat-card__header">
              <span className="bezent-stat-card__title">
                <BezentIcon name="apps" size={16} />
                <span>Applications</span>
              </span>
            </div>
            <h3 className="bezent-stat-card__num">{entitlements.length}</h3>
            <Inline gap="xs" align="center" wrap>
              <span className="bezent-stat-card__subtext">Enabled</span>
              {entitlements.length > 0 ? (
                CANONICAL_APPLICATIONS.filter((app) => entitlements.includes(app.code)).map(
                  (app) => (
                    <Badge
                      key={app.code}
                      variant={
                        app.code === 'hrms' ? 'info' : app.code === 'crm' ? 'success' : 'warning'
                      }
                      size="sm"
                    >
                      {app.shortName}
                    </Badge>
                  ),
                )
              ) : (
                <Badge variant="neutral" size="sm">
                  None
                </Badge>
              )}
            </Inline>
          </div>

          {/* Card 4: Since */}
          <div className="bezent-stat-card">
            <div className="bezent-stat-card__header">
              <span className="bezent-stat-card__title">
                <BezentIcon name="clock" size={16} />
                <span>Since</span>
              </span>
            </div>
            <h3 className="bezent-stat-card__num">{tenantCreated}</h3>
            <span className="bezent-stat-card__subtext">Customer since</span>
          </div>
        </Grid>

        {/* 4. MIDDLE SECTION: PRIMARY CONTACT & ACCOUNT INFORMATION */}
        <Grid columns={2} gap="lg">
          {/* Left column: Primary Contact + Quick Actions */}
          <Stack gap="lg">
            <Card padding="lg">
              <Stack gap="md">
                <Inline gap="sm" align="center">
                  <BezentIcon name="user" size={18} />
                  <h3>Primary Contact</h3>
                </Inline>

                <Inline gap="md" align="center">
                  <div className="bezent-contact-avatar">{getInitials(contactDisplayName)}</div>
                  <Stack gap="xs">
                    <strong className="bezent-contact-name">{contactDisplayName}</strong>
                    <span className="bezent-contact-role">Primary Tenant Administrator</span>
                  </Stack>
                </Inline>

                <div className="bezent-info-list">
                  <div className="bezent-info-item">
                    <span className="bezent-info-item__icon">
                      <BezentIcon name="mail" size={16} />
                    </span>
                    <span>{tenantEmail}</span>
                  </div>

                  <div className="bezent-info-item">
                    <span className="bezent-info-item__icon">
                      <BezentIcon name="phone" size={16} />
                    </span>
                    <span>{tenantPhone}</span>
                  </div>

                  <div className="bezent-info-item">
                    <span className="bezent-info-item__icon">
                      <BezentIcon name="pin" size={16} />
                    </span>
                    <span>{locationString}</span>
                  </div>
                </div>
              </Stack>
            </Card>

            <Card padding="lg" className="bezent-col-fill">
              <Stack gap="md" className="bezent-col-fill-body">
                <Inline gap="sm" align="center">
                  <BezentIcon name="settings" size={18} />
                  <h3>Quick Actions</h3>
                </Inline>

                <Stack gap="md" justify="center" className="bezent-col-fill">
                  <Grid columns={4} gap="sm">
                    <button
                      type="button"
                      className="bezent-quick-action-tile"
                      onClick={() => setIsDrawerOpen(true)}
                    >
                      <span className="bezent-quick-action-tile__icon">
                        <BezentIcon name="edit" size={18} />
                      </span>
                      <span className="bezent-quick-action-tile__label">Edit Profile</span>
                    </button>

                    <QuickActionNav
                      to="/tenant-admin/tenant/companies"
                      icon="organization"
                      inRouter={inRouter}
                    >
                      Companies
                    </QuickActionNav>

                    <QuickActionNav
                      to="/tenant-admin/access/users/members"
                      icon="user"
                      inRouter={inRouter}
                    >
                      Members
                    </QuickActionNav>

                    <QuickActionNav
                      to="/tenant-admin/governance/audit-logs"
                      icon="history"
                      inRouter={inRouter}
                    >
                      Audit Log
                    </QuickActionNav>
                  </Grid>
                </Stack>
              </Stack>
            </Card>
          </Stack>

          {/* Right: Account Information */}
          <Card padding="lg">
            <Stack gap="md" className="bezent-col-fill-body">
              <Inline gap="sm" align="center">
                <BezentIcon name="documents" size={18} />
                <h3>Account Information</h3>
              </Inline>

              <Stack gap="md" justify="center" className="bezent-col-fill">
                <div className="bezent-keyvalue-table">
                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Tenant Name</span>
                    <span className="bezent-keyvalue-val">{tenantName}</span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Tenant Code (Read-Only)</span>
                    <span className="bezent-keyvalue-val">
                      <strong>{tenantCode}</strong>
                      <span className="bezent-profile-hero__tag-label">
                        Controlled by Super Admin
                      </span>
                    </span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Tenant Status (Read-Only)</span>
                    <span className="bezent-keyvalue-val">
                      <Badge variant={tenantStatus === 'active' ? 'success' : 'neutral'} showDot>
                        {statusLabel}
                      </Badge>
                      <span className="bezent-profile-hero__tag-label">
                        Platform provisioning state
                      </span>
                    </span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Company Capacity (Read-Only)</span>
                    <span className="bezent-keyvalue-val">
                      {capacityUsed} of {capacityMax} used ({capacityRemaining} remaining)
                    </span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Tenant ID</span>
                    <span className="bezent-keyvalue-val">
                      <code>{tenantId}</code>
                    </span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Industry</span>
                    <span className="bezent-keyvalue-val">{industryLabel}</span>
                  </div>

                  <div className="bezent-keyvalue-row">
                    <span className="bezent-keyvalue-key">Account Created</span>
                    <span className="bezent-keyvalue-val">{tenantCreated}</span>
                  </div>
                </div>

                <span className="bezent-profile-hero__tag-label">
                  Platform Information (Super Admin Governed)
                </span>
              </Stack>
            </Stack>
          </Card>
        </Grid>

        {/* 5. APPLICATION ENTITLEMENTS */}
        <Section
          title={
            <Inline gap="sm" align="center">
              <BezentIcon name="apps" size={20} />
              <span>Application Entitlements (Read-Only)</span>
            </Inline>
          }
          subtitle="Applications enabled for this tenant. Access and assignment can be managed from Application Access."
          actions={
            inRouter ? (
              <RouterSafeButton
                to="/tenant-admin/applications/access"
                variant="secondary"
                size="sm"
              >
                <Inline gap="xs" align="center">
                  <BezentIcon name="openInNew" size={15} />
                  <span>Manage Applications</span>
                </Inline>
              </RouterSafeButton>
            ) : (
              <Button variant="secondary" size="sm" onClick={handleNavigateToApps}>
                <Inline gap="xs" align="center">
                  <BezentIcon name="openInNew" size={15} />
                  <span>Manage Applications</span>
                </Inline>
              </Button>
            )
          }
        >
          <Grid columns={3} gap="md">
            {CANONICAL_APPLICATIONS.map((app) => {
              const isEntitled = entitlements.includes(app.code);
              const companyCountText = isEntitled
                ? `${capacityUsed} ${capacityUsed === 1 ? 'Company' : 'Companies'}`
                : '0 Companies';

              return (
                <Card
                  key={app.code}
                  variant={isEntitled ? app.variant : 'flat'}
                  padding="md"
                  hoverable
                  onClick={handleNavigateToApps}
                >
                  <Stack gap="md">
                    <Inline justify="between" align="start">
                      <div className="bezent-entitlement-box">
                        <div
                          className={`bezent-entitlement-icon-box ${isEntitled ? app.iconBoxClass : 'bezent-entitlement-icon-box--muted'}`}
                        >
                          <BezentIcon name={app.icon} size={22} />
                        </div>
                        <Stack gap="xs">
                          <Inline gap="xs" align="center">
                            <h4>{app.shortName}</h4>
                            {isEntitled ? (
                              <Badge variant="success" size="sm" showDot>
                                Enabled
                              </Badge>
                            ) : (
                              <Badge variant="neutral" size="sm">
                                Not Entitled
                              </Badge>
                            )}
                          </Inline>
                          <span className="bezent-entitlement-desc">{app.name}</span>
                        </Stack>
                      </div>
                      <BezentIcon name="chevronRight" size={18} color="#94a3b8" />
                    </Inline>

                    <span className="bezent-entitlement-meta">{companyCountText}</span>
                  </Stack>
                </Card>
              );
            })}
          </Grid>
        </Section>
      </Stack>

      {/* 6. EDIT TENANT PROFILE DRAWER */}
      <EditTenantProfileDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        tenant={tenant}
        capacity={capacity}
        initialData={profileData}
        onSaveSuccess={handleSaveSuccess}
      />
    </Page>
  );
}

export default TenantProfilePage;
