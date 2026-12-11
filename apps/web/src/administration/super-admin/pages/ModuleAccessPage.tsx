import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  StatStrip,
  Badge,
  Button,
  Select,
  Switch,
  Alert,
  Toolbar,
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
import { useToast } from '../../../platform/toast';
import {
  superAdminApi,
  type ModuleCatalogItem,
  type TenantModuleStatus,
  type TenantRecord,
} from '../api/superAdminApi';

export function ModuleAccessPage() {
  const toast = useToast();
  const [catalog, setCatalog] = useState<ModuleCatalogItem[]>([]);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>('');
  const [moduleStatuses, setModuleStatuses] = useState<TenantModuleStatus[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalogRes, tenantsRes] = await Promise.all([
        superAdminApi.getModuleCatalog(),
        superAdminApi.listTenants({ limit: 100 }),
      ]);
      setCatalog(catalogRes);
      setTenants(tenantsRes.items);
      if (tenantsRes.items.length > 0 && !selectedTenantId) {
        setSelectedTenantId(tenantsRes.items[0]!.id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load application catalog');
    } finally {
      setLoading(false);
    }
  }, [selectedTenantId]);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

  const fetchTenantModules = useCallback(async (tenantId: string) => {
    if (!tenantId) return;
    try {
      const statuses = await superAdminApi.getTenantModules(tenantId);
      setModuleStatuses(statuses);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load application statuses');
    }
  }, []);

  useEffect(() => {
    if (selectedTenantId) {
      fetchTenantModules(selectedTenantId);
    }
  }, [selectedTenantId, fetchTenantModules]);

  const handleToggleModule = async (item: ModuleCatalogItem, isEnabled: boolean) => {
    if (!selectedTenantId) return;

    if (!isEnabled && item.availability === 'Planned') {
      setError('This application is planned and is not yet available for customer entitlement.');
      return;
    }

    if (isEnabled) {
      const confirmDisable = confirm(
        `Disabling this application for the customer will immediately restrict access for all companies under this customer.\n\nExisting company configuration will be preserved if the application is enabled again.\n\nDo you want to proceed?`,
      );
      if (!confirmDisable) {
        return;
      }
    }

    setUpdatingCode(item.code);
    setError(null);
    try {
      if (isEnabled) {
        await superAdminApi.disableModule(selectedTenantId, item.code);
        toast.success(`Application '${item.name}' has been disabled for this customer.`);
      } else {
        await superAdminApi.enableModule(selectedTenantId, item.code);
        toast.success(`Application '${item.name}' has been enabled for this customer.`);
      }
      await fetchTenantModules(selectedTenantId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to toggle application entitlement');
    } finally {
      setUpdatingCode(null);
    }
  };

  const getStatusForModule = useCallback(
    (code: string): 'enabled' | 'disabled' => {
      const found = moduleStatuses.find((m) => m.moduleCode === code && m.companyId === null);
      if (found) return found.status;
      return code === 'hrms' ? 'enabled' : 'disabled';
    },
    [moduleStatuses],
  );

  const enabledCount = useMemo(
    () => catalog.filter((item) => getStatusForModule(item.code) === 'enabled').length,
    [catalog, getStatusForModule],
  );
  const availableCount = useMemo(
    () => catalog.filter((item) => item.availability !== 'Planned').length,
    [catalog],
  );

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Application Access Management"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => selectedTenantId && fetchTenantModules(selectedTenantId)}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Entitlements summary"
          items={[
            {
              key: 'catalog-apps',
              label: 'Catalog Applications',
              tone: 'neutral',
              value: catalog.length,
            },
            {
              key: 'available-apps',
              label: 'Generally Available',
              tone: 'blue',
              value: availableCount,
            },
            {
              key: 'enabled-apps',
              label: 'Enabled for Customer',
              tone: 'success',
              value: enabledCount,
            },
            {
              key: 'customers',
              label: 'Customers Loaded',
              tone: 'teal',
              value: tenants.length,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <Select
                label="Select Customer"
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                options={tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` }))}
              />
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {catalog.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Action Error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Availability</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell align="right">Access</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={5} columns={5} label="Loading application catalog..." />
            ) : catalog.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState
                      title="No applications in catalog"
                      description="Platform applications will appear here once registered."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {catalog.map((item) => {
                  const status = getStatusForModule(item.code);
                  const isEnabled = status === 'enabled';
                  const isUpdating = updatingCode === item.code;
                  const isPlanned = item.availability === 'Planned';
                  const switchDisabled =
                    isUpdating || !selectedTenantId || (isPlanned && !isEnabled);

                  return (
                    <TableRow key={item.code}>
                      <TableCell>
                        <Stack gap="none">
                          <Inline gap="xs" align="center">
                            <strong>{item.name}</strong>
                            <code>{item.code}</code>
                          </Inline>
                          <span className="bezent-caption">{item.description}</span>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Badge variant="info" size="sm">
                          {item.category}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {isPlanned ? (
                          isEnabled ? (
                            <Badge variant="warning" size="sm">
                              Legacy Enabled
                            </Badge>
                          ) : (
                            <Badge variant="neutral" size="sm">
                              Coming Soon
                            </Badge>
                          )
                        ) : (
                          <Badge variant="success" size="sm">
                            Generally Available
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={isEnabled ? 'success' : 'neutral'} size="sm" showDot>
                          {status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell align="right">
                        <Inline gap="sm" align="center" justify="end">
                          <Switch
                            checked={isEnabled}
                            disabled={switchDisabled}
                            onChange={() => handleToggleModule(item, isEnabled)}
                          />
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
