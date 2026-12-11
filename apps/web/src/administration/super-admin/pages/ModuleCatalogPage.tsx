import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  StatStrip,
  Toolbar,
  SearchInput,
  Select,
  Button,
  Badge,
  Alert,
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
import { superAdminApi, type ApplicationModuleDefinition } from '../api/superAdminApi';

const APP_CODES: Array<'hrms' | 'crm' | 'project_management'> = [
  'hrms',
  'crm',
  'project_management',
];

export function ModuleCatalogPage() {
  const [modules, setModules] = useState<ApplicationModuleDefinition[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [appFilter, setAppFilter] = useState<string>('all');

  const fetchModules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.all(
        APP_CODES.map((code) => superAdminApi.getApplicationModules(code).catch(() => [])),
      );
      setModules(results.flat());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load module catalog');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modules.filter((m) => {
      if (appFilter !== 'all' && m.applicationCode !== appFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.key.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [modules, search, appFilter]);

  const mandatoryCount = useMemo(() => modules.filter((m) => m.isMandatory).length, [modules]);
  const gaCount = useMemo(() => modules.filter((m) => m.availability === 'GA').length, [modules]);
  const appCount = useMemo(() => new Set(modules.map((m) => m.applicationCode)).size, [modules]);
  const hasFilters = Boolean(search.trim()) || appFilter !== 'all';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Module Catalog"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchModules}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Module catalog summary"
          items={[
            {
              key: 'total-modules',
              label: 'Total Modules',
              tone: 'neutral',
              value: modules.length,
            },
            {
              key: 'mandatory-modules',
              label: 'Mandatory',
              tone: 'teal',
              value: mandatoryCount,
            },
            {
              key: 'ga-modules',
              label: 'Generally Available',
              tone: 'success',
              value: gaCount,
            },
            {
              key: 'applications',
              label: 'Applications',
              tone: 'blue',
              value: appCount,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search modules by name or key..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search modules"
              />
              <Select
                aria-label="Filter by application"
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Applications' },
                  { value: 'hrms', label: 'HRMS' },
                  { value: 'crm', label: 'CRM' },
                  { value: 'project_management', label: 'Project Management' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setAppFilter('all');
                  }}
                >
                  Clear
                </Button>
              )}
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {filtered.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Failed to load modules" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Module</TableHeaderCell>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Requirement</TableHeaderCell>
                <TableHeaderCell>Availability</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={8} columns={5} label="Loading module catalog..." />
            ) : filtered.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState
                      title="Modular Capability Catalog"
                      description="Modular domain definitions and capability boundaries available across enterprise applications."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filtered.map((mod) => (
                  <TableRow key={`${mod.applicationCode}-${mod.key}`}>
                    <TableCell>
                      <Stack gap="none">
                        <Inline gap="xs" align="center">
                          <strong>{mod.name}</strong>
                          <code>{mod.key}</code>
                        </Inline>
                        <span className="bezent-caption">{mod.description}</span>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Badge variant="info" size="sm">
                        {mod.applicationCode === 'project_management'
                          ? 'PM'
                          : mod.applicationCode.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="neutral" size="sm">
                        {mod.category}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {mod.isMandatory ? (
                        <Badge variant="info" size="sm">
                          Mandatory
                        </Badge>
                      ) : (
                        <span className="bezent-caption">Optional</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          mod.availability === 'GA'
                            ? 'success'
                            : mod.availability === 'Beta'
                              ? 'warning'
                              : 'neutral'
                        }
                        size="sm"
                        showDot
                      >
                        {mod.availability}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
          </Table>
        </Card>
      </Stack>
    </Page>
  );
}
