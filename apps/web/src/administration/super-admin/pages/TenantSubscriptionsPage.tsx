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
import { superAdminApi, type TenantRecord } from '../api/superAdminApi';

export function TenantSubscriptionsPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<string>('all');

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listTenants({ page: 1, limit: 50 });
      setTenants(res.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tenant subscriptions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubscriptions();
  }, [fetchSubscriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      const summary = t.subscriptionSummary;
      const hasPlans = Boolean(summary?.activePlans?.length || summary?.hasTrial);
      if (modeFilter === 'paid' && (!hasPlans || summary?.hasTrial)) return false;
      if (modeFilter === 'trial' && !summary?.hasTrial) return false;
      if (modeFilter === 'none' && hasPlans) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        (summary?.activePlans || []).some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [tenants, search, modeFilter]);

  const paidCount = useMemo(
    () =>
      tenants.filter(
        (t) =>
          Boolean(t.subscriptionSummary?.activePlans?.length) && !t.subscriptionSummary?.hasTrial,
      ).length,
    [tenants],
  );
  const trialCount = useMemo(
    () => tenants.filter((t) => Boolean(t.subscriptionSummary?.hasTrial)).length,
    [tenants],
  );
  const totalSeats = useMemo(
    () => tenants.reduce((sum, t) => sum + (t.subscriptionSummary?.totalSeats ?? 0), 0),
    [tenants],
  );

  const hasFilters = Boolean(search.trim()) || modeFilter !== 'all';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Tenant Subscriptions"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchSubscriptions}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Tenant subscriptions summary"
          items={[
            {
              key: 'total-tenants',
              label: 'Total Tenants',
              tone: 'neutral',
              value: tenants.length,
            },
            {
              key: 'paid-tenants',
              label: 'Active Paid',
              tone: 'success',
              value: paidCount,
            },
            {
              key: 'trial-tenants',
              label: 'Evaluation Trials',
              tone: 'warning',
              value: trialCount,
            },
            {
              key: 'licensed-seats',
              label: 'Licensed Seats',
              tone: 'blue',
              value: totalSeats,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search tenant or plan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search tenant subscriptions"
              />
              <Select
                aria-label="Filter by subscription mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Subscriptions' },
                  { value: 'paid', label: 'Paid Only' },
                  { value: 'trial', label: 'Trial Only' },
                  { value: 'none', label: 'No Subscription' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setModeFilter('all');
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
          <Alert
            variant="error"
            title="Failed to load subscriptions"
            onDismiss={() => setError(null)}
          >
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Tenant</TableHeaderCell>
                <TableHeaderCell>Applications</TableHeaderCell>
                <TableHeaderCell>Plans</TableHeaderCell>
                <TableHeaderCell>Seats</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={8} columns={6} label="Loading tenant subscriptions..." />
            ) : filtered.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No tenant subscriptions active"
                      description="Customer tenant subscription assignments, commercial terms, and renewal states will appear here."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filtered.map((tenant) => {
                  const summary = tenant.subscriptionSummary;
                  const apps = tenant.activeModules || [];
                  const seats = summary?.totalSeats ?? 0;
                  const users = tenant.userCount ?? 0;

                  return (
                    <TableRow key={tenant.id}>
                      <TableCell>
                        <Inline gap="sm" align="center">
                          <Avatar
                            initials={tenant.name.slice(0, 2).toUpperCase()}
                            size="sm"
                            shape="square"
                          />
                          <Stack gap="none">
                            <strong>{tenant.name}</strong>
                            <span className="bezent-caption">{tenant.code}</span>
                          </Stack>
                        </Inline>
                      </TableCell>
                      <TableCell>
                        {apps.length > 0 ? (
                          <Inline gap="xs" wrap>
                            {apps.map((app) => (
                              <Badge key={app} variant="info" size="sm">
                                {app === 'project_management' ? 'PM' : app.toUpperCase()}
                              </Badge>
                            ))}
                          </Inline>
                        ) : (
                          <span className="bezent-caption">None</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {summary && (summary.activePlans?.length || summary.hasTrial) ? (
                          <span>
                            {summary.activePlans?.length
                              ? summary.activePlans.join(', ')
                              : 'Evaluation Trial'}
                          </span>
                        ) : (
                          <span className="bezent-caption">No subscription</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span>
                          {users} / {seats > 0 ? seats : '—'}
                        </span>
                      </TableCell>
                      <TableCell>
                        {summary?.hasTrial ? (
                          <Badge variant="warning" size="sm">
                            Trial
                          </Badge>
                        ) : summary?.activePlans?.length ? (
                          <Badge variant="success" size="sm">
                            Paid
                          </Badge>
                        ) : (
                          <Badge variant="neutral" size="sm">
                            Unassigned
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <IconButton
                          label="Manage Entitlements"
                          onClick={() => navigate(`/super-admin/tenants/${tenant.id}/entitlements`)}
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
