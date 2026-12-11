import { useState, useEffect, useCallback } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  StatStrip,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Button,
  IconButton,
  SearchInput,
  Select,
  Alert,
  EmptyState,
  Toolbar,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import { useAuth } from '../../../platform/auth';
import { superAdminApi, type PlatformUserSummary, type TenantRecord } from '../api/superAdminApi';

const formatRoleLabel = (role: string): string => {
  switch (role) {
    case 'company_admin':
      return 'Company Admin';
    case 'hr_manager':
      return 'HR Manager';
    case 'employee':
      return 'Employee';
    case 'user':
      return 'User';
    default:
      return role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
};

export function PlatformUsersPage() {
  const { access } = useAuth();
  const toast = useToast();
  const currentUserId = access?.user?.id;

  const [users, setUsers] = useState<PlatformUserSummary[]>([]);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTenantId, setSelectedTenantId] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, tenantsRes] = await Promise.all([
        superAdminApi.listUsers({
          tenantId: selectedTenantId !== 'all' ? selectedTenantId : undefined,
          search: search.trim() || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        superAdminApi.listTenants({ limit: 100 }),
      ]);
      setUsers(usersRes.items);
      setTotal(usersRes.total);
      setTenants(tenantsRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load platform users');
    } finally {
      setLoading(false);
    }
  }, [selectedTenantId, search, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleStatus = async (user: PlatformUserSummary) => {
    if (user.isSuperAdmin) {
      setError('Super Admin accounts cannot be suspended from user directory.');
      return;
    }
    if (user.id === currentUserId) {
      setError('Cannot suspend your own active administrator account.');
      return;
    }
    const newStatus = user.status === 'active' ? 'suspended' : 'active';
    try {
      await superAdminApi.updateUserStatus(user.id, newStatus);
      toast.success(
        `User ${user.email} status changed to ${newStatus === 'active' ? 'Active' : 'Suspended'}.`,
      );
      await fetchUsers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update user status');
    }
  };

  const renderMemberships = (memberships?: PlatformUserSummary['memberships']) => {
    if (!memberships || memberships.length === 0) {
      return <span className="bezent-caption">No company memberships</span>;
    }

    return (
      <Stack gap="xs">
        {memberships.map((m, idx) => {
          const roleLabel = formatRoleLabel(m.role);
          const company = m.companyName || 'Company';
          const tenant = m.tenantName || m.tenantId;
          return (
            <span key={idx} className="bezent-caption">
              <strong>{roleLabel}</strong> at {company} ({tenant})
            </span>
          );
        })}
      </Stack>
    );
  };

  const superAdminCount = users.filter((u) => u.isSuperAdmin).length;
  const activeCount = users.filter((u) => u.status === 'active').length;
  const suspendedCount = users.filter((u) => u.status !== 'active').length;

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Platform Users"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchUsers}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Platform users summary"
          items={[
            {
              key: 'total-users',
              label: 'Total Users',
              tone: 'neutral',
              value: total || users.length,
            },
            {
              key: 'super-admins',
              label: 'Super Admins',
              tone: 'warning',
              value: superAdminCount,
            },
            {
              key: 'active-users',
              label: 'Active',
              tone: 'success',
              value: activeCount,
            },
            {
              key: 'suspended-users',
              label: 'Suspended',
              tone: 'danger',
              value: suspendedCount,
            },
          ]}
        />

        {/* Single-row Toolbar */}
        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search user by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search platform users"
              />
              <Select
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                options={[
                  { value: 'all', label: 'All Customer Tenants' },
                  ...tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
                ]}
              />
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'active', label: 'Active Only' },
                  { value: 'suspended', label: 'Suspended Only' },
                ]}
              />
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {total || users.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Action Error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Stack gap="md">
            <Table compact hoverable>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>User</TableHeaderCell>
                  <TableHeaderCell>Account Type</TableHeaderCell>
                  <TableHeaderCell>Access / Memberships</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Last Sign-In</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                  <TableHeaderCell align="right">Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              {loading ? (
                <TableSkeleton rows={8} columns={7} label="Loading platform users..." />
              ) : users.length === 0 ? (
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={7}>
                      <EmptyState
                        title="No platform users found"
                        description="No user accounts match your search filters."
                      />
                    </TableCell>
                  </TableRow>
                </TableBody>
              ) : (
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <Stack gap="xs">
                          <strong>
                            {user.firstName} {user.lastName}
                          </strong>
                          <span className="bezent-caption">{user.email}</span>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        {user.isSuperAdmin ? (
                          <Badge variant="warning">SUPER ADMIN</Badge>
                        ) : (
                          <Badge variant="neutral">User</Badge>
                        )}
                      </TableCell>
                      <TableCell>{renderMemberships(user.memberships)}</TableCell>
                      <TableCell>
                        <Badge status={user.status}>{user.status.toUpperCase()}</Badge>
                      </TableCell>
                      <TableCell>
                        {user.lastLoginAt ? (
                          <span>
                            {new Date(user.lastLoginAt).toLocaleDateString(undefined, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        ) : (
                          <span className="bezent-caption">Never signed in</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {new Date(user.createdAt).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </TableCell>
                      <TableCell align="right">
                        {!user.isSuperAdmin && currentUserId !== user.id && (
                          <IconButton
                            label={user.status === 'active' ? 'Suspend' : 'Reactivate'}
                            onClick={() => handleToggleStatus(user)}
                          >
                            <BezentIcon
                              name={user.status === 'active' ? 'block' : 'checkCircle'}
                              size={16}
                              color="currentColor"
                            />
                          </IconButton>
                        )}
                        {currentUserId === user.id && (
                          <span className="bezent-caption">Current User</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              )}
            </Table>

            {!loading && total > 0 && (
              <span className="bezent-caption">
                Showing {users.length} of {total} platform users
              </span>
            )}
          </Stack>
        </Card>
      </Stack>
    </Page>
  );
}
