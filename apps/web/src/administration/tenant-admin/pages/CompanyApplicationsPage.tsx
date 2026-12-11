import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Page,
  Stack,
  Inline,
  Card,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Button,
  Alert,
  EmptyState,
  LoadingState,
} from '../../../design-system/components';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { useToast } from '../../../platform/toast';
import { tenantAdminApi } from '../api/tenantAdminApi';
import { CompanyWorkspaceHeader } from '../components/CompanyWorkspaceHeader';
import type { CompanyApplicationItem } from '../types/tenantAdmin.types';

/**
 * Company-scoped Applications Distribution Page.
 *
 * Allows Tenant Admins to inspect entitled applications for the tenant and
 * enable or disable them for this specific company.
 */
export function CompanyApplicationsPage() {
  const { companyId } = useParams<{ companyId: string }>();
  const navigate = useNavigate();
  const { companies, isLoading, refreshContext } = useTenantAdmin();
  const toast = useToast();

  const company = companies.find((c) => c.id === companyId) || null;

  const [applications, setApplications] = useState<CompanyApplicationItem[]>([]);
  const [loadingApps, setLoadingApps] = useState<boolean>(true);
  const [busyModule, setBusyModule] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    if (!companyId) return;
    setLoadingApps(true);
    setError(null);
    try {
      const items = await tenantAdminApi.getCompanyApplications(companyId);
      const normalized: CompanyApplicationItem[] = items.map((item) => {
        if (typeof item === 'string') {
          return {
            moduleCode: item,
            name: item.toUpperCase(),
            description: '',
            category: 'application',
            availability: 'available',
            tenantEntitled: true,
            companyStatus: 'enabled',
            canEnable: true,
          };
        }
        return item;
      });
      setApplications(normalized);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load company applications');
    } finally {
      setLoadingApps(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (company) {
      loadApplications();
    }
  }, [company, loadApplications]);

  const handleToggleApplication = async (app: CompanyApplicationItem) => {
    if (!companyId) return;
    const isEnabled = app.companyStatus === 'enabled';
    setBusyModule(app.moduleCode);
    setError(null);
    try {
      if (isEnabled) {
        await tenantAdminApi.disableCompanyApplication(companyId, app.moduleCode);
        toast.success(
          `${app.name} has been disabled for ${company?.displayName || company?.name}.`,
        );
      } else {
        await tenantAdminApi.enableCompanyApplication(companyId, app.moduleCode);
        toast.success(`${app.name} has been enabled for ${company?.displayName || company?.name}.`);
      }
      await loadApplications();
      await refreshContext();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to ${isEnabled ? 'disable' : 'enable'} ${app.name}`,
      );
    } finally {
      setBusyModule(null);
    }
  };

  if (!isLoading && !company) {
    return (
      <Page>
        <EmptyState
          title="Company Not Found or Access Denied"
          description={`Company '${companyId}' was not found or belongs to another tenant organization. Cross-tenant access is prohibited.`}
          primaryAction={{
            label: 'Back to Companies',
            onClick: () => navigate('/tenant-admin/tenant/companies'),
          }}
        />
      </Page>
    );
  }

  if (isLoading || !company) {
    return (
      <Page>
        <LoadingState label="Loading company workspace..." fill />
      </Page>
    );
  }

  return (
    <Page>
      <Stack gap="lg">
        <CompanyWorkspaceHeader
          company={company}
          activeSection="applications"
          onEditCompany={() =>
            navigate(
              `/tenant-admin/tenant/companies/${encodeURIComponent(company.id)}/overview?edit=true`,
            )
          }
        />

        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Tenant Entitlement</TableHeaderCell>
                <TableHeaderCell>Company Status</TableHeaderCell>
                <TableHeaderCell align="right">Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loadingApps ? (
              <TableSkeleton rows={4} columns={4} label="Loading company applications..." />
            ) : applications.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      title="No Applications Available"
                      description="No platform applications are currently configured for this tenant."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {applications.map((app) => {
                  const isEnabled = app.companyStatus === 'enabled';
                  const isBusy = busyModule === app.moduleCode;
                  return (
                    <TableRow key={app.moduleCode}>
                      <TableCell>
                        <Stack gap="xs">
                          <span>{app.name}</span>
                          {app.description && (
                            <span className="bezent-text-muted">{app.description}</span>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Badge variant={app.tenantEntitled ? 'info' : 'neutral'}>
                          {app.tenantEntitled ? 'Entitled' : 'Not Entitled'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={isEnabled ? 'success' : 'neutral'}>
                          {isEnabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                      </TableCell>
                      <TableCell align="right">
                        <Inline gap="xs" justify="end">
                          <Button
                            variant={isEnabled ? 'secondary' : 'primary'}
                            size="sm"
                            disabled={isBusy || (!isEnabled && !app.canEnable)}
                            onClick={() => handleToggleApplication(app)}
                            type="button"
                          >
                            {isBusy
                              ? isEnabled
                                ? 'Disabling...'
                                : 'Enabling...'
                              : isEnabled
                                ? 'Disable'
                                : 'Enable'}
                          </Button>
                        </Inline>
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
