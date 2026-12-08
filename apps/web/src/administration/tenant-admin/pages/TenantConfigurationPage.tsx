import { useNavigate } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Grid,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardBody,
  Stack,
  Inline,
  Badge,
  Button,
  LoadingState,
} from '../../../design-system/components';
import { useTenantAdmin } from '../context/TenantAdminContext';

export function TenantConfigurationPage() {
  const navigate = useNavigate();
  const { tenant, capacity, entitlements, isLoading } = useTenantAdmin();

  if (isLoading && !tenant) {
    return (
      <Page>
        <LoadingState label="Loading tenant configuration..." fill />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="Tenant Configuration"
        subtitle="Platform-governed tenant parameters, company capacity, and application setup shortcuts."
      />

      <Grid columns={2} gap="lg">
        <Card>
          <CardHeader>
            <CardTitle>Platform Entitlements & Capacity</CardTitle>
            <CardDescription>
              Provisioned at the platform level for {tenant?.name || 'your tenant'}.
            </CardDescription>
          </CardHeader>
          <CardBody>
            <Stack gap="md">
              <Inline justify="between" align="center">
                <span>Tenant Code</span>
                <code>{tenant?.code || '—'}</code>
              </Inline>
              <Inline justify="between" align="center">
                <span>Company Capacity</span>
                <Badge variant="info">
                  {capacity?.used ?? 0} / {capacity?.max ?? 0} companies
                </Badge>
              </Inline>
              <Inline justify="between" align="center">
                <span>Entitled Applications</span>
                <Inline gap="xs">
                  {entitlements.length > 0 ? (
                    entitlements.map((code) => (
                      <Badge key={code} variant="success" size="sm">
                        {code.toUpperCase()}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="neutral" size="sm">
                      None
                    </Badge>
                  )}
                </Inline>
              </Inline>
            </Stack>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Administration Shortcuts</CardTitle>
            <CardDescription>
              Jump to branding, company application distribution, or tenant profile details.
            </CardDescription>
          </CardHeader>
          <CardBody>
            <Stack gap="sm">
              <Button
                variant="secondary"
                onClick={() => navigate('/tenant-admin/settings/branding')}
                type="button"
              >
                Manage Tenant Branding
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigate('/tenant-admin/applications/access')}
                type="button"
              >
                Review Application Access Ceiling
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigate('/tenant-admin/applications/companies')}
                type="button"
              >
                Configure Company Applications
              </Button>
            </Stack>
          </CardBody>
        </Card>
      </Grid>
    </Page>
  );
}
