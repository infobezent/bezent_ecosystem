import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Page,
  Stack,
  Inline,
  Button,
  Tabs,
  Card,
  Toolbar,
  SearchInput,
  Select,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Badge,
  Alert,
  EmptyState,
  LoadingState,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useTenantAdmin } from '../context/TenantAdminContext';
import { tenantAdminApi } from '../api/tenantAdminApi';
import { CompanyWorkspaceHeader } from '../components/CompanyWorkspaceHeader';
import { AddUnitModal } from '../components/AddUnitModal';
import { EditUnitModal } from '../components/EditUnitModal';
import type {
  TenantAdminCompanySummary,
  OrganizationHierarchy,
  DepartmentRecord,
  EligibleHead,
  BusinessUnitRecord,
  DivisionRecord,
} from '../types/tenantAdmin.types';

export function CompanyDepartmentsPage() {
  const { companyId } = useParams<{ companyId: string }>();
  const navigate = useNavigate();
  const { companies, isLoading: isContextLoading, selectCompany } = useTenantAdmin();

  const companyFromContext = useMemo(
    () => companies.find((c) => c.id === companyId) || null,
    [companies, companyId],
  );

  const [companyDetail, setCompanyDetail] = useState<TenantAdminCompanySummary | null>(null);
  const [hierarchy, setHierarchy] = useState<OrganizationHierarchy | null>(null);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [eligibleHeads, setEligibleHeads] = useState<EligibleHead[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [accessDenied, setAccessDenied] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [editingDepartment, setEditingDepartment] = useState<DepartmentRecord | null>(null);

  const effectiveCompany = companyDetail || companyFromContext;

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setIsLoadingData(true);
    setError(null);
    setAccessDenied(false);
    setCompanyDetail(null);
    setHierarchy(null);
    setDepartments([]);
    setEligibleHeads([]);
    selectCompany(companyId);

    try {
      const [profileRes, hierarchyRes, departmentsRes, headsRes] = await Promise.all([
        tenantAdminApi.getCompanyProfile(companyId),
        tenantAdminApi.getCompanyOrgHierarchy(companyId),
        tenantAdminApi.getCompanyDepartments(companyId),
        tenantAdminApi.getCompanyEligibleHeads(companyId).catch(() => [] as EligibleHead[]),
      ]);
      setCompanyDetail(profileRes);
      setHierarchy(hierarchyRes);
      setDepartments(departmentsRes);
      setEligibleHeads(headsRes);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 403 || status === 404) {
        setAccessDenied(true);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load company departments');
      }
    } finally {
      setIsLoadingData(false);
    }
  }, [companyId, selectCompany]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const allBusinessUnits: BusinessUnitRecord[] = useMemo(
    () => hierarchy?.businessUnits || [],
    [hierarchy],
  );

  const allDivisions: DivisionRecord[] = useMemo(
    () => allBusinessUnits.flatMap((bu) => bu.divisions || []),
    [allBusinessUnits],
  );

  const divisionMap = useMemo(() => {
    const map = new Map<string, DivisionRecord>();
    allDivisions.forEach((d) => map.set(d.id, d));
    return map;
  }, [allDivisions]);

  const filteredDepartments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return departments.filter((dept) => {
      if (statusFilter !== 'all' && dept.status !== statusFilter) return false;
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        (dept.code && dept.code.toLowerCase().includes(q)) ||
        (dept.headEmployeeName && dept.headEmployeeName.toLowerCase().includes(q))
      );
    });
  }, [departments, searchQuery, statusFilter]);

  const isForeignCompany = !isContextLoading && companies.length > 0 && !companyFromContext;
  if (
    accessDenied ||
    isForeignCompany ||
    (!isContextLoading && !isLoadingData && !effectiveCompany)
  ) {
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

  if (isContextLoading || (!effectiveCompany && isLoadingData)) {
    return (
      <Page>
        <LoadingState label="Loading organization workspace..." fill />
      </Page>
    );
  }

  if (!effectiveCompany) return null;

  return (
    <Page>
      <Stack gap="lg">
        <CompanyWorkspaceHeader company={effectiveCompany} activeSection="organization" />

        <Tabs
          activeId="departments"
          onChange={(id) => {
            const base = `/tenant-admin/tenant/companies/${encodeURIComponent(effectiveCompany.id)}/organization`;
            if (id === 'structure') navigate(`${base}/structure`);
            if (id === 'locations') navigate(`${base}/work-locations`);
          }}
          items={[
            { id: 'structure', label: 'Structure' },
            { id: 'departments', label: 'Departments' },
            { id: 'locations', label: 'Work Locations' },
          ]}
        />

        {error && (
          <Alert variant="danger" onDismiss={() => setError(null)}>
            <Inline gap="sm" align="center" justify="between">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={loadData} type="button">
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        <Toolbar
          left={
            <Inline gap="sm" align="center" wrap>
              <SearchInput
                placeholder="Search departments by name, code, or head..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Select
                aria-label="Filter departments by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
              />
            </Inline>
          }
          right={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<BezentIcon name="add" />}
              onClick={() => setIsAddModalOpen(true)}
              disabled={allDivisions.length === 0}
              type="button"
            >
              Add Department
            </Button>
          }
        />

        {allDivisions.length === 0 && !isLoadingData && (
          <Alert variant="info">
            Create at least one Business Unit and Division in{' '}
            <strong>Organization → Structure</strong> before adding departments.
          </Alert>
        )}

        <Card>
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Code</TableHeaderCell>
                <TableHeaderCell>Division</TableHeaderCell>
                <TableHeaderCell>Department Head</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {isLoadingData ? (
              <TableSkeleton rows={6} columns={6} label="Loading departments..." />
            ) : departments.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No departments yet"
                      description={`Create departments under ${effectiveCompany.displayName || effectiveCompany.name}'s divisions to organize teams.`}
                      primaryAction={
                        allDivisions.length > 0
                          ? {
                              label: 'Add Department',
                              onClick: () => setIsAddModalOpen(true),
                            }
                          : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : filteredDepartments.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No matching departments"
                      description="No departments match your current search or status filter."
                      primaryAction={{
                        label: 'Clear Filters',
                        onClick: () => {
                          setSearchQuery('');
                          setStatusFilter('all');
                        },
                      }}
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filteredDepartments.map((dept) => {
                  const div = dept.divisionId ? divisionMap.get(dept.divisionId) : undefined;
                  return (
                    <TableRow key={dept.id}>
                      <TableCell>
                        <Stack gap="xs">
                          <span>{dept.name}</span>
                          {dept.description && (
                            <span className="bezent-text-muted">{dept.description}</span>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>{dept.code || '—'}</TableCell>
                      <TableCell>{div?.name || '—'}</TableCell>
                      <TableCell>{dept.headEmployeeName || 'Unassigned'}</TableCell>
                      <TableCell>
                        <Badge variant={dept.status === 'active' ? 'success' : 'neutral'}>
                          {dept.status === 'active' ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingDepartment(dept)}
                          type="button"
                        >
                          Edit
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

      <AddUnitModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        company={effectiveCompany}
        businessUnits={allBusinessUnits}
        divisions={allDivisions}
        eligibleHeads={eligibleHeads}
        initialUnitType="department"
        onSuccess={() => {
          setIsAddModalOpen(false);
          loadData();
        }}
      />

      {editingDepartment && (
        <EditUnitModal
          isOpen={!!editingDepartment}
          onClose={() => setEditingDepartment(null)}
          company={effectiveCompany}
          selectedUnit={{ type: 'department', data: editingDepartment }}
          businessUnits={allBusinessUnits}
          divisions={allDivisions}
          eligibleHeads={eligibleHeads}
          onSuccess={() => {
            setEditingDepartment(null);
            loadData();
          }}
        />
      )}
    </Page>
  );
}
