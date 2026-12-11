import { useEffect, useState, useCallback, type FormEvent } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Toolbar,
  SearchInput,
  Select,
  Button,
  Modal,
  FormField,
  Input,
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
  Avatar,
  Alert,
  EmptyState,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import type { TenantMemberSummary } from '../types/tenantAdmin.types';

const PAGE_LIMIT = 20;

function getInitials(firstName?: string, lastName?: string, email?: string): string {
  const first = (firstName || '').trim();
  const last = (lastName || '').trim();
  if (first && last) return `${first[0]}${last[0]}`.toUpperCase();
  if (first) return first.slice(0, 2).toUpperCase();
  if (email) return email.slice(0, 2).toUpperCase();
  return 'U';
}

function formatJoinedDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function TenantMembersPage() {
  const { companies, user, refreshContext } = useTenantAdmin();
  const [members, setMembers] = useState<TenantMemberSummary[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [summaryCounts, setSummaryCounts] = useState<{ total: number; admins: number } | null>(
    null,
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [demoteTarget, setDemoteTarget] = useState<TenantMemberSummary | null>(null);

  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [authorityFilter, setAuthorityFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  // Invite Modal State
  const [isInviteOpen, setIsInviteOpen] = useState<boolean>(false);
  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteFirstName, setInviteFirstName] = useState<string>('');
  const [inviteLastName, setInviteLastName] = useState<string>('');
  const [inviteAuthority, setInviteAuthority] = useState<'standard' | 'tenant_admin'>('standard');
  const [inviteCompanyId, setInviteCompanyId] = useState<string>('');
  const [inviteRoleCode, setInviteRoleCode] = useState<'user' | 'company_admin'>('user');
  const [inviteSubmitting, setInviteSubmitting] = useState<boolean>(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const [allRes, adminRes] = await Promise.all([
        tenantAdminApi.listMembersPaged({ limit: 1 }),
        tenantAdminApi.listMembersPaged({ authority: 'tenant_admin', limit: 1 }),
      ]);
      setSummaryCounts({ total: allRes.total, admins: adminRes.total });
    } catch {
      // Non-blocking: table error alert handles main load failures
    }
  }, []);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tenantAdminApi.listMembersPaged({
        search: debouncedSearch.trim() || undefined,
        authority:
          authorityFilter === 'tenant_admin' || authorityFilter === 'standard'
            ? authorityFilter
            : undefined,
        page,
        limit: PAGE_LIMIT,
      });
      setMembers(res.items);
      setTotal(res.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tenant members');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, authorityFilter, page]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const activeTenantAdminCount =
    summaryCounts?.admins ?? members.filter((m) => m.tenantAuthority === 'tenant_admin').length;
  const activeCompaniesCount = companies.filter((c) => c.status === 'active').length;
  const standardMembersCount =
    summaryCounts !== null ? Math.max(0, summaryCounts.total - summaryCounts.admins) : null;
  const hasActiveFilters = Boolean(search.trim()) || authorityFilter !== 'all';

  const handleToggleAuthority = async (member: TenantMemberSummary) => {
    const userId = member.userId || member.id;
    const isAdmin = member.tenantAuthority === 'tenant_admin';
    setBusyUserId(userId);
    setError(null);
    setActionMessage(null);
    try {
      if (isAdmin) {
        await tenantAdminApi.demoteMemberFromAdmin(userId);
        setActionMessage(`${member.firstName} ${member.lastName} demoted to standard member.`);
      } else {
        await tenantAdminApi.promoteMemberToAdmin(userId);
        setActionMessage(`${member.firstName} ${member.lastName} promoted to Tenant Admin.`);
      }
      await Promise.all([loadMembers(), loadSummary(), refreshContext()]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to ${isAdmin ? 'demote' : 'promote'} member`,
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const resetInviteForm = () => {
    setInviteEmail('');
    setInviteFirstName('');
    setInviteLastName('');
    setInviteAuthority('standard');
    setInviteCompanyId('');
    setInviteRoleCode('user');
    setInviteError(null);
  };

  const handleInviteSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setInviteError('Please enter a valid email address.');
      return;
    }
    if (!inviteFirstName.trim() || !inviteLastName.trim()) {
      setInviteError('First name and last name are required.');
      return;
    }

    setInviteSubmitting(true);
    setInviteError(null);
    try {
      await tenantAdminApi.inviteMember({
        email: cleanEmail,
        firstName: inviteFirstName.trim(),
        lastName: inviteLastName.trim(),
        authority: inviteAuthority,
        companyAccess: inviteCompanyId
          ? [{ companyId: inviteCompanyId, roleCodes: [inviteRoleCode] }]
          : undefined,
      });
      setIsInviteOpen(false);
      resetInviteForm();
      setActionMessage(`Member '${cleanEmail}' invited successfully.`);
      await Promise.all([loadMembers(), loadSummary(), refreshContext()]);
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'Failed to invite member');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <Page>
      <PageHeader
        title="Tenant Members"
        badge={
          <Badge variant="neutral" size="sm">
            {summaryCounts ? summaryCounts.total : total}
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              resetInviteForm();
              setIsInviteOpen(true);
            }}
            type="button"
          >
            <Inline gap="xs" align="center">
              <BezentIcon name="plusSign" size={16} />
              <span>Invite Member</span>
            </Inline>
          </Button>
        }
      />

      <Stack gap="md">
        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={loadMembers} type="button">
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
          aria-label="Tenant members summary metrics"
          items={[
            {
              key: 'total-members',
              label: 'Total Members',
              tone: 'blue',
              value: summaryCounts ? summaryCounts.total : '—',
              subtext: 'Tenant-wide identities',
            },
            {
              key: 'tenant-admins',
              label: 'Tenant Admins',
              tone: 'teal',
              value: summaryCounts ? summaryCounts.admins : '—',
              subtext: 'Full tenant governance',
            },
            {
              key: 'standard-members',
              label: 'Standard Members',
              tone: 'neutral',
              value: standardMembersCount !== null ? standardMembersCount : '—',
              subtext: 'Company-scoped access',
            },
            {
              key: 'active-companies',
              label: 'Active Companies',
              tone: 'success',
              value: activeCompaniesCount,
              subtext: `${companies.length} total in tenant`,
            },
          ]}
        />

        <Toolbar
          left={
            <SearchInput
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearch('');
                setPage(1);
              }}
              aria-label="Search tenant members"
            />
          }
          right={
            <Inline gap="sm" align="center">
              <Select
                aria-label="Filter by tenant authority"
                value={authorityFilter}
                onChange={(e) => {
                  setAuthorityFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'All Authorities' },
                  { value: 'tenant_admin', label: 'Tenant Admins' },
                  { value: 'standard', label: 'Standard Members' },
                ]}
              />
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setAuthorityFilter('all');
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
                <TableHeaderCell>Member</TableHeaderCell>
                <TableHeaderCell>Company Access</TableHeaderCell>
                <TableHeaderCell>Authority</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Joined</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={8} columns={6} label="Loading tenant members..." />
            ) : members.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No Members Found"
                      description={
                        hasActiveFilters
                          ? 'No tenant members match your current search or filter criteria.'
                          : 'Invite your first member to start managing access across companies.'
                      }
                      primaryAction={
                        hasActiveFilters
                          ? {
                              label: 'Clear Filters',
                              onClick: () => {
                                setSearch('');
                                setAuthorityFilter('all');
                                setPage(1);
                              },
                            }
                          : {
                              label: 'Invite Member',
                              onClick: () => {
                                resetInviteForm();
                                setIsInviteOpen(true);
                              },
                            }
                      }
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {members.map((member) => {
                  const userId = member.userId || member.id;
                  const isAdmin = member.tenantAuthority === 'tenant_admin';
                  const fullName =
                    `${member.firstName || ''} ${member.lastName || ''}`.trim() || member.email;
                  const memberCompanies = member.companiesAccess || member.companies || [];
                  const visibleCompanies = memberCompanies.slice(0, 2);
                  const remainingCompanies = memberCompanies.length - visibleCompanies.length;

                  return (
                    <TableRow key={userId}>
                      <TableCell>
                        <Inline gap="sm" align="center">
                          <Avatar
                            initials={getInitials(member.firstName, member.lastName, member.email)}
                            size="sm"
                          />
                          <Stack gap="none">
                            <strong>{fullName}</strong>
                            <span className="bezent-text-muted">{member.email}</span>
                          </Stack>
                        </Inline>
                      </TableCell>
                      <TableCell>
                        {memberCompanies.length > 0 ? (
                          <Inline gap="xs" wrap>
                            {visibleCompanies.map((c) => (
                              <Badge key={c.companyId} variant="neutral" size="sm">
                                {c.companyName || c.companyCode || c.companyId}
                              </Badge>
                            ))}
                            {remainingCompanies > 0 && (
                              <Badge variant="info" size="sm">
                                +{remainingCompanies} more
                              </Badge>
                            )}
                          </Inline>
                        ) : (
                          <span className="bezent-text-muted">
                            {isAdmin ? 'All tenant companies' : 'No company access'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={isAdmin ? 'info' : 'neutral'} size="sm">
                          {isAdmin ? 'TENANT ADMIN' : 'STANDARD'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={member.status === 'active' ? 'success' : 'neutral'}
                          size="sm"
                        >
                          {member.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatJoinedDate(member.createdAt)}</TableCell>
                      <TableCell align="right">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={
                            busyUserId === userId ||
                            (isAdmin && (user?.id === userId || activeTenantAdminCount <= 1))
                          }
                          title={
                            isAdmin && user?.id === userId
                              ? 'You cannot demote your own Tenant Admin authority'
                              : isAdmin && activeTenantAdminCount <= 1
                                ? 'At least one active Tenant Admin is required'
                                : undefined
                          }
                          onClick={() => {
                            if (isAdmin) {
                              setDemoteTarget(member);
                            } else {
                              handleToggleAuthority(member);
                            }
                          }}
                          type="button"
                        >
                          {busyUserId === userId
                            ? 'Updating...'
                            : isAdmin
                              ? 'Demote Admin'
                              : 'Promote to Admin'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      <Modal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        title="Invite Tenant Member"
        footer={
          <Inline gap="sm" justify="end">
            <Button
              variant="secondary"
              onClick={() => setIsInviteOpen(false)}
              disabled={inviteSubmitting}
              type="button"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              form="invite-member-form"
              disabled={inviteSubmitting}
              type="submit"
            >
              {inviteSubmitting ? 'Inviting...' : 'Send Invitation'}
            </Button>
          </Inline>
        }
      >
        <form id="invite-member-form" onSubmit={handleInviteSubmit}>
          <Stack gap="md">
            {inviteError && <Alert variant="danger">{inviteError}</Alert>}
            <FormField label="Email Address" required>
              <Input
                type="email"
                placeholder="name@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
              />
            </FormField>
            <Inline gap="sm">
              <FormField label="First Name" required>
                <Input
                  placeholder="First name"
                  value={inviteFirstName}
                  onChange={(e) => setInviteFirstName(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Last Name" required>
                <Input
                  placeholder="Last name"
                  value={inviteLastName}
                  onChange={(e) => setInviteLastName(e.target.value)}
                  required
                />
              </FormField>
            </Inline>
            <FormField label="Tenant Authority">
              <Select
                value={inviteAuthority}
                onChange={(e) => setInviteAuthority(e.target.value as 'standard' | 'tenant_admin')}
                options={[
                  { value: 'standard', label: 'Standard Member' },
                  { value: 'tenant_admin', label: 'Tenant Administrator' },
                ]}
              />
            </FormField>
            {companies.length > 0 && (
              <Inline gap="sm">
                <FormField label="Initial Company Access (Optional)">
                  <Select
                    value={inviteCompanyId}
                    onChange={(e) => setInviteCompanyId(e.target.value)}
                    options={[
                      { value: '', label: 'None (Tenant-level only)' },
                      ...companies.map((c) => ({
                        value: c.id,
                        label: c.displayName || c.name,
                      })),
                    ]}
                  />
                </FormField>
                {inviteCompanyId && (
                  <FormField label="Company Role">
                    <Select
                      value={inviteRoleCode}
                      onChange={(e) =>
                        setInviteRoleCode(e.target.value as 'user' | 'company_admin')
                      }
                      options={[
                        { value: 'user', label: 'Member' },
                        { value: 'company_admin', label: 'Company Admin' },
                      ]}
                    />
                  </FormField>
                )}
              </Inline>
            )}
          </Stack>
        </form>
      </Modal>

      {demoteTarget && (
        <Modal
          isOpen={Boolean(demoteTarget)}
          onClose={() => setDemoteTarget(null)}
          title="Demote Tenant Administrator"
          description={`Remove Tenant Admin authority from ${demoteTarget.firstName} ${demoteTarget.lastName} (${demoteTarget.email})?`}
          size="sm"
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setDemoteTarget(null)} type="button">
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const target = demoteTarget;
                  setDemoteTarget(null);
                  await handleToggleAuthority(target);
                }}
                type="button"
              >
                Demote Admin
              </Button>
            </Inline>
          }
        >
          <Alert variant="warning">
            This user will lose tenant-wide administrative authority across companies. Their
            individual company memberships remain intact.
          </Alert>
        </Modal>
      )}
    </Page>
  );
}
