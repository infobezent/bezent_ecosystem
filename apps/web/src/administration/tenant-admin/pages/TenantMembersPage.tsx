import { useCallback, useEffect, useState } from 'react';
import {
  Page,
  PageHeader,
  Section,
  Card,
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
  Toolbar,
  Button,
  Input,
  SearchInput,
  Select,
  Modal,
  Alert,
  EmptyState,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import { tenantAdminApi, TenantAdminApiError } from '../api/tenantAdminApi';
import type { TenantAdminCompanySummary, TenantMemberSummary } from '../types/tenantAdmin.types';

type Authority = 'standard' | 'tenant_admin';
type RoleCode = 'user' | 'employee' | 'manager' | 'hr_manager' | 'company_admin';

const ROLE_CODE_OPTIONS: Array<{ value: RoleCode; label: string }> = [
  { value: 'user', label: 'Member' },
  { value: 'employee', label: 'Employee' },
  { value: 'manager', label: 'Manager' },
  { value: 'hr_manager', label: 'HR Manager' },
  { value: 'company_admin', label: 'Company Administrator' },
];

const EMPTY_INVITE_FORM = {
  email: '',
  firstName: '',
  lastName: '',
  phone: '',
  authority: 'standard' as Authority,
  companyId: '',
  roleCode: 'user' as RoleCode,
};

export function TenantMembersPage() {
  const toast = useToast();
  const [members, setMembers] = useState<TenantMemberSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [authorityFilter, setAuthorityFilter] = useState<'all' | Authority>('all');

  const [companies, setCompanies] = useState<TenantAdminCompanySummary[]>([]);
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_INVITE_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await tenantAdminApi.listMembers({
        search: debouncedSearch || undefined,
        authority: authorityFilter !== 'all' ? authorityFilter : undefined,
      });
      setMembers(data);
    } catch (err) {
      setError(err instanceof TenantAdminApiError ? err.message : 'Could not load tenant members');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, authorityFilter]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    tenantAdminApi
      .listCompanies()
      .then((res) => setCompanies(res.items))
      .catch(() => setCompanies([]));
  }, []);

  const activeFilterCount = (debouncedSearch ? 1 : 0) + (authorityFilter !== 'all' ? 1 : 0);

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setAuthorityFilter('all');
  };

  const handleOpenAddUser = () => {
    setForm({ ...EMPTY_INVITE_FORM, companyId: companies[0]?.id ?? '' });
    setFormErrors({});
    setSubmitError(null);
    setIsAddUserOpen(true);
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'A valid email address is required';
    }
    if (!form.firstName.trim()) errors.firstName = 'First name is required';
    if (!form.lastName.trim()) errors.lastName = 'Last name is required';
    if (form.authority === 'standard' && !form.companyId) {
      errors.companyId = 'Standard users require access to at least one company';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmitAddUser = async () => {
    if (!validateForm()) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await tenantAdminApi.inviteMember({
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim() || undefined,
        authority: form.authority,
        companyId: form.authority === 'standard' ? form.companyId : undefined,
        roleCodes: form.authority === 'standard' ? [form.roleCode] : undefined,
      });
      toast.success(result.message || `${form.firstName} ${form.lastName} added to the tenant`);
      setIsAddUserOpen(false);
      await loadMembers();
    } catch (err) {
      setSubmitError(
        err instanceof TenantAdminApiError ? err.message : 'Could not add this tenant member',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Tenant Members"
        subtitle="Tenant-wide user directory, administrative authorities, and company access."
        actions={
          <Button
            variant="primary"
            onClick={handleOpenAddUser}
            leftIcon={<BezentIcon name="plus" size={16} color="currentColor" />}
          >
            Add User
          </Button>
        }
      />

      <Stack gap="lg">
        <Section title={`Members (${members.length})`}>
          <Stack gap="md">
            <Toolbar
              left={
                <Inline gap="sm" align="center">
                  <SearchInput
                    placeholder="Search by name or email"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onClear={() => setSearchInput('')}
                  />
                  <Select
                    value={authorityFilter}
                    onChange={(e) => setAuthorityFilter(e.target.value as 'all' | Authority)}
                    options={[
                      { value: 'all', label: 'All Authorities' },
                      { value: 'standard', label: 'Standard' },
                      { value: 'tenant_admin', label: 'Tenant Admin' },
                    ]}
                  />
                  {activeFilterCount > 0 && (
                    <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                      Reset Filters ({activeFilterCount})
                    </Button>
                  )}
                </Inline>
              }
            />

            {loading ? (
              <Card padding="none">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>User</TableHeaderCell>
                      <TableHeaderCell>Email</TableHeaderCell>
                      <TableHeaderCell>Tenant Authority</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableSkeleton rows={6} columns={4} label="Loading tenant members…" />
                </Table>
              </Card>
            ) : error ? (
              <Alert variant="danger" title="Could not load tenant members">
                <span>{error}</span>
                <Inline gap="xs">
                  <Button variant="secondary" size="sm" onClick={loadMembers}>
                    Retry
                  </Button>
                </Inline>
              </Alert>
            ) : members.length === 0 ? (
              <EmptyState
                title={activeFilterCount > 0 ? 'No matching members' : 'No Members Found'}
                description={
                  activeFilterCount > 0
                    ? 'No tenant members match your current search or filter.'
                    : 'No tenant members found in the directory.'
                }
                primaryAction={
                  activeFilterCount > 0
                    ? { label: 'Reset Filters', onClick: handleResetFilters }
                    : { label: 'Add User', onClick: handleOpenAddUser }
                }
              />
            ) : (
              <Card padding="none">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>User</TableHeaderCell>
                      <TableHeaderCell>Email</TableHeaderCell>
                      <TableHeaderCell>Tenant Authority</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {members.map((member) => (
                      <TableRow key={member.id || member.userId}>
                        <TableCell>
                          <strong>
                            {member.firstName} {member.lastName}
                          </strong>
                        </TableCell>
                        <TableCell>{member.email}</TableCell>
                        <TableCell>
                          <Badge
                            variant={member.tenantAuthority === 'tenant_admin' ? 'info' : 'neutral'}
                            size="sm"
                          >
                            {member.tenantAuthority === 'tenant_admin'
                              ? 'TENANT ADMIN'
                              : 'STANDARD'}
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
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </Stack>
        </Section>
      </Stack>

      <Modal
        isOpen={isAddUserOpen}
        onClose={() => setIsAddUserOpen(false)}
        title="Add Tenant Member"
        description="Invite a new Tenant Administrator, or a standard user with access to a specific company."
        footer={
          <Inline gap="sm" justify="end">
            <Button variant="outline" onClick={() => setIsAddUserOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSubmitAddUser} disabled={isSubmitting}>
              {isSubmitting ? 'Adding...' : 'Add Member'}
            </Button>
          </Inline>
        }
      >
        <Stack gap="md">
          {submitError && (
            <Alert variant="danger" title="Could not add member">
              {submitError}
            </Alert>
          )}

          <Input
            label="Email *"
            type="email"
            placeholder="name@company.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            error={formErrors.email}
          />

          <Inline gap="sm">
            <Input
              label="First Name *"
              value={form.firstName}
              onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              error={formErrors.firstName}
            />
            <Input
              label="Last Name *"
              value={form.lastName}
              onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
              error={formErrors.lastName}
            />
          </Inline>

          <Input
            label="Phone"
            placeholder="Optional"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          />

          <Select
            label="Tenant Authority"
            value={form.authority}
            onChange={(e) => setForm((f) => ({ ...f, authority: e.target.value as Authority }))}
            options={[
              { value: 'standard', label: 'Standard User (company access)' },
              { value: 'tenant_admin', label: 'Tenant Administrator (full tenant oversight)' },
            ]}
          />

          {form.authority === 'standard' && (
            <>
              <Select
                label="Company *"
                value={form.companyId}
                onChange={(e) => setForm((f) => ({ ...f, companyId: e.target.value }))}
                error={formErrors.companyId}
                placeholder="Select a company"
                options={companies.map((c) => ({ value: c.id, label: c.name }))}
              />
              <Select
                label="Role in Company"
                value={form.roleCode}
                onChange={(e) => setForm((f) => ({ ...f, roleCode: e.target.value as RoleCode }))}
                options={ROLE_CODE_OPTIONS}
              />
            </>
          )}
        </Stack>
      </Modal>
    </Page>
  );
}
