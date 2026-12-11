import { useState, useEffect, useCallback, useMemo } from 'react';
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
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Badge,
  Button,
  Alert,
  LoadingState,
  EmptyState,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import {
  superAdminApi,
  type DashboardOverview,
  type NeedsAttentionItem,
} from '../api/superAdminApi';
import {
  formatAuditAction,
  getAuditActionBadgeVariant,
  resolveAuditTarget,
  resolveAuditContext,
  formatAuditTimestamp,
} from '../utils/auditFormatters';

interface SuperAdminDashboardPageProps {
  initialData?: DashboardOverview;
}

export function SuperAdminDashboardPage({ initialData }: SuperAdminDashboardPageProps = {}) {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardOverview | null>(initialData ?? null);
  const [loading, setLoading] = useState<boolean>(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [chartMode, setChartMode] = useState<'bars' | 'line'>('bars');
  const [compositionView, setCompositionView] = useState<'health' | 'apps'>('health');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await superAdminApi.getDashboard();
      setData(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Dashboard data could not be loaded');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleAttentionAction = (item: NeedsAttentionItem) => {
    if (!item.nextBestAction) {
      navigate(`/super-admin/tenants/${item.tenantId}`);
      return;
    }
    if (item.nextBestAction.targetPath) {
      navigate(item.nextBestAction.targetPath);
      return;
    }
    if (item.nextBestAction.targetTab) {
      navigate(`/super-admin/tenants/${item.tenantId}?tab=${item.nextBestAction.targetTab}`);
      return;
    }
    navigate(`/super-admin/tenants/${item.tenantId}`);
  };

  // Build 7-day Platform Activity series from recentAuditLogs
  const activitySeries = useMemo(() => {
    const logs = data?.recentAuditLogs || [];
    const days: Array<{ key: string; label: string; count: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      days.push({ key, label, count: 0 });
    }
    for (const log of logs) {
      const dayKey = (log.createdAt || '').slice(0, 10);
      const bucket = days.find((b) => b.key === dayKey);
      if (bucket) bucket.count += 1;
    }
    return days;
  }, [data?.recentAuditLogs]);

  const maxActivity = Math.max(1, ...activitySeries.map((d) => d.count));

  const healthyCount =
    data?.customerHealth?.health.healthy ?? data?.metrics.healthSummary?.healthy ?? 0;
  const attentionCount =
    data?.customerHealth?.health.needsAttention ?? data?.metrics.healthSummary?.needsAttention ?? 0;
  const criticalCount =
    data?.customerHealth?.health.critical ?? data?.metrics.healthSummary?.critical ?? 0;
  const activeCount =
    data?.customerHealth?.lifecycle.active ??
    data?.metrics.customers?.active ??
    data?.metrics.activeTenants ??
    0;
  const suspendedCount =
    data?.customerHealth?.lifecycle.suspended ??
    data?.metrics.customers?.suspended ??
    data?.metrics.suspendedTenants ??
    0;

  const healthSegments = [
    { label: `${healthyCount} Healthy`, value: healthyCount, color: '#10b981' },
    { label: `${attentionCount} Needs Attention`, value: attentionCount, color: '#f59e0b' },
    { label: `${criticalCount} Critical`, value: criticalCount, color: '#ef4444' },
  ];

  const appSegments = (data?.applications || []).map((app, idx) => ({
    label: app.name,
    value: app.entitledTenantsCount || 0,
    color: ['#2563eb', '#14b8a6', '#8b5cf6'][idx % 3]!,
  }));

  const activeSegments = compositionView === 'health' ? healthSegments : appSegments;
  const donutTotal = activeSegments.reduce((s, x) => s + x.value, 0);
  const donutR = 36;
  const donutC = 2 * Math.PI * donutR;
  let cumulativeOffset = 0;

  return (
    <Page>
      <PageHeader
        title="Super Admin Dashboard"
        subtitle="Live customer and platform operations"
        actions={
          <Inline gap="sm">
            <Button
              variant="secondary"
              onClick={fetchOverview}
              disabled={loading}
              leftIcon={<BezentIcon name="refresh" size={16} color="currentColor" />}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              onClick={() => navigate('/super-admin/provisioning')}
              leftIcon={<BezentIcon name="plus" size={16} color="currentColor" />}
            >
              Provision Customer
            </Button>
          </Inline>
        }
      />

      {error && (
        <Alert variant="error" title="Dashboard data could not be loaded">
          <Stack gap="sm">
            <span>{error}</span>
            <div>
              <Button variant="secondary" size="sm" onClick={fetchOverview}>
                Retry
              </Button>
            </div>
          </Stack>
        </Alert>
      )}

      {loading && !data && <LoadingState label="Loading live operational metrics..." />}

      {data && (
        <Stack gap="lg">
          {/* 1. Top Pastel KPI Row (Tenant Admin / Workforce style) */}
          <div className="bezent-sa-kpi-grid">
            <button
              type="button"
              className="bezent-sa-kpi-card bezent-sa-kpi-card--blue"
              onClick={() => navigate('/super-admin/tenants')}
            >
              <Stack gap="xs">
                <span className="bezent-sa-kpi-card__label">Customers</span>
                <Inline gap="sm" align="baseline" wrap>
                  <strong className="bezent-sa-kpi-value">
                    {data.metrics.customers?.total ?? data.metrics.totalTenants}
                  </strong>
                  <Badge variant="success" size="sm">
                    {data.metrics.customers?.active ?? data.metrics.activeTenants} Active
                  </Badge>
                  {(data.metrics.customers?.suspended ?? data.metrics.suspendedTenants) > 0 && (
                    <Badge variant="danger" size="sm">
                      {data.metrics.customers?.suspended ?? data.metrics.suspendedTenants} Suspended
                    </Badge>
                  )}
                </Inline>
              </Stack>
              <div className="bezent-sa-kpi-card__footer">
                <span className="bezent-sa-kpi-card__dot bezent-sa-kpi-card__dot--blue" />
                <span>View Customers →</span>
              </div>
            </button>

            <button
              type="button"
              className="bezent-sa-kpi-card bezent-sa-kpi-card--teal"
              onClick={() => navigate('/super-admin/companies')}
            >
              <Stack gap="xs">
                <span className="bezent-sa-kpi-card__label">Companies</span>
                <Inline gap="sm" align="baseline" wrap>
                  <strong className="bezent-sa-kpi-value">
                    {data.metrics.companies?.total ?? data.metrics.totalCompanies}
                  </strong>
                  <Badge variant="success" size="sm">
                    {data.metrics.companies?.active ?? data.metrics.activeCompanies} Active
                  </Badge>
                  {(data.metrics.companies?.suspended ?? data.metrics.suspendedCompanies) > 0 && (
                    <Badge variant="danger" size="sm">
                      {data.metrics.companies?.suspended ?? data.metrics.suspendedCompanies}{' '}
                      Suspended
                    </Badge>
                  )}
                  {(data.metrics.companies?.withoutAdmin ?? 0) > 0 && (
                    <Badge variant="warning" size="sm">
                      {data.metrics.companies?.withoutAdmin} Without Admin
                    </Badge>
                  )}
                </Inline>
              </Stack>
              <div className="bezent-sa-kpi-card__footer">
                <span className="bezent-sa-kpi-card__dot bezent-sa-kpi-card__dot--teal" />
                <span>Manage Companies →</span>
              </div>
            </button>

            <button
              type="button"
              className="bezent-sa-kpi-card bezent-sa-kpi-card--indigo"
              onClick={() => navigate('/super-admin/users')}
            >
              <Stack gap="xs">
                <span className="bezent-sa-kpi-card__label">Platform Users</span>
                <Inline gap="sm" align="baseline" wrap>
                  <strong className="bezent-sa-kpi-value">
                    {data.metrics.platformUsers?.total ?? data.metrics.totalUsers}
                  </strong>
                  <Badge variant="info" size="sm">
                    {data.metrics.platformUsers?.active ?? data.metrics.activeUsers ?? 0} Active
                  </Badge>
                  {(data.metrics.platformUsers?.suspended ?? data.metrics.suspendedUsers ?? 0) >
                    0 && (
                    <Badge variant="danger" size="sm">
                      {data.metrics.platformUsers?.suspended ?? data.metrics.suspendedUsers}{' '}
                      Suspended
                    </Badge>
                  )}
                </Inline>
              </Stack>
              <div className="bezent-sa-kpi-card__footer">
                <span className="bezent-sa-kpi-card__dot bezent-sa-kpi-card__dot--indigo" />
                <span>Manage Users →</span>
              </div>
            </button>

            <button
              type="button"
              className="bezent-sa-kpi-card bezent-sa-kpi-card--amber"
              onClick={() => navigate('/super-admin/company-admins')}
            >
              <Stack gap="xs">
                <span className="bezent-sa-kpi-card__label">Company Administrators</span>
                <Inline gap="sm" align="baseline" wrap>
                  <strong className="bezent-sa-kpi-value">
                    {data.metrics.companyAdmins?.uniqueAdmins ?? data.metrics.uniqueAdmins ?? 0}
                  </strong>
                  <Badge variant="info" size="sm">
                    {data.metrics.companyAdmins?.totalAssignments ??
                      data.metrics.adminAssignments ??
                      0}{' '}
                    Assignments
                  </Badge>
                  {(data.metrics.companyAdmins?.companiesWithoutAdmin ??
                    data.metrics.companiesWithoutAdmin ??
                    0) > 0 && (
                    <Badge variant="warning" size="sm">
                      {data.metrics.companyAdmins?.companiesWithoutAdmin ??
                        data.metrics.companiesWithoutAdmin}{' '}
                      Unmanaged
                    </Badge>
                  )}
                </Inline>
              </Stack>
              <div className="bezent-sa-kpi-card__footer">
                <span className="bezent-sa-kpi-card__dot bezent-sa-kpi-card__dot--amber" />
                <span>Manage Admins →</span>
              </div>
            </button>
          </div>

          {/* 2. Analytics Row (Tenant Admin Dashboard style: Platform Activity + Customer Health Composition) */}
          <Grid columns={2} gap="md">
            <Card>
              <CardHeader>
                <div className="bezent-sa-card-header-row">
                  <CardTitle>Platform Activity</CardTitle>
                  <div className="bezent-sa-segmented" role="group" aria-label="Activity view">
                    <button
                      type="button"
                      className={`bezent-sa-segmented__btn ${chartMode === 'bars' ? 'is-active' : ''}`}
                      onClick={() => setChartMode('bars')}
                    >
                      Bars
                    </button>
                    <button
                      type="button"
                      className={`bezent-sa-segmented__btn ${chartMode === 'line' ? 'is-active' : ''}`}
                      onClick={() => setChartMode('line')}
                    >
                      Line
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardBody>
                <svg width="100%" height="190" viewBox="0 0 560 190" aria-label="Platform activity">
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = 155 - t * 130;
                    const val = Math.round(t * maxActivity);
                    return (
                      <g key={t}>
                        <line
                          x1="40"
                          y1={y}
                          x2="545"
                          y2={y}
                          stroke="#e2e8f0"
                          strokeDasharray="3 3"
                        />
                        <text x="28" y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                          {val}
                        </text>
                      </g>
                    );
                  })}
                  {chartMode === 'bars' ? (
                    activitySeries.map((b, i) => {
                      const slotW = 500 / activitySeries.length;
                      const x = 42 + i * slotW + (slotW - 22) / 2;
                      const barH = Math.max(4, (b.count / maxActivity) * 130);
                      const y = 155 - barH;
                      return (
                        <g key={b.key}>
                          <rect
                            x={x}
                            y={y}
                            width="22"
                            height={barH}
                            rx="6"
                            fill={b.count > 0 ? '#14b8a6' : '#cbd5e1'}
                          />
                          <text x={x + 11} y="178" textAnchor="middle" fontSize="11" fill="#64748b">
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
                            const cy = 155 - (b.count / maxActivity) * 130;
                            return `${cx},${cy}`;
                          })
                          .join(' ')}
                      />
                      {activitySeries.map((b, i) => {
                        const slotW = 500 / activitySeries.length;
                        const cx = 42 + i * slotW + slotW / 2;
                        const cy = 155 - (b.count / maxActivity) * 130;
                        return (
                          <g key={b.key}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r="4.5"
                              fill="#2563eb"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                            <text x={cx} y="178" textAnchor="middle" fontSize="11" fill="#64748b">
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

            <Card>
              <CardHeader>
                <div className="bezent-sa-card-header-row">
                  <CardTitle>Customer Health</CardTitle>
                  <div className="bezent-sa-segmented" role="group" aria-label="Composition view">
                    <button
                      type="button"
                      className={`bezent-sa-segmented__btn ${compositionView === 'health' ? 'is-active' : ''}`}
                      onClick={() => setCompositionView('health')}
                    >
                      Health
                    </button>
                    <button
                      type="button"
                      className={`bezent-sa-segmented__btn ${compositionView === 'apps' ? 'is-active' : ''}`}
                      onClick={() => setCompositionView('apps')}
                    >
                      Apps
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardBody>
                <Stack gap="sm">
                  <div className="bezent-sa-comp-layout">
                    <svg width="128" height="128" viewBox="0 0 100 100" aria-label="Health donut">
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
                        {compositionView === 'health' ? 'TENANTS' : 'ENTITLED'}
                      </text>
                    </svg>

                    <div className="bezent-sa-comp-list">
                      <span className="bezent-caption">
                        {compositionView === 'health'
                          ? 'OPERATIONAL HEALTH'
                          : 'APPLICATION ADOPTION'}
                      </span>
                      {activeSegments.map((seg) => (
                        <div key={seg.label} className="bezent-sa-comp-item">
                          <span className="bezent-sa-comp-item__left">{seg.label}</span>
                          <span className="bezent-sa-comp-item__value">{seg.value}</span>
                        </div>
                      ))}
                      {compositionView === 'health' && (
                        <Inline gap="xs" align="center">
                          <span className="bezent-caption">ACCOUNT LIFECYCLE:</span>
                          <Badge variant="success" size="sm">
                            {activeCount} Active
                          </Badge>
                          <Badge variant={suspendedCount > 0 ? 'danger' : 'neutral'} size="sm">
                            {suspendedCount} Suspended
                          </Badge>
                        </Inline>
                      )}
                    </div>
                  </div>
                </Stack>
              </CardBody>
            </Card>
          </Grid>

          {/* 3. Bottom Balanced 2-Column Workspace (matching Tenant Admin Dashboard) */}
          <Grid columns={2} gap="md">
            {/* Left Column: Recent Customers + Needs Attention */}
            <Stack gap="md">
              <Card>
                <CardHeader>
                  <div className="bezent-sa-card-header-row">
                    <CardTitle>Recent Customers</CardTitle>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/super-admin/tenants')}
                    >
                      View All Customers →
                    </Button>
                  </div>
                </CardHeader>
                <CardBody>
                  {(data.recentTenants || []).length === 0 ? (
                    <EmptyState
                      title="No customer accounts"
                      description="No customer accounts have been registered yet."
                    />
                  ) : (
                    <Table compact>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Customer</TableHeaderCell>
                          <TableHeaderCell>Companies</TableHeaderCell>
                          <TableHeaderCell>Applications</TableHeaderCell>
                          <TableHeaderCell>Health</TableHeaderCell>
                          <TableHeaderCell align="right">Actions</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {data.recentTenants.slice(0, 6).map((tenant) => {
                          const healthStatus = tenant.health?.status;
                          const activeMods = tenant.activeModules ?? [];
                          return (
                            <TableRow key={tenant.id}>
                              <TableCell>
                                <Stack gap="none">
                                  <strong>{tenant.name}</strong>
                                  <span className="bezent-caption">
                                    Created {new Date(tenant.createdAt).toLocaleDateString()}
                                  </span>
                                </Stack>
                              </TableCell>
                              <TableCell>
                                {tenant.companyCount ?? 0}{' '}
                                {(tenant.companyCount ?? 0) === 1 ? 'Company' : 'Companies'}
                              </TableCell>
                              <TableCell>
                                {activeMods.length > 0 ? (
                                  <Inline gap="xs">
                                    {activeMods.map((mod) => (
                                      <Badge key={mod} variant="info" size="sm">
                                        {mod.toUpperCase()}
                                      </Badge>
                                    ))}
                                  </Inline>
                                ) : (
                                  <span className="bezent-caption">No active applications</span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    healthStatus === 'critical'
                                      ? 'danger'
                                      : healthStatus === 'needs_attention'
                                        ? 'warning'
                                        : 'success'
                                  }
                                  size="sm"
                                >
                                  {healthStatus === 'critical'
                                    ? 'Critical'
                                    : healthStatus === 'needs_attention'
                                      ? 'Needs Attention'
                                      : 'Healthy'}
                                </Badge>
                              </TableCell>
                              <TableCell align="right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => navigate(`/super-admin/tenants/${tenant.id}`)}
                                >
                                  Manage →
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader>
                  <div className="bezent-sa-card-header-row">
                    <CardTitle>Needs Attention</CardTitle>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/super-admin/tenants')}
                    >
                      View Directory →
                    </Button>
                  </div>
                </CardHeader>
                <CardBody>
                  {(data.needsAttention || []).length === 0 ? (
                    <EmptyState
                      title="All customer accounts healthy"
                      description="Everything requiring customer attention is currently resolved."
                    />
                  ) : (
                    <div className="bezent-sa-comp-list">
                      {data.needsAttention.slice(0, 4).map((item) => (
                        <div key={item.tenantId} className="bezent-sa-comp-item">
                          <Stack gap="none">
                            <Inline gap="xs" align="center">
                              <strong>{item.tenantName}</strong>
                              <Badge
                                variant={item.status === 'critical' ? 'danger' : 'warning'}
                                size="sm"
                              >
                                {item.status === 'critical' ? 'Critical' : 'Needs Attention'}
                              </Badge>
                            </Inline>
                            <span className="bezent-caption">{item.reason}</span>
                          </Stack>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleAttentionAction(item)}
                          >
                            {item.nextBestAction?.label || 'View Customer'} →
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            </Stack>

            {/* Right Column: Applications Summary + Recent Activity */}
            <Stack gap="md">
              <Card>
                <CardHeader>
                  <div className="bezent-sa-card-header-row">
                    <CardTitle>Applications</CardTitle>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/super-admin/modules')}
                    >
                      Manage Application Access →
                    </Button>
                  </div>
                </CardHeader>
                <CardBody>
                  <div className="bezent-sa-comp-list">
                    {(data.applications || []).map((app) => (
                      <div key={app.code} className="bezent-sa-comp-item">
                        <Stack gap="none">
                          <strong>{app.name}</strong>
                          <span className="bezent-caption">
                            {app.availability === 'GA'
                              ? `${app.entitledTenantsCount} Customers`
                              : 'Coming Soon'}
                          </span>
                        </Stack>
                        {app.availability === 'GA' ? (
                          <Badge variant="success" size="sm">
                            Generally Available
                          </Badge>
                        ) : (
                          <Badge variant="neutral" size="sm">
                            Coming Soon
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader>
                  <div className="bezent-sa-card-header-row">
                    <CardTitle>Recent Activity</CardTitle>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/super-admin/audit-logs')}
                    >
                      View Audit Logs →
                    </Button>
                  </div>
                </CardHeader>
                <CardBody>
                  {(data.recentAuditLogs || []).length === 0 ? (
                    <EmptyState
                      title="No administrative activity"
                      description="No recent administrative events recorded."
                    />
                  ) : (
                    <div className="bezent-sa-comp-list">
                      {data.recentAuditLogs.slice(0, 5).map((log) => {
                        const target = resolveAuditTarget(log);
                        const context = resolveAuditContext(log);
                        const time = formatAuditTimestamp(log.createdAt);

                        return (
                          <div key={log.id} className="bezent-sa-comp-item">
                            <Inline gap="sm" align="center">
                              <Badge variant={getAuditActionBadgeVariant(log.action)} size="sm">
                                {formatAuditAction(log.action)}
                              </Badge>
                              <Stack gap="none">
                                <strong>{target.label}</strong>
                                <span className="bezent-caption">
                                  {context.customer}
                                  {context.company ? ` · ${context.company}` : ''} ·{' '}
                                  {log.actorEmail || 'System'}
                                </span>
                              </Stack>
                            </Inline>
                            <span className="bezent-caption">{time.full}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardBody>
              </Card>
            </Stack>
          </Grid>
        </Stack>
      )}
    </Page>
  );
}
