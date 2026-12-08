import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  StatStrip,
  Toolbar,
  SearchInput,
  Select,
  Button,
  IconButton,
  Badge,
  Avatar,
  Alert,
  EmptyState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { superAdminApi, type TenantRecord, type TenantSummaryMetrics } from '../api/superAdminApi';

export function TenantHealthPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [summary, setSummary] = useState<TenantSummaryMetrics | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [healthFilter, setHealthFilter] = useState<string>('all');

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, tenantsRes] = await Promise.all([
        superAdminApi.getTenantSummary().catch(() => null),
        superAdminApi.listTenants({ page: 1, limit: 50 }),
      ]);
      setSummary(summaryRes);
      setTenants(tenantsRes.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tenant health');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      const needsAttention = t.status !== 'active' || !t.primaryAdmin;
      if (healthFilter === 'healthy' && needsAttention) return false;
      if (healthFilter === 'attention' && !needsAttention) return false;
      if (!q) return true;
      return t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q);
    });
  }, [tenants, search, healthFilter]);

  const attentionCount = useMemo(
    () => tenants.filter((t) => t.status !== 'active' || !t.primaryAdmin).length,
    [tenants],
  );
  const healthyCount = Math.max(0, tenants.length - attentionCount);
  const hasFilters = Boolean(search.trim()) || healthFilter !== 'all';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Tenant Health"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchHealth}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Tenant health summary"
          items={[
            {
              key: 'total-tenants',
              label: 'Total Tenants',
              tone: 'neutral',
              value: summary ? summary.totalTenants : tenants.length,
            },
            {
              key: 'healthy-tenants',
              label: 'Healthy',
              tone: 'success',
              value: healthyCount,
            },
            {
              key: 'attention-tenants',
              label: 'Needs Attention',
              tone: 'warning',
              value: attentionCount,
            },
            {
              key: 'suspended-tenants',
              label: 'Suspended',
              tone: 'danger',
              value: summary ? summary.suspendedTenants : 0,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search tenants..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search tenant health"
              />
              <Select
                aria-label="Filter by health status"
                value={healthFilter}
                onChange={(e) => setHealthFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Health States' },
                  { value: 'healthy', label: 'Healthy' },
                  { value: 'attention', label: 'Needs Attention' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setHealthFilter('all');
                  }}
                >
                  Clear
                </Button>
              )}
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {filtered.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Failed to load health" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Tenant</TableHeaderCell>
                <TableHeaderCell>Lifecycle</TableHeaderCell>
                <TableHeaderCell>Primary Admin</TableHeaderCell>
                <TableHeaderCell>Companies</TableHeaderCell>
                <TableHeaderCell>Health</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={8} columns={6} label="Loading tenant health..." />
            ) : filtered.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="Tenant Health Monitoring"
                      description="Operational telemetry and deterministic customer attention states across all tenant environments."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filtered.map((t) => {
                  const isHealthy = t.status === 'active' && Boolean(t.primaryAdmin);
                  return (
                    <TableRow key={t.id}>
                      <TableCell>
                        <Inline gap="sm" align="center">
                          <Avatar
                            initials={t.name.slice(0, 2).toUpperCase()}
                            size="sm"
                            shape="square"
                          />
                          <Stack gap="none">
                            <strong>{t.name}</strong>
                            <span className="bezent-caption">{t.code}</span>
                          </Stack>
                        </Inline>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={t.status === 'active' ? 'success' : 'danger'}
                          size="sm"
                          showDot
                        >
                          {t.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {t.primaryAdmin ? (
                          <span>{t.primaryAdmin.email}</span>
                        ) : (
                          <Badge variant="warning" size="sm">
                            Unassigned
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{t.companiesCount ?? 0}</TableCell>
                      <TableCell>
                        <Badge variant={isHealthy ? 'success' : 'warning'} size="sm" showDot>
                          {isHealthy ? 'Healthy' : 'Attention'}
                        </Badge>
                      </TableCell>
                      <TableCell align="right">
                        <IconButton
                          label="View Tenant"
                          onClick={() => navigate(`/super-admin/tenants/${t.id}`)}
                        >
                          <BezentIcon name="eye" size={16} color="currentColor" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            )}
          </Table>
        </Card>
      </Stack>
    </Page>
  );
}
