import { useState, useEffect, useCallback } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Toolbar,
  SearchInput,
  Select,
  Button,
  Modal,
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
import type { TenantInvitationItem } from '../types/tenantAdmin.types';

const PAGE_LIMIT = 25;

export function TenantInvitationsPage() {
  const { companies } = useTenantAdmin();
  const [invitations, setInvitations] = useState<TenantInvitationItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [summaryCounts, setSummaryCounts] = useState<{
    total: number;
    pending: number;
    accepted: number;
    expired: number;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [companyId, setCompanyId] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [cancelTarget, setCancelTarget] = useState<TenantInvitationItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const loadSummary = useCallback(async () => {
    try {
      const [allRes, pendingRes, acceptedRes, expiredRes] = await Promise.all([
        tenantAdminApi.listInvitations({ limit: 1 }),
        tenantAdminApi.listInvitations({ status: 'pending', limit: 1 }),
        tenantAdminApi.listInvitations({ status: 'accepted', limit: 1 }),
        tenantAdminApi.listInvitations({ status: 'expired', limit: 1 }),
      ]);
      setSummaryCounts({
        total: allRes.total,
        pending: pendingRes.total,
        accepted: acceptedRes.total,
        expired: expiredRes.total,
      });
    } catch {
      // Non-blocking: main table handles error reporting
    }
  }, []);

  const loadInvitations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tenantAdminApi.listInvitations({
        search: debouncedSearch.trim() || undefined,
        status:
          statusFilter !== 'all'
            ? (statusFilter as 'pending' | 'accepted' | 'expired' | 'cancelled')
            : undefined,
        companyId: companyId || undefined,
        page,
        limit: PAGE_LIMIT,
      });
      setInvitations(res.items);
      setTotal(res.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invitations');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, companyId, page]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  const hasActiveFilters = Boolean(search.trim()) || statusFilter !== 'all' || Boolean(companyId);

  const handleResend = async (inv: TenantInvitationItem) => {
    setBusyId(inv.id);
    setError(null);
    setActionMessage(null);
    try {
      const res = await tenantAdminApi.resendCompanyInvitation(inv.companyId, inv.id);
      setActionMessage(res.message || `Invitation re-sent to ${inv.email}`);
      await Promise.all([loadInvitations(), loadSummary()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (inv: TenantInvitationItem) => {
    setBusyId(inv.id);
    setError(null);
    setActionMessage(null);
    try {
      const res = await tenantAdminApi.cancelCompanyInvitation(inv.companyId, inv.id);
      setActionMessage(res.message || `Invitation for ${inv.email} cancelled.`);
      await Promise.all([loadInvitations(), loadSummary()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to cancel invitation');
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <Page>
      <PageHeader
        title="Tenant Invitations"
        badge={
          <Badge variant="neutral" size="sm">
            {summaryCounts ? summaryCounts.total : total}
          </Badge>
        }
      />

      <Stack gap="md">
        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={loadInvitations} type="button">
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {actionMessage && (
          <Alert variant="success" onDismiss={() => setActionMessage(null)}>
            {actionMessage}
          </Alert>
        )}

        <StatStrip
          loading={summaryCounts === null && loading}
          aria-label="Tenant invitations summary metrics"
          items={[
            {
              key: 'total-invitations',
              label: 'Total Invitations',
              tone: 'blue',
              value: summaryCounts ? summaryCounts.total : '—',
              subtext: 'Across all companies',
            },
            {
              key: 'pending-invitations',
              label: 'Pending',
              tone: 'warning',
              value: summaryCounts ? summaryCounts.pending : '—',
              subtext: 'Awaiting acceptance',
            },
            {
              key: 'accepted-invitations',
              label: 'Accepted',
              tone: 'success',
              value: summaryCounts ? summaryCounts.accepted : '—',
              subtext: 'Active workspace users',
            },
            {
              key: 'expired-invitations',
              label: 'Expired',
              tone: 'neutral',
              value: summaryCounts ? summaryCounts.expired : '—',
              subtext: 'Can be re-sent anytime',
            },
          ]}
        />

        <Toolbar
          left={
            <SearchInput
              placeholder="Search by email or company..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearch('');
                setPage(1);
              }}
              aria-label="Search tenant invitations"
            />
          }
          right={
            <Inline gap="sm" align="center">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'accepted', label: 'Accepted' },
                  { value: 'expired', label: 'Expired' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
              <Select
                aria-label="Filter by company"
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Companies' },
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
                    setStatusFilter('all');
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
                <TableHeaderCell>Email</TableHeaderCell>
                <TableHeaderCell>Company</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Expires</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={6} columns={6} label="Loading invitations..." />
            ) : invitations.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No Invitations Found"
                      description={
                        hasActiveFilters
                          ? 'No invitations match your current search or filter criteria.'
                          : 'No user invitations have been sent across your companies yet.'
                      }
                      primaryAction={
                        hasActiveFilters
                          ? {
                              label: 'Clear Filters',
                              onClick: () => {
                                setSearch('');
                                setStatusFilter('all');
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
                {invitations.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <strong>{inv.email}</strong>
                    </TableCell>
                    <TableCell>{inv.companyName}</TableCell>
                    <TableCell>{inv.roleLabel}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          inv.status === 'pending'
                            ? 'warning'
                            : inv.status === 'accepted'
                              ? 'success'
                              : 'neutral'
                        }
                        size="sm"
                      >
                        {inv.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(inv.expiresAt).toLocaleDateString()}</TableCell>
                    <TableCell align="right">
                      {inv.status === 'pending' || inv.status === 'expired' ? (
                        <Inline gap="xs" justify="end">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busyId === inv.id}
                            onClick={() => handleResend(inv)}
                            type="button"
                          >
                            Resend
                          </Button>
                          {inv.status === 'pending' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busyId === inv.id}
                              onClick={() => setCancelTarget(inv)}
                              type="button"
                            >
                              Cancel
                            </Button>
                          )}
                        </Inline>
                      ) : (
                        '—'
                      )}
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
              Page {page} of {totalPages} ({total} total)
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

      {cancelTarget && (
        <Modal
          isOpen={Boolean(cancelTarget)}
          onClose={() => setCancelTarget(null)}
          title="Cancel Invitation"
          description={`Cancel pending invitation for ${cancelTarget.email}?`}
          size="sm"
          footer={
            <Inline gap="sm" justify="end">
              <Button
                variant="secondary"
                onClick={() => setCancelTarget(null)}
                disabled={busyId === cancelTarget.id}
                type="button"
              >
                Keep Invitation
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const target = cancelTarget;
                  setCancelTarget(null);
                  await handleCancel(target);
                }}
                loading={busyId === cancelTarget.id}
                type="button"
              >
                Cancel Invitation
              </Button>
            </Inline>
          }
        >
          <Alert variant="warning">
            Cancelling this invitation will also revoke any unaccepted company access granted for{' '}
            <strong>{cancelTarget.companyName}</strong>.
          </Alert>
        </Modal>
      )}
    </Page>
  );
}
