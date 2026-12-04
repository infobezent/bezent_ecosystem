import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Button,
  Modal,
  EmptyState,
  Alert,
} from '../../../design-system/components';
import { tenantAdminApi, TenantAdminApiError } from '../api/tenantAdminApi';
import type { TenantRoleSummary, TenantRolePermissionSummary } from '../types/tenantAdmin.types';

const MODULE_LABELS: Record<string, string> = {
  hrms: 'HRMS',
  crm: 'CRM',
  project_management: 'Project Management',
};

function moduleLabel(moduleCode: string | null): string {
  if (!moduleCode) return 'Company Administration';
  return MODULE_LABELS[moduleCode] ?? moduleCode;
}

function groupPermissions(
  permissions: TenantRolePermissionSummary[],
): Array<{ groupLabel: string; items: TenantRolePermissionSummary[] }> {
  const byGroup = new Map<string, TenantRolePermissionSummary[]>();
  for (const permission of permissions) {
    const items = byGroup.get(permission.groupLabel) ?? [];
    items.push(permission);
    byGroup.set(permission.groupLabel, items);
  }
  return Array.from(byGroup.entries()).map(([groupLabel, items]) => ({ groupLabel, items }));
}

export function TenantRolesPage() {
  const [roles, setRoles] = useState<TenantRoleSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<TenantRoleSummary | null>(null);

  const permissionGroups = useMemo(
    () => (selectedRole ? groupPermissions(selectedRole.permissions) : []),
    [selectedRole],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await tenantAdminApi.listTenantRoles();
      setRoles(data);
    } catch (err) {
      setError(err instanceof TenantAdminApiError ? err.message : 'Could not load roles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const customRoleCount = roles.filter((role) => !role.isSystem).length;

  return (
    <Page>
      <PageHeader
        title="Roles & Permissions"
        subtitle="Tenant administrative roles and granular company authorization permissions."
      />

      <Stack gap="lg">
        <Section
          title={`Role Catalog (${roles.length})`}
          subtitle={`${customRoleCount} custom role${customRoleCount === 1 ? '' : 's'} across companies in this tenant, plus every system role template.`}
        >
          {loading ? (
            <Card padding="none">
              <Table compact hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Company</TableHeaderCell>
                    <TableHeaderCell>Application</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Active Assignments</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableSkeleton
                  rows={6}
                  columns={7}
                  hasAvatarFirstCol={false}
                  label="Loading roles…"
                />
              </Table>
            </Card>
          ) : error ? (
            <Alert variant="danger" title="Could not load roles">
              <span>{error}</span>
              <Inline gap="xs">
                <Button variant="secondary" size="sm" onClick={loadData}>
                  Retry
                </Button>
              </Inline>
            </Alert>
          ) : roles.length === 0 ? (
            <EmptyState
              title="No Roles Found"
              description="No roles have been defined for companies in this tenant yet."
            />
          ) : (
            <Card padding="none">
              <Table compact hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Company</TableHeaderCell>
                    <TableHeaderCell>Application</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Active Assignments</TableHeaderCell>
                    <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {roles.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell>
                        <div className="bezent-table-meta-group">
                          <span className="bezent-table-meta-title">{role.name}</span>
                          {role.description && (
                            <span className="bezent-table-meta-subtitle">{role.description}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{role.companyName}</TableCell>
                      <TableCell>{moduleLabel(role.moduleCode)}</TableCell>
                      <TableCell>
                        <Badge variant={role.isSystem ? 'info' : 'neutral'} size="sm">
                          {role.isSystem ? 'SYSTEM' : 'CUSTOM'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={role.status === 'active' ? 'success' : 'neutral'} size="sm">
                          {role.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>{role.activeAssignmentCount}</TableCell>
                      <TableCell className="bezent-table-col--actions">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedRole(role)}>
                          View Permissions
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </Section>
      </Stack>

      <Modal
        isOpen={!!selectedRole}
        onClose={() => setSelectedRole(null)}
        title={selectedRole ? `Permissions — ${selectedRole.name}` : 'Permissions'}
        description={selectedRole?.description ?? undefined}
        size="md"
      >
        {selectedRole && permissionGroups.length === 0 ? (
          <EmptyState
            title="No Permissions Assigned"
            description="This role does not grant any permissions yet."
          />
        ) : (
          <Stack gap="md">
            {permissionGroups.map((group) => (
              <div key={group.groupLabel}>
                <h4 className="bezent-table-meta-title">{group.groupLabel}</h4>
                <Stack gap="xs">
                  {group.items.map((permission) => (
                    <div key={permission.id} className="bezent-table-meta-group">
                      <span className="bezent-table-meta-title">{permission.label}</span>
                      <span className="bezent-table-meta-subtitle">{permission.description}</span>
                    </div>
                  ))}
                </Stack>
              </div>
            ))}
          </Stack>
        )}
      </Modal>
    </Page>
  );
}
