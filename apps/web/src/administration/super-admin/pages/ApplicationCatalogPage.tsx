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
import { superAdminApi, type ModuleCatalogItem } from '../api/superAdminApi';

export function ApplicationCatalogPage() {
  const [apps, setApps] = useState<ModuleCatalogItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [availabilityFilter, setAvailabilityFilter] = useState<string>('all');

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await superAdminApi.getModuleCatalog();
      setApps(data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load application catalog');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      const isPlanned = a.availability === 'Planned';
      if (availabilityFilter === 'ga' && isPlanned) return false;
      if (availabilityFilter === 'planned' && !isPlanned) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [apps, search, availabilityFilter]);

  const gaCount = useMemo(() => apps.filter((a) => a.availability !== 'Planned').length, [apps]);
  const plannedCount = useMemo(
    () => apps.filter((a) => a.availability === 'Planned').length,
    [apps],
  );
  const categoryCount = useMemo(() => new Set(apps.map((a) => a.category)).size, [apps]);
  const hasFilters = Boolean(search.trim()) || availabilityFilter !== 'all';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Application Catalog"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchCatalog}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Application catalog summary"
          items={[
            {
              key: 'total-apps',
              label: 'Total Applications',
              tone: 'neutral',
              value: apps.length,
            },
            {
              key: 'ga-apps',
              label: 'Generally Available',
              tone: 'success',
              value: gaCount,
            },
            {
              key: 'planned-apps',
              label: 'Planned',
              tone: 'warning',
              value: plannedCount,
            },
            {
              key: 'categories',
              label: 'Categories',
              tone: 'blue',
              value: categoryCount,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search applications by name or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search applications"
              />
              <Select
                aria-label="Filter by availability"
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Availability' },
                  { value: 'ga', label: 'Generally Available' },
                  { value: 'planned', label: 'Planned' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setAvailabilityFilter('all');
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
          <Alert variant="error" title="Failed to load catalog" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Version</TableHeaderCell>
                <TableHeaderCell>Availability</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={5} columns={4} label="Loading application catalog..." />
            ) : filtered.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      title="Platform Application Catalog"
                      description="Enterprise business applications (HRMS, CRM, Project Management) and global platform capability registrations."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filtered.map((item) => {
                  const isPlanned = item.availability === 'Planned';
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
                        <code>{item.version}</code>
                      </TableCell>
                      <TableCell>
                        {isPlanned ? (
                          <Badge variant="neutral" size="sm">
                            Coming Soon
                          </Badge>
                        ) : (
                          <Badge variant="success" size="sm" showDot>
                            Generally Available
                          </Badge>
                        )}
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
