import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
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
  Button,
  StatStrip,
  Alert,
  EmptyState,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import type { TenantApplicationSummary } from '../types/tenantAdmin.types';

export function TenantApplicationAccessPage() {
  const navigate = useNavigate();
  const { companies } = useTenantAdmin();
  const [applications, setApplications] = useState<TenantApplicationSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await tenantAdminApi.listApplications();
      setApplications(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tenant applications');
      setApplications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const entitledApps = applications.filter((a) => a.tenantEntitled ?? a.status === 'active');
  const activeCompaniesCount = companies.filter((c) => c.status === 'active').length;
  const totalDeployments = entitledApps.reduce((sum, a) => sum + (a.enabledCompaniesCount ?? 0), 0);

  return (
    <Page>
      <PageHeader
        title="Application Access"
        badge={
          <Badge variant="neutral" size="sm">
            {applications.length} Apps
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => navigate('/tenant-admin/applications/companies')}
            type="button"
          >
            <Inline gap="xs" align="center">
              <BezentIcon name="apps" size={16} />
              <span>Distribute to Companies</span>
            </Inline>
          </Button>
        }
      />

      <Stack gap="md">
        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={loadApplications} type="button">
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        <StatStrip
          loading={loading}
          aria-label="Application entitlement summary metrics"
          items={[
            {
              key: 'entitled-apps',
              label: 'Entitled Apps',
              tone: 'blue',
              value: `${entitledApps.length} / ${applications.length}`,
              subtext: 'Tenant entitlement ceiling',
            },
            {
              key: 'active-companies',
              label: 'Active Companies',
              tone: 'success',
              value: activeCompaniesCount,
              subtext: 'Eligible for app distribution',
            },
            {
              key: 'total-deployments',
              label: 'Active Deployments',
              tone: 'teal',
              value: totalDeployments,
              subtext: 'Enabled app-company pairs',
            },
            {
              key: 'governance',
              label: 'Ceiling Governance',
              tone: 'neutral',
              value: 'Platform-Managed',
              subtext: 'Upgrades via Super Admin',
            },
          ]}
        />

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Entitlement</TableHeaderCell>
                <TableHeaderCell>Company Distribution</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={3} columns={4} label="Loading tenant applications..." />
            ) : applications.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      title="No Applications Entitled"
                      description="No enterprise business applications are currently provisioned for this tenant."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {applications.map((app) => {
                  const isEntitled = Boolean(app.tenantEntitled ?? app.status === 'active');
                  return (
                    <TableRow key={app.id || app.code}>
                      <TableCell>
                        <Stack gap="none">
                          <strong>{app.name}</strong>
                          {app.description && (
                            <span className="bezent-text-muted">{app.description}</span>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Badge variant={isEntitled ? 'success' : 'neutral'} size="sm">
                          {isEntitled ? 'ENTITLED' : 'NOT ENTITLED'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span>
                          {app.enabledCompaniesCount} of {app.totalCompaniesCount} companies enabled
                        </span>
                      </TableCell>
                      <TableCell align="right">
                        {isEntitled ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/tenant-admin/applications/companies')}
                            type="button"
                          >
                            Manage Companies
                          </Button>
                        ) : (
                          <span className="bezent-text-muted">Platform locked</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            )}
          </Table>
        </Card>

        <Alert variant="info">
          Tenant-level application entitlements are governed by your platform subscription. For any
          entitled application, use <strong>Distribute to Companies</strong> to enable or disable it
          per company.
        </Alert>
      </Stack>
    </Page>
  );
}
