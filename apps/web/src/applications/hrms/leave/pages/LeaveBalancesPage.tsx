import { formatBalance } from '../components/leaveDisplay';
import { useCallback, useEffect, useState } from 'react';
import { LeaveSectionTabs } from '../components/LeaveSectionTabs';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  Checkbox,
  EmptyState,
  Inline,
  LoadingState,
  Page,
  PageHeader,
  SearchInput,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useAuthorization } from '../../../../platform/auth';
import { useToast } from '../../../../platform/toast';
import { fetchOrganizationMasters } from '../../api/organizationMastersApi';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import { leaveOperationsApi } from '../api/leaveOperationsApi';
import type { BalanceRegister } from '../types/leaveOperations.types';
import { initialsOf } from '../components/leaveDisplay';
import { BalanceLedgerDrawer } from '../components/BalanceLedgerDrawer';
import { AdjustBalanceModal } from '../components/AdjustBalanceModal';

type Option = { id: string; name: string };
const PAGE_SIZE = 25;

export interface LeaveBalancesPageProps {
  initialData?: BalanceRegister;
}

export function LeaveBalancesPage({ initialData }: LeaveBalancesPageProps = {}) {
  const { canAny } = useAuthorization();
  const toast = useToast();
  const canAdjust = canAny(['hrms.leave.balance_adjust']);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({
    search: '',
    departmentId: '',
    locationId: '',
    negativeOnly: false,
    previousCycle: false,
  });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BalanceRegister | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const [ledgerKey, setLedgerKey] = useState(0);
  const [adjustFor, setAdjustFor] = useState<string | undefined>(undefined);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [currentCycleStart, setCurrentCycleStart] = useState<string | null>(
    initialData?.cycle.start ?? null,
  );

  // The previous cycle is the one containing the day before the current cycle started.
  const cycleStart =
    query.previousCycle && currentCycleStart
      ? new Date(new Date(`${currentCycleStart}T00:00:00Z`).getTime() - 86_400_000)
          .toISOString()
          .slice(0, 10)
      : undefined;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await leaveOperationsApi.balances({
        cycleStart,
        search: query.search || undefined,
        departmentId: query.departmentId || undefined,
        locationId: query.locationId || undefined,
        negativeOnly: query.negativeOnly,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(res);
      if (!cycleStart) setCurrentCycleStart(res.cycle.start);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leave balances');
    } finally {
      setLoading(false);
    }
  }, [cycleStart, query, page]);

  useEffect(() => {
    if (!initialData) void load();
  }, [initialData, load]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuery((q) => (q.search === search ? q : { ...q, search }));
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    fetchOrganizationMasters()
      .then((m) => {
        setDepartments(m.departments);
        setLocations(m.locations);
      })
      .catch(() => undefined);
  }, []);

  const update = (patch: Partial<typeof query>) => {
    setPage(1);
    setQuery((q) => ({ ...q, ...patch }));
  };

  const activeFilterCount =
    (query.departmentId ? 1 : 0) +
    (query.locationId ? 1 : 0) +
    (query.negativeOnly ? 1 : 0) +
    (query.previousCycle ? 1 : 0);
  const hasFilters = activeFilterCount > 0 || search !== '';
  const clearFilters = () => {
    setSearch('');
    setPage(1);
    setQuery({
      search: '',
      departmentId: '',
      locationId: '',
      negativeOnly: false,
      previousCycle: false,
    });
  };

  const m = data?.metrics;
  // A column nobody on this page has a balance for would only show dashes.
  const heldTypes = data?.leaveTypes.filter((t) => data.rows.some((r) => r.balances[t.id])) ?? [];
  const columns = heldTypes.length > 0 ? heldTypes : (data?.leaveTypes ?? []);
  const total = data?.total ?? 0;
  const lastRow = Math.min(page * PAGE_SIZE, total);

  return (
    <Page>
      <PageHeader title="Leave Balances" actions={<LeaveSectionTabs group="balances" />} />

      <Stack gap="lg">
        {m && (
          <RequestStatStrip
            ariaLabel="Leave balances summary"
            stats={[
              {
                label: 'Employees',
                value: m.employees,
                tone: 'info',
                hint: 'Employees in scope',
              },
              {
                label: 'Days Available',
                value: data?.balancePrecision
                  ? formatBalance(m.totalAvailable, data.balancePrecision)
                  : Math.round(m.totalAvailable * 10) / 10,
                tone: 'success',
                hint: 'Across tracked leave types',
              },
              {
                label: 'Negative Balances',
                value: m.negativeBalances,
                tone: m.negativeBalances > 0 ? 'danger' : 'neutral',
                active: query.negativeOnly,
                onClick: () => update({ negativeOnly: !query.negativeOnly }),
                hint: m.negativeBalances > 0 ? 'Click to filter negative balances' : 'None',
              },
              {
                label: 'Carry Forward Expiring',
                value: m.expiringCarryForward,
                tone: m.expiringCarryForward > 0 ? 'warning' : 'neutral',
                hint: 'Expiring in next 30 days',
              },
            ]}
          />
        )}

        <Toolbar
          left={
            <Inline gap="sm" align="center" wrap={false}>
              <SearchInput
                value={search}
                placeholder="Search name or ID"
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search balances"
              />

              <div className="bezent-filter-anchor">
                <Button
                  variant={activeFilterCount > 0 || isFilterOpen ? 'secondary' : 'outline'}
                  size="md"
                  shape="rounded"
                  type="button"
                  className={activeFilterCount > 0 ? 'bezent-btn--filters-active' : ''}
                  onClick={() => setIsFilterOpen((prev) => !prev)}
                  aria-label={
                    activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'
                  }
                  title={
                    activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'
                  }
                >
                  <BezentIcon name="filter" size={16} />
                  {activeFilterCount > 0 && (
                    <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                      {activeFilterCount}
                    </span>
                  )}
                </Button>
              </div>

              <Button
                variant="outline"
                size="md"
                shape="rounded"
                type="button"
                onClick={clearFilters}
                disabled={!hasFilters}
                aria-label="Reset all active filters"
                title="Reset all active filters"
              >
                <BezentIcon name="reset" size={16} />
              </Button>

              <Select
                aria-label="Leave year"
                value={query.previousCycle ? 'previous' : 'current'}
                onChange={(e) => update({ previousCycle: e.target.value === 'previous' })}
                options={[
                  { value: 'current', label: 'Current leave year' },
                  { value: 'previous', label: 'Previous leave year' },
                ]}
              />

              {canAdjust && (
                <Button
                  variant="primary"
                  size="md"
                  shape="rounded"
                  type="button"
                  onClick={() => {
                    setAdjustFor(undefined);
                    setAdjustOpen(true);
                  }}
                  aria-label="Adjust Balance"
                  title="Adjust Balance"
                >
                  <BezentIcon name="edit" size={16} />
                </Button>
              )}
            </Inline>
          }
          right={
            data ? (
              <Inline gap="sm" align="center" wrap={false}>
                <Badge variant="info">Leave year {data.cycle.label}</Badge>
                <Badge variant="neutral">
                  {total} {total === 1 ? 'Employee' : 'Employees'}
                </Badge>
              </Inline>
            ) : undefined
          }
        />

        {error && (
          <Alert variant="error" title="Could not load balances">
            {error}
          </Alert>
        )}

        <div className={`bezent-att-workspace-layout ${isFilterOpen ? 'is-filter-open' : ''}`}>
          <div className="bezent-att-table-container">
            <Card padding="none">
              {loading && !data ? (
                <LoadingState label="Loading leave balances..." />
              ) : !data || data.rows.length === 0 ? (
                <EmptyState
                  title="No balances to show"
                  description="No employee matches these filters for the selected leave year."
                />
              ) : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Employee</TableHeaderCell>
                      {columns.map((t) => (
                        <TableHeaderCell key={t.id} title={t.name}>
                          {t.code}
                        </TableHeaderCell>
                      ))}
                      <TableHeaderCell>Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.rows.map((row) => (
                      <TableRow key={row.employee.id}>
                        <TableCell>
                          <Inline gap="sm" align="center">
                            <Avatar initials={initialsOf(row.employee.name)} size="sm" />
                            <Stack gap="none">
                              <strong>{row.employee.name}</strong>
                              <CardDescription>
                                {row.employee.employeeNumber}
                                {row.employee.departmentName
                                  ? ` · ${row.employee.departmentName}`
                                  : ''}
                              </CardDescription>
                            </Stack>
                          </Inline>
                        </TableCell>
                        {columns.map((t) => {
                          const cell = row.balances[t.id];
                          return (
                            <TableCell
                              key={t.id}
                              title={
                                cell
                                  ? `Entitled ${formatBalance(cell.entitled, data.balancePrecision)} · Used ${cell.used} · Pending ${cell.pending}`
                                  : 'No balance yet this leave year'
                              }
                            >
                              {cell ? (
                                <Stack gap="none">
                                  <span>
                                    <Badge variant={cell.available < 0 ? 'danger' : 'neutral'}>
                                      {formatBalance(cell.available, data.balancePrecision)} /{' '}
                                      {formatBalance(cell.entitled, data.balancePrecision)}
                                    </Badge>
                                  </span>
                                  {cell.pending > 0 && (
                                    <CardDescription>{cell.pending} pending</CardDescription>
                                  )}
                                </Stack>
                              ) : (
                                <CardDescription>—</CardDescription>
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell>
                          <Inline gap="xs">
                            <Button
                              variant="secondary"
                              size="sm"
                              type="button"
                              onClick={() => setLedgerFor(row.employee.id)}
                            >
                              Ledger
                            </Button>
                            {canAdjust && (
                              <Button
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => {
                                  setAdjustFor(row.employee.id);
                                  setAdjustOpen(true);
                                }}
                              >
                                Adjust
                              </Button>
                            )}
                          </Inline>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>

            {total > PAGE_SIZE && (
              <Inline justify="between" align="center">
                <CardDescription>
                  Showing {(page - 1) * PAGE_SIZE + 1}–{lastRow} of {total}
                </CardDescription>
                <Inline gap="sm">
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={lastRow >= total || loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </Inline>
              </Inline>
            )}
          </div>

          {isFilterOpen && (
            <aside className="bezent-att-filter-drawer" aria-label="Filter Leave Balances">
              <div className="bezent-att-filter-drawer__header">
                <div className="bezent-att-filter-drawer__title">
                  <BezentIcon name="filter" size={15} />
                  <span>Filter Leave Balances</span>
                </div>
                <Inline gap="xs" align="center">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={clearFilters}
                    disabled={!hasFilters}
                  >
                    Reset
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setIsFilterOpen(false)}
                    aria-label="Close filters"
                  >
                    <BezentIcon name="close" size={15} />
                  </Button>
                </Inline>
              </div>

              <div className="bezent-att-filter-drawer__body">
                <Stack gap="md">
                  <Select
                    label="Department"
                    aria-label="Department"
                    value={query.departmentId}
                    onChange={(e) => update({ departmentId: e.target.value })}
                    options={[
                      { value: '', label: 'All departments' },
                      ...departments.map((d) => ({ value: d.id, label: d.name })),
                    ]}
                  />
                  <Select
                    label="Location"
                    aria-label="Location"
                    value={query.locationId}
                    onChange={(e) => update({ locationId: e.target.value })}
                    options={[
                      { value: '', label: 'All locations' },
                      ...locations.map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                  <Checkbox
                    label="Negative only"
                    checked={query.negativeOnly}
                    onChange={(e) => update({ negativeOnly: e.target.checked })}
                  />
                </Stack>
              </div>
            </aside>
          )}
        </div>
      </Stack>

      <BalanceLedgerDrawer
        employeeId={ledgerFor}
        cycleStart={data?.cycle.start}
        refreshKey={ledgerKey}
        onClose={() => setLedgerFor(null)}
      />
      <AdjustBalanceModal
        isOpen={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        employeeId={adjustFor}
        effectiveDate={cycleStart}
        employees={data?.rows.map((r) => r.employee) ?? []}
        leaveTypes={data?.leaveTypes ?? []}
        onAdjusted={(msg) => {
          toast.success(msg);
          setLedgerKey((k) => k + 1);
          void load();
        }}
      />
    </Page>
  );
}

export default LeaveBalancesPage;
