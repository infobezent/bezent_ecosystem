import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardBody,
  Grid,
  Stack,
  Inline,
  Badge,
  Button,
  Avatar,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Alert,
  EmptyState,
  Skeleton,
} from '../../../design-system/components';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import type { TenantApplicationSummary, TenantAuditLogItem } from '../types/tenantAdmin.types';

export interface TenantAdminDashboardPageProps {
  initialApplications?: TenantApplicationSummary[] | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'CO';
}

function formatActionLabel(action: string): string {
  return action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getActionTone(action: string): 'info' | 'success' | 'warning' {
  const lower = action.toLowerCase();
  if (
    lower.includes('revoked') ||
    lower.includes('cancelled') ||
    lower.includes('disabled') ||
    lower.includes('demoted')
  ) {
    return 'warning';
  }
  if (
    lower.includes('created') ||
    lower.includes('enabled') ||
    lower.includes('accepted') ||
    lower.includes('promoted')
  ) {
    return 'success';
  }
  return 'info';
}

export function TenantAdminDashboardPage({
  initialApplications,
}: TenantAdminDashboardPageProps = {}) {
  const navigate = useNavigate();
  const { tenant, companies, capacity, entitlements = [], isLoading } = useTenantAdmin();

  const [totalUsersCount, setTotalUsersCount] = useState<number | null>(null);
  const [adminUsersCount, setAdminUsersCount] = useState<number | null>(null);
  const [pendingInvCount, setPendingInvCount] = useState<number | null>(null);
  const [applications, setApplications] = useState<TenantApplicationSummary[] | null>(
    initialApplications !== undefined ? initialApplications : null,
  );
  const [recentLogs, setRecentLogs] = useState<TenantAuditLogItem[]>([]);
  const [chartLogs, setChartLogs] = useState<TenantAuditLogItem[]>([]);
  const [chartMode, setChartMode] = useState<'bars' | 'line'>('bars');
  const [compositionView, setCompositionView] = useState<'users' | 'apps'>('users');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    setLoadError(null);
    const results = await Promise.allSettled([
      tenantAdminApi.listMembersPaged({ limit: 1 }),
      tenantAdminApi.listMembersPaged({ authority: 'tenant_admin', limit: 1 }),
      tenantAdminApi.listInvitations({ status: 'pending', limit: 1 }),
      initialApplications === undefined
        ? tenantAdminApi.listApplications()
        : Promise.resolve(initialApplications),
      tenantAdminApi.listAuditLogs({ limit: 40 }),
    ]);

    const [allMemRes, adminMemRes, invRes, appsRes, logsRes] = results;

    if (allMemRes.status === 'fulfilled') setTotalUsersCount(allMemRes.value.total);
    else setTotalUsersCount(0);

    if (adminMemRes.status === 'fulfilled') setAdminUsersCount(adminMemRes.value.total);
    else setAdminUsersCount(0);

    if (invRes.status === 'fulfilled') setPendingInvCount(invRes.value.total);
    else setPendingInvCount(0);

    if (appsRes.status === 'fulfilled') setApplications(appsRes.value);
    else if (initialApplications === undefined) setApplications(null);

    if (logsRes.status === 'fulfilled') {
      setChartLogs(logsRes.value.items);
      setRecentLogs(logsRes.value.items.slice(0, 4));
    } else {
      setChartLogs([]);
      setRecentLogs([]);
    }

    if (results.every((r) => r.status === 'rejected')) {
      setLoadError('Unable to load tenant summary metrics. Please retry.');
    }
  }, [initialApplications]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  // Canonical capacity calculations
  const capacityUsed = capacity?.used ?? capacity?.currentCompanies ?? companies.length;
  const capacityMax = capacity?.max ?? capacity?.maxCompanies;
  const capacityRemaining =
    capacity?.remaining ??
    capacity?.availableCapacity ??
    (capacityMax !== undefined ? Math.max(0, capacityMax - capacityUsed) : undefined);

  const isAtCapacity =
    capacity?.canCreateCompany === false ||
    capacity?.isAtCapacity === true ||
    (capacityRemaining !== undefined && capacityRemaining <= 0) ||
    (capacityMax !== undefined && capacityUsed >= capacityMax);

  // Application entitlement counts
  const canonicalApps = [
    { code: 'hrms', name: 'HRMS' },
    { code: 'crm', name: 'CRM' },
    { code: 'project_management', name: 'Project Management' },
  ];

  const appEntitlements = canonicalApps.map((app) => {
    const fromApi = applications?.find((a) => {
      const code = a.code || a.moduleCode || a.id;
      return typeof code === 'string' && code.trim().toLowerCase() === app.code.toLowerCase();
    });
    const fromContext = entitlements.some((e) => {
      if (typeof e !== 'string') return false;
      const normalized = e.trim().toLowerCase();
      return normalized === app.code.toLowerCase() || normalized === app.name.toLowerCase();
    });
    const isEntitled = Boolean(
      fromApi ? (fromApi.tenantEntitled ?? fromApi.status === 'active') : fromContext,
    );
    return {
      ...app,
      isEntitled,
      enabledCompaniesCount: fromApi?.enabledCompaniesCount ?? 0,
      totalCompaniesCount: fromApi?.totalCompaniesCount ?? companies.length,
    };
  });

  const entitledCount = appEntitlements.filter((a) => a.isEntitled).length || entitlements.length;

  // Build 7-day activity buckets from audit logs
  const activitySeries = useMemo(() => {
    const buckets: Array<{ label: string; count: number }> = [];
    const now = new Date();
    const map = new Map<string, number>();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      map.set(key, 0);
      buckets.push({ label, count: 0 });
    }

    const keys = Array.from(map.keys());
    for (const log of chartLogs) {
      const dayKey = new Date(log.createdAt).toISOString().slice(0, 10);
      const idx = keys.indexOf(dayKey);
      if (idx >= 0 && buckets[idx]) {
        buckets[idx]!.count += 1;
      }
    }

    return buckets;
  }, [chartLogs]);

  const maxActivity = Math.max(4, ...activitySeries.map((b) => b.count));

  // Composition Donut calculations
  const standardUsersCount =
    totalUsersCount !== null && adminUsersCount !== null
      ? Math.max(0, totalUsersCount - adminUsersCount)
      : 0;
  const pendingCount = pendingInvCount ?? 0;
  const adminsCount = adminUsersCount ?? 0;

  const userSegments = [
    { label: 'Standard Members', value: standardUsersCount, color: '#10b981' },
    { label: 'Tenant Admins', value: adminsCount, color: '#2563eb' },
    { label: 'Pending Invites', value: pendingCount, color: '#f59e0b' },
  ];

  const appSegments = [
    {
      label: 'HRMS',
      value: appEntitlements.find((a) => a.code === 'hrms')?.enabledCompaniesCount ?? 0,
      color: '#10b981',
    },
    {
      label: 'CRM',
      value: appEntitlements.find((a) => a.code === 'crm')?.enabledCompaniesCount ?? 0,
      color: '#2563eb',
    },
    {
      label: 'Project Management',
      value:
        appEntitlements.find((a) => a.code === 'project_management')?.enabledCompaniesCount ?? 0,
      color: '#f59e0b',
    },
  ];

  const activeSegments = compositionView === 'users' ? userSegments : appSegments;
  const donutTotal = activeSegments.reduce((s, seg) => s + seg.value, 0);

  // Action Center / Needs Attention items
  const attentionItems: Array<{
    id: string;
    variant: 'warning' | 'info';
    message: string;
    actionLabel?: string;
    actionPath?: string;
  }> = [];

  if (isAtCapacity) {
    attentionItems.push({
      id: 'capacity_reached',
      variant: 'warning',
      message: `Company capacity reached (${capacityUsed} of ${capacityMax} used). Contact Super Admin to request an increase.`,
    });
  }

  if (!isLoading && companies.length === 0) {
    attentionItems.push({
      id: 'no_companies',
      variant: 'info',
      message:
        'No companies configured yet. Create your first company to distribute applications and manage access.',
      actionLabel: 'Create Company',
      actionPath: '/tenant-admin/tenant/companies/new',
    });
  }

  const inactiveCompanies = companies.filter((c) => c.status !== 'active');
  if (inactiveCompanies.length > 0) {
    attentionItems.push({
      id: 'inactive_companies',
      variant: 'warning',
      message: `${inactiveCompanies.length} company account${inactiveCompanies.length > 1 ? 's are' : ' is'} currently inactive.`,
      actionLabel: 'Review',
      actionPath: '/tenant-admin/tenant/companies',
    });
  }

  if (pendingInvCount !== null && pendingInvCount > 0) {
    attentionItems.push({
      id: 'pending_invitations',
      variant: 'info',
      message: `${pendingInvCount} user invitation${pendingInvCount === 1 ? ' is' : 's are'} awaiting acceptance.`,
      actionLabel: 'View Invitations',
      actionPath: '/tenant-admin/access/users/invitations',
    });
  }

  const topCompanies = companies.slice(0, 7);
  const donutR = 36;
  const donutC = 2 * Math.PI * donutR;

  let cumulativeOffset = 0;

  return (
    <Page>
      {/* 1. Executive Header */}
      <PageHeader
        title={tenant?.name || 'Tenant Administration'}
        badge={
          <Inline gap="xs" align="center">
            <Badge variant={tenant?.status === 'active' ? 'success' : 'neutral'} size="sm">
              {(tenant?.status || 'active').toUpperCase()}
            </Badge>
            {tenant?.code && (
              <Badge variant="neutral" size="sm">
                {tenant.code}
              </Badge>
            )}
            <span className="bezent-sr-only">Tenant Administration Control Center</span>
          </Inline>
        }
        actions={
          <Inline gap="sm">
            <Button
              variant="secondary"
              size="md"
              onClick={() => navigate('/tenant-admin/access/users/members')}
              type="button"
            >
              Invite User
            </Button>
            <Inline gap="xs">
              <Button
                variant="primary"
                size="md"
                disabled={isAtCapacity}
                title={isAtCapacity ? 'Company capacity reached' : undefined}
                onClick={() => navigate('/tenant-admin/tenant/companies/new')}
                type="button"
              >
                + Add Company
              </Button>
              {isAtCapacity && (
                <Badge variant="warning" size="sm">
                  Capacity Reached
                </Badge>
              )}
            </Inline>
          </Inline>
        }
      />

      <Stack gap="md">
        {loadError && (
          <Alert variant="danger" onDismiss={() => setLoadError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={loadDashboardData} type="button">
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 2. Top Pastel KPI Row (Workforce Overview style — clean cards, no right rings) */}
        <div className="bezent-ta-kpi-grid">
          <button
            type="button"
            className="bezent-ta-kpi-card bezent-ta-kpi-card--blue"
            onClick={() => navigate('/tenant-admin/tenant/companies')}
          >
            <div className="bezent-ta-kpi-card__body">
              <div className="bezent-ta-kpi-card__meta">
                <span className="bezent-ta-kpi-card__label">Companies</span>
                {isLoading && !tenant ? (
                  <Skeleton width="72px" height="28px" />
                ) : (
                  <strong className="bezent-ta-kpi-card__value">
                    {capacityUsed} / {capacityMax !== undefined ? capacityMax : '∞'}
                  </strong>
                )}
              </div>
            </div>
            <div className="bezent-ta-kpi-card__footer">
              <span className="bezent-ta-kpi-card__dot bezent-ta-kpi-card__dot--blue" />
              <span>
                {capacityRemaining !== undefined
                  ? `${capacityRemaining} remaining`
                  : 'Within limit'}
              </span>
            </div>
          </button>

          <button
            type="button"
            className="bezent-ta-kpi-card bezent-ta-kpi-card--green"
            onClick={() => navigate('/tenant-admin/access/users/members')}
          >
            <div className="bezent-ta-kpi-card__body">
              <div className="bezent-ta-kpi-card__meta">
                <span className="bezent-ta-kpi-card__label">Unique Tenant Users</span>
                {totalUsersCount === null ? (
                  <Skeleton width="64px" height="28px" />
                ) : (
                  <strong className="bezent-ta-kpi-card__value">{totalUsersCount}</strong>
                )}
              </div>
            </div>
            <div className="bezent-ta-kpi-card__footer">
              <span className="bezent-ta-kpi-card__dot bezent-ta-kpi-card__dot--green" />
              <span>Active Identities</span>
            </div>
          </button>

          <button
            type="button"
            className="bezent-ta-kpi-card bezent-ta-kpi-card--indigo"
            onClick={() => navigate('/tenant-admin/access/users/members')}
          >
            <div className="bezent-ta-kpi-card__body">
              <div className="bezent-ta-kpi-card__meta">
                <span className="bezent-ta-kpi-card__label">Tenant Admins</span>
                {adminUsersCount === null ? (
                  <Skeleton width="48px" height="28px" />
                ) : (
                  <strong className="bezent-ta-kpi-card__value">{adminUsersCount}</strong>
                )}
              </div>
            </div>
            <div className="bezent-ta-kpi-card__footer">
              <span className="bezent-ta-kpi-card__dot bezent-ta-kpi-card__dot--indigo" />
              <span>Governance</span>
            </div>
          </button>

          <button
            type="button"
            className="bezent-ta-kpi-card bezent-ta-kpi-card--amber"
            onClick={() => navigate('/tenant-admin/access/users/invitations')}
          >
            <div className="bezent-ta-kpi-card__body">
              <div className="bezent-ta-kpi-card__meta">
                <span className="bezent-ta-kpi-card__label">Pending Invites</span>
                {pendingInvCount === null ? (
                  <Skeleton width="48px" height="28px" />
                ) : (
                  <strong className="bezent-ta-kpi-card__value">{pendingInvCount}</strong>
                )}
              </div>
            </div>
            <div className="bezent-ta-kpi-card__footer">
              <span className="bezent-ta-kpi-card__dot bezent-ta-kpi-card__dot--amber" />
              <span>{pendingCount > 0 ? 'Awaiting Acceptance' : 'All Clear'}</span>
            </div>
          </button>

          <button
            type="button"
            className="bezent-ta-kpi-card bezent-ta-kpi-card--teal"
            onClick={() => navigate('/tenant-admin/applications/access')}
          >
            <div className="bezent-ta-kpi-card__body">
              <div className="bezent-ta-kpi-card__meta">
                <span className="bezent-ta-kpi-card__label">Application Entitlements</span>
                <strong className="bezent-ta-kpi-card__value">
                  {entitledCount} / {canonicalApps.length}
                </strong>
              </div>
            </div>
            <div className="bezent-ta-kpi-card__footer">
              <span className="bezent-ta-kpi-card__dot bezent-ta-kpi-card__dot--teal" />
              <span>Platform Scope</span>
            </div>
          </button>
        </div>

        {/* 3. Middle Visual Analytics Row (Bar/Line Chart + Composition Donut) */}
        <Grid columns={2} gap="md">
          {/* Left: Tenant Governance Activity Chart */}
          <Card>
            <CardHeader>
              <div className="bezent-ta-card-header-row">
                <CardTitle>Tenant Activity</CardTitle>
                <div className="bezent-ta-segmented" role="group" aria-label="Chart mode">
                  <button
                    className={`bezent-ta-segmented__btn ${chartMode === 'bars' ? 'is-active' : ''}`}
                    onClick={() => setChartMode('bars')}
                    type="button"
                  >
                    Bars
                  </button>
                  <button
                    className={`bezent-ta-segmented__btn ${chartMode === 'line' ? 'is-active' : ''}`}
                    onClick={() => setChartMode('line')}
                    type="button"
                  >
                    Line
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <svg
                width="100%"
                height="195"
                viewBox="0 0 560 195"
                role="img"
                aria-label="Tenant activity chart"
              >
                {/* Horizontal grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 20 + (1 - t) * 135;
                  return (
                    <g key={t}>
                      <line x1="34" y1={y} x2="546" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                      <text x="26" y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                        {Math.round(maxActivity * t)}
                      </text>
                    </g>
                  );
                })}

                {chartMode === 'bars' ? (
                  activitySeries.map((b, i) => {
                    const slotW = 500 / activitySeries.length;
                    const x = 42 + i * slotW + (slotW - 22) / 2;
                    const barH = Math.max(4, (b.count / maxActivity) * 135);
                    const y = 155 - barH;
                    return (
                      <g key={b.label}>
                        <rect
                          x={x}
                          y={y}
                          width="22"
                          height={barH}
                          rx="6"
                          fill={b.count > 0 ? '#14b8a6' : '#cbd5e1'}
                        />
                        <text x={x + 11} y="180" textAnchor="middle" fontSize="11" fill="#64748b">
                          {b.label}
                        </text>
                      </g>
                    );
                  })
                ) : (
                  <>
                    <polyline
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={activitySeries
                        .map((b, i) => {
                          const slotW = 500 / activitySeries.length;
                          const cx = 42 + i * slotW + slotW / 2;
                          const cy = 155 - (b.count / maxActivity) * 135;
                          return `${cx},${cy}`;
                        })
                        .join(' ')}
                    />
                    {activitySeries.map((b, i) => {
                      const slotW = 500 / activitySeries.length;
                      const cx = 42 + i * slotW + slotW / 2;
                      const cy = 155 - (b.count / maxActivity) * 135;
                      return (
                        <g key={b.label}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r="4.5"
                            fill="#2563eb"
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          />
                          <text x={cx} y="180" textAnchor="middle" fontSize="11" fill="#64748b">
                            {b.label}
                          </text>
                        </g>
                      );
                    })}
                  </>
                )}
              </svg>
            </CardBody>
          </Card>

          {/* Right: Access & Application Composition Donut */}
          <Card>
            <CardHeader>
              <div className="bezent-ta-card-header-row">
                <CardTitle>Tenant Composition</CardTitle>
                <div className="bezent-ta-segmented" role="group" aria-label="Composition view">
                  <button
                    className={`bezent-ta-segmented__btn ${compositionView === 'users' ? 'is-active' : ''}`}
                    onClick={() => setCompositionView('users')}
                    type="button"
                  >
                    Users
                  </button>
                  <button
                    className={`bezent-ta-segmented__btn ${compositionView === 'apps' ? 'is-active' : ''}`}
                    onClick={() => setCompositionView('apps')}
                    type="button"
                  >
                    Apps
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <div className="bezent-ta-comp-layout">
                <svg width="136" height="136" viewBox="0 0 100 100" aria-label="Composition donut">
                  <circle
                    cx="50"
                    cy="50"
                    r={donutR}
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="12"
                  />
                  {donutTotal > 0 &&
                    activeSegments.map((seg) => {
                      const len = (seg.value / donutTotal) * donutC;
                      const offset = -cumulativeOffset;
                      cumulativeOffset += len;
                      return (
                        <circle
                          key={seg.label}
                          cx="50"
                          cy="50"
                          r={donutR}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="12"
                          strokeDasharray={`${len} ${donutC}`}
                          strokeDashoffset={offset}
                          transform="rotate(-90 50 50)"
                        />
                      );
                    })}
                  <text
                    x="50"
                    y="48"
                    textAnchor="middle"
                    fontSize="15"
                    fontWeight="700"
                    fill="#0f172a"
                  >
                    {donutTotal}
                  </text>
                  <text x="50" y="61" textAnchor="middle" fontSize="8" fill="#64748b">
                    {compositionView === 'users' ? 'TOTAL' : 'DEPLOYED'}
                  </text>
                </svg>

                <div className="bezent-ta-comp-list">
                  {activeSegments.map((seg) => {
                    const pct = donutTotal > 0 ? Math.round((seg.value / donutTotal) * 100) : 0;
                    return (
                      <div key={seg.label} className="bezent-ta-comp-item">
                        <span className="bezent-ta-comp-item__left">
                          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                            <circle cx="5" cy="5" r="5" fill={seg.color} />
                          </svg>
                          <span>{seg.label}</span>
                        </span>
                        <span className="bezent-ta-comp-item__value">
                          {seg.value} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardBody>
          </Card>
        </Grid>

        {/* 4. Bottom Operational Row (Companies + Needs Attention + Applications Summary) */}
        <Grid columns={2} gap="md">
          <Card>
            <CardHeader>
              <div className="bezent-ta-card-header-row">
                <Inline gap="xs" align="center">
                  <CardTitle>Companies</CardTitle>
                  <Badge variant="neutral" size="sm">
                    {companies.length}
                  </Badge>
                </Inline>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/tenant-admin/tenant/companies')}
                  type="button"
                >
                  Manage Companies
                </Button>
              </div>
            </CardHeader>
            <CardBody>
              {topCompanies.length === 0 ? (
                <EmptyState
                  title="No Companies Configured"
                  description="Create your first company to distribute applications and manage access."
                  primaryAction={
                    !isAtCapacity
                      ? {
                          label: 'Add First Company',
                          onClick: () => navigate('/tenant-admin/tenant/companies/new'),
                        }
                      : undefined
                  }
                />
              ) : (
                <Table hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Company</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell align="right">Action</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {topCompanies.map((company) => (
                      <TableRow key={company.id}>
                        <TableCell>
                          <Inline gap="sm" align="center">
                            <Avatar initials={getInitials(company.name)} size="sm" />
                            <Stack gap="none">
                              <strong>{company.displayName || company.name}</strong>
                              <span className="bezent-text-muted">{company.code}</span>
                            </Stack>
                          </Inline>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={company.status === 'active' ? 'success' : 'neutral'}
                            size="sm"
                          >
                            {company.status.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              navigate(`/tenant-admin/tenant/companies/${company.id}/overview`)
                            }
                            type="button"
                          >
                            View Company
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardBody>
          </Card>

          <Stack gap="md">
            <Card>
              <CardHeader>
                <div className="bezent-ta-card-header-row">
                  <CardTitle>Needs Attention</CardTitle>
                  <Badge variant={attentionItems.length > 0 ? 'warning' : 'success'} size="sm">
                    {attentionItems.length > 0 ? `${attentionItems.length} Actionable` : 'Healthy'}
                  </Badge>
                </div>
              </CardHeader>
              <CardBody>
                {attentionItems.length === 0 ? (
                  <Alert variant="success">No administrative issues require attention.</Alert>
                ) : (
                  <Stack gap="sm">
                    {attentionItems.map((item) => (
                      <Alert key={item.id} variant={item.variant}>
                        <Inline justify="between" align="center" gap="sm">
                          <span>{item.message}</span>
                          {item.actionLabel && item.actionPath && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => navigate(item.actionPath!)}
                              type="button"
                            >
                              {item.actionLabel}
                            </Button>
                          )}
                        </Inline>
                      </Alert>
                    ))}
                  </Stack>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <div className="bezent-ta-card-header-row">
                  <CardTitle>Applications Summary</CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/tenant-admin/applications/access')}
                    type="button"
                  >
                    Manage Access
                  </Button>
                </div>
              </CardHeader>
              <CardBody>
                <div className="bezent-ta-comp-list">
                  {appEntitlements.map((app) => (
                    <div key={app.code} className="bezent-ta-comp-item">
                      <Stack gap="none">
                        <strong>{app.name}</strong>
                        <span className="bezent-text-muted">
                          {app.isEntitled
                            ? `${app.enabledCompaniesCount} of ${companies.length} companies enabled`
                            : 'Not included in tenant plan'}
                        </span>
                      </Stack>
                      <Badge variant={app.isEntitled ? 'success' : 'neutral'} size="sm">
                        {app.isEntitled ? 'Enabled' : 'Not Entitled'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <div className="bezent-ta-card-header-row">
                  <CardTitle>Recent Activity</CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/tenant-admin/governance/audit-logs')}
                    type="button"
                  >
                    View Logs
                  </Button>
                </div>
              </CardHeader>
              <CardBody>
                {recentLogs.length === 0 ? (
                  <span className="bezent-text-muted">
                    Administrative actions and security events will appear here.
                  </span>
                ) : (
                  <div className="bezent-ta-comp-list">
                    {recentLogs.map((log) => (
                      <div key={log.id} className="bezent-ta-comp-item">
                        <Inline gap="sm" align="center">
                          <Badge variant={getActionTone(log.action)} size="sm">
                            {formatActionLabel(log.action)}
                          </Badge>
                          <span>{log.actorEmail || log.actorUserId || 'System'}</span>
                        </Inline>
                        <span className="bezent-text-muted">
                          {new Date(log.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </Stack>
        </Grid>
      </Stack>
    </Page>
  );
}
