import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  Toolbar,
  SearchInput,
  Button,
  Badge,
  Avatar,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  EmptyState,
  LoadingState,
} from '../../../design-system/components';
import { useTenantAdmin } from '../context/TenantAdminContext';

export interface CompanyContextResolverProps {
  target: 'organization/structure' | 'organization/work-locations' | 'applications';
  title: string;
  subtitle: string;
}

function getCompanyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'CO';
}

/**
 * Resolves global sidebar navigation for company-scoped destinations
 * when a tenant has 0, 1, or N companies.
 */
export function CompanyContextResolver({ target, title, subtitle }: CompanyContextResolverProps) {
  const navigate = useNavigate();
  const { companies, selectedCompanyId, selectCompany, isLoading } = useTenantAdmin();
  const [search, setSearch] = useState<string>('');

  if (isLoading) {
    return (
      <Page>
        <LoadingState label="Resolving company workspace..." fill />
      </Page>
    );
  }

  if (companies.length === 0) {
    return (
      <Page>
        <PageHeader title={title} subtitle={subtitle} />
        <EmptyState
          title="No companies configured yet"
          description="Create your first company to configure organization structure, work locations, and company applications."
          primaryAction={{
            label: 'Create Company',
            onClick: () => navigate('/tenant-admin/tenant/companies/new'),
          }}
        />
      </Page>
    );
  }

  const resolvedCompany =
    companies.length === 1
      ? companies[0]
      : selectedCompanyId
        ? companies.find((c) => c.id === selectedCompanyId) || null
        : null;

  if (resolvedCompany) {
    return (
      <Navigate
        to={`/tenant-admin/tenant/companies/${encodeURIComponent(resolvedCompany.id)}/${target}`}
        replace
      />
    );
  }

  const query = search.trim().toLowerCase();
  const filteredCompanies = query
    ? companies.filter((c) => {
        const name = (c.displayName || c.name || '').toLowerCase();
        const code = (c.code || '').toLowerCase();
        return name.includes(query) || code.includes(query);
      })
    : companies;

  const actionLabel = target === 'applications' ? 'Configure Apps' : 'Open Workspace';

  const handleOpenCompany = (companyId: string) => {
    selectCompany(companyId);
    navigate(`/tenant-admin/tenant/companies/${encodeURIComponent(companyId)}/${target}`);
  };

  return (
    <Page>
      <PageHeader
        title={title}
        badge={
          <Badge variant="neutral" size="sm">
            {companies.length} Companies
          </Badge>
        }
        actions={
          <Button
            variant="secondary"
            size="md"
            onClick={() => navigate('/tenant-admin/tenant/companies')}
            type="button"
          >
            View All Companies
          </Button>
        }
      />

      <Stack gap="md">
        <Toolbar
          left={
            <SearchInput
              placeholder="Search companies by name or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              aria-label="Search companies"
            />
          }
          right={
            <span className="bezent-text-muted">
              Select a company to manage {title.toLowerCase()}
            </span>
          }
        />

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Company</TableHeaderCell>
                <TableHeaderCell>Code</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Enabled Applications</TableHeaderCell>
                <TableHeaderCell align="right">Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            {filteredCompanies.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState
                      title="No Matching Companies"
                      description="No companies match your search query."
                      primaryAction={{
                        label: 'Clear Search',
                        onClick: () => setSearch(''),
                      }}
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filteredCompanies.map((c) => {
                  const displayName = c.displayName || c.name;
                  const modules = c.enabledModules ?? [];
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Inline gap="sm" align="center">
                          <Avatar initials={getCompanyInitials(displayName)} size="sm" />
                          <Stack gap="none">
                            <strong>{displayName}</strong>
                            {c.legalName && c.legalName !== displayName && (
                              <span className="bezent-text-muted">{c.legalName}</span>
                            )}
                          </Stack>
                        </Inline>
                      </TableCell>
                      <TableCell>
                        <code>{c.code}</code>
                      </TableCell>
                      <TableCell>
                        <Badge variant={c.status === 'active' ? 'success' : 'neutral'} size="sm">
                          {c.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {modules.length > 0 ? (
                          <Inline gap="xs" wrap>
                            {modules.map((mod) => (
                              <Badge key={mod} variant="info" size="sm">
                                {mod.toUpperCase()}
                              </Badge>
                            ))}
                          </Inline>
                        ) : (
                          <span className="bezent-text-muted">Default</span>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenCompany(c.id)}
                          type="button"
                        >
                          {actionLabel}
                        </Button>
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
