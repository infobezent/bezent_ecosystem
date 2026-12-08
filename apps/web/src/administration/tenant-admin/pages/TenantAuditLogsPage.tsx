import { useState, useEffect, useCallback } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Toolbar,
  SearchInput,
  Select,
  Button,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Stack,
  Inline,
  StatStrip,
  Alert,
  EmptyState,
} from '../../../design-system/components';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import type { TenantAuditLogItem } from '../types/tenantAdmin.types';

const PAGE_LIMIT = 25;

function formatActionLabel(action: string): string {
  return action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getActionTone(action: string): 'info' | 'success' | 'warning' | 'neutral' {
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

export function TenantAuditLogsPage() {
  const { companies } = useTenantAdmin();
  const [logs, setLogs] = useState<TenantAuditLogItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [companyId, setCompanyId] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tenantAdminApi.listAuditLogs({
        search: debouncedSearch.trim() || undefined,
        companyId: companyId || undefined,
        page,
        limit: PAGE_LIMIT,
      });
      setLogs(res.items);
      setTotal(res.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, companyId, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
  const hasActiveFilters = Boolean(search.trim()) || Boolean(companyId);
  const selectedCompany = companies.find((c) => c.id === companyId);
  const activeScopeLabel = selectedCompany
    ? selectedCompany.displayName || selectedCompany.name
    : 'All Companies';

  return (
    <Page>
      <PageHeader
        title="Audit Logs"
        badge={
          <Badge variant="neutral" size="sm">
            {total} Events
          </Badge>
        }
        actions={
          <Button variant="secondary" size="md" onClick={loadLogs} disabled={loading} type="button">
            Refresh
          </Button>
        }
      />

      <Stack gap="md">
        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={loadLogs} type="button">
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        <StatStrip
          loading={loading && logs.length === 0}
          aria-label="Audit logs summary metrics"
          items={[
            {
              key: 'total-events',
              label: 'Total Events',
              tone: 'blue',
              value: total,
              subtext: 'Tenant-wide governance trail',
            },
            {
              key: 'page-progress',
              label: 'Viewing Page',
              tone: 'teal',
              value: `${page} / ${totalPages}`,
              subtext: `${PAGE_LIMIT} events per page`,
            },
            {
              key: 'active-scope',
              label: 'Active Scope',
              tone: 'neutral',
              value: activeScopeLabel,
              subtext: companyId ? 'Company-filtered' : 'Tenant + all companies',
            },
            {
              key: 'trail-integrity',
              label: 'Trail Integrity',
              tone: 'success',
              value: 'Immutable',
              subtext: 'Append-only security log',
            },
          ]}
        />

        <Toolbar
          left={
            <SearchInput
              placeholder="Search by actor, action, or target..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearch('');
                setPage(1);
              }}
              aria-label="Search audit logs"
            />
          }
          right={
            <Inline gap="sm" align="center">
              <Select
                aria-label="Filter by company"
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Companies & Tenant' },
                  ...companies.map((c) => ({
                    value: c.id,
                    label: c.displayName || c.name,
                  })),
                ]}
              />
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setCompanyId('');
                    setPage(1);
                  }}
                  type="button"
                >
                  Clear
                </Button>
              )}
            </Inline>
          }
        />

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Timestamp</TableHeaderCell>
                <TableHeaderCell>Action</TableHeaderCell>
                <TableHeaderCell>Actor</TableHeaderCell>
                <TableHeaderCell>Scope / Company</TableHeaderCell>
                <TableHeaderCell>Target</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={8} columns={5} label="Loading audit logs..." />
            ) : logs.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState
                      title="No Audit Events Found"
                      description={
                        hasActiveFilters
                          ? 'No governance events match your current search or company filter.'
                          : 'No administrative audit events have been recorded yet.'
                      }
                      primaryAction={
                        hasActiveFilters
                          ? {
                              label: 'Clear Filters',
                              onClick: () => {
                                setSearch('');
                                setCompanyId('');
                                setPage(1);
                              },
                            }
                          : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {logs.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{new Date(item.createdAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <Badge variant={getActionTone(item.action)} size="sm">
                        {formatActionLabel(item.action)}
                      </Badge>
                    </TableCell>
                    <TableCell>{item.actorEmail || item.actorUserId || 'System'}</TableCell>
                    <TableCell>{item.companyName || 'Tenant'}</TableCell>
                    <TableCell>
                      <span>
                        {item.targetType}: <code>{item.targetId}</code>
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
          </Table>
        </Card>

        {totalPages > 1 && (
          <Inline gap="sm" justify="between" align="center">
            <span className="bezent-text-muted">
              Page {page} of {totalPages} ({total} events)
            </span>
            <Inline gap="xs">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                type="button"
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                type="button"
              >
                Next
              </Button>
            </Inline>
          </Inline>
        )}
      </Stack>
    </Page>
  );
}
