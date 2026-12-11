import { useEffect, useState } from 'react';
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
  Alert,
  Button,
  StatStrip,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';

interface CanonicalRoleDefinition {
  code: string;
  name: string;
  scope: string;
  tone: 'info' | 'success' | 'neutral';
  description: string;
  capabilities: string[];
  boundary: string;
}

const CANONICAL_ROLES: CanonicalRoleDefinition[] = [
  {
    code: 'tenant_admin',
    name: 'Tenant Administrator',
    scope: 'Tenant-Wide',
    tone: 'info',
    description:
      'Top-level tenant governance across all companies, members, application entitlements, and audit logs.',
    capabilities: [
      'Create and manage companies within tenant capacity',
      'Promote or demote Tenant Admins and invite members',
      'Enable or disable entitled applications per company',
      'View tenant-wide audit logs and manage tenant branding',
    ],
    boundary: 'Scope: Entire tenant & all companies',
  },
  {
    code: 'company_admin',
    name: 'Company Administrator',
    scope: 'Company Scope',
    tone: 'success',
    description:
      'Delegated operational administrator for an assigned company entity, its org structure, and users.',
    capabilities: [
      'Manage company profile, settings, and branding',
      'Configure Business Units, Divisions, Departments & Locations',
      'Invite, assign, and update user roles in assigned company',
      'Manage company-level application configuration',
    ],
    boundary: 'Scope: Assigned company only (isolated from other companies)',
  },
  {
    code: 'user',
    name: 'Member',
    scope: 'Standard Access',
    tone: 'neutral',
    description:
      'Standard workspace identity whose functional permissions are governed inside each enabled application.',
    capabilities: [
      'Access assigned company workspace and enabled apps',
      'View public company directory and org structure',
      'Use self-service capabilities based on app-level roles',
    ],
    boundary: 'Scope: Assigned company & app-level permissions only',
  },
];

interface CapabilityMatrixRow {
  capability: string;
  tenantAdmin: { label: string; tone: 'info' | 'success' | 'neutral' };
  companyAdmin: { label: string; tone: 'info' | 'success' | 'neutral' };
  member: { label: string; tone: 'info' | 'success' | 'neutral' };
}

const CAPABILITY_MATRIX: CapabilityMatrixRow[] = [
  {
    capability: 'Create & Manage Companies',
    tenantAdmin: { label: 'Full', tone: 'info' },
    companyAdmin: { label: '—', tone: 'neutral' },
    member: { label: '—', tone: 'neutral' },
  },
  {
    capability: 'Manage Tenant Members & Admins',
    tenantAdmin: { label: 'Full', tone: 'info' },
    companyAdmin: { label: '—', tone: 'neutral' },
    member: { label: '—', tone: 'neutral' },
  },
  {
    capability: 'Enable / Disable Company Applications',
    tenantAdmin: { label: 'Full', tone: 'info' },
    companyAdmin: { label: '—', tone: 'neutral' },
    member: { label: '—', tone: 'neutral' },
  },
  {
    capability: 'Tenant Branding & Governance Audit Logs',
    tenantAdmin: { label: 'Full', tone: 'info' },
    companyAdmin: { label: '—', tone: 'neutral' },
    member: { label: '—', tone: 'neutral' },
  },
  {
    capability: 'Company Profile & Organization Structure',
    tenantAdmin: { label: 'Oversight', tone: 'info' },
    companyAdmin: { label: 'Full', tone: 'success' },
    member: { label: 'View Only', tone: 'neutral' },
  },
  {
    capability: 'Company Users & Invitations',
    tenantAdmin: { label: 'Oversight', tone: 'info' },
    companyAdmin: { label: 'Full', tone: 'success' },
    member: { label: '—', tone: 'neutral' },
  },
  {
    capability: 'Business App Roles (HRMS, CRM, PM)',
    tenantAdmin: { label: 'Per App', tone: 'neutral' },
    companyAdmin: { label: 'Per App', tone: 'neutral' },
    member: { label: 'Per App', tone: 'neutral' },
  },
];

export function TenantRolesPage() {
  const navigate = useNavigate();
  const { companies } = useTenantAdmin();
  const [counts, setCounts] = useState<{ total: number; admins: number } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      tenantAdminApi.listMembersPaged({ limit: 1 }),
      tenantAdminApi.listMembersPaged({ authority: 'tenant_admin', limit: 1 }),
    ])
      .then(([allRes, adminRes]) => {
        if (active) {
          setCounts({ total: allRes.total, admins: adminRes.total });
        }
      })
      .catch(() => {
        // Non-blocking: role definitions and capability matrix remain static and available
      });

    return () => {
      active = false;
    };
  }, []);

  const activeCompaniesCount = companies.filter((c) => c.status === 'active').length;
  const standardMembersCount = counts ? Math.max(0, counts.total - counts.admins) : null;

  return (
    <Page>
      <PageHeader
        title="Roles & Permissions"
        badge={
          <Badge variant="neutral" size="sm">
            3 System Roles
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => navigate('/tenant-admin/access/users/members')}
            type="button"
          >
            <Inline gap="xs" align="center">
              <BezentIcon name="employees" size={16} />
              <span>Manage Members</span>
            </Inline>
          </Button>
        }
      />

      <Stack gap="md">
        <StatStrip
          loading={false}
          aria-label="Roles and authority summary metrics"
          items={[
            {
              key: 'tenant-admins',
              label: 'Tenant Admins',
              tone: 'blue',
              value: counts ? counts.admins : '—',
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
              subtext: 'Isolated company scopes',
            },
            {
              key: 'governance-model',
              label: 'Governance Model',
              tone: 'teal',
              value: 'System-Locked',
              subtext: 'Platform security policy',
            },
          ]}
        />

        <Grid columns={3} gap="md">
          {CANONICAL_ROLES.map((role) => (
            <Card key={role.code}>
              <CardHeader>
                <Stack gap="xs">
                  <Inline justify="between" align="center">
                    <CardTitle>{role.name}</CardTitle>
                    <Badge variant={role.tone} size="sm">
                      {role.scope}
                    </Badge>
                  </Inline>
                  <CardDescription>{role.description}</CardDescription>
                </Stack>
              </CardHeader>
              <CardBody>
                <Stack gap="sm">
                  <Stack gap="xs">
                    {role.capabilities.map((cap) => (
                      <span key={cap} className="bezent-text-muted">
                        ✓ {cap}
                      </span>
                    ))}
                  </Stack>
                  <Badge variant="neutral" size="sm">
                    {role.boundary}
                  </Badge>
                </Stack>
              </CardBody>
            </Card>
          ))}
        </Grid>

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Capability</TableHeaderCell>
                <TableHeaderCell>Tenant Administrator</TableHeaderCell>
                <TableHeaderCell>Company Administrator</TableHeaderCell>
                <TableHeaderCell>Member</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {CAPABILITY_MATRIX.map((row) => (
                <TableRow key={row.capability}>
                  <TableCell>
                    <strong>{row.capability}</strong>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.tenantAdmin.tone} size="sm">
                      {row.tenantAdmin.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.companyAdmin.tone} size="sm">
                      {row.companyAdmin.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.member.tone} size="sm">
                      {row.member.label}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        <Alert variant="info">
          Platform and administrative roles are governed by BEZENT&apos;s security policy. Business
          application roles (e.g. HR Manager, Payroll Admin, Employee in HRMS, CRM, or Project
          Management) are configured separately inside each enabled application.
        </Alert>
      </Stack>
    </Page>
  );
}
