import { useCallback, useEffect, useState } from 'react';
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
  LocaleDatePicker,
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
import type {
  LeaveRequestList,
  LeaveRequestQuery,
  LeaveRequestStatus,
} from '../types/leaveOperations.types';
import {
  STATUS_LABELS,
  STATUS_VARIANTS,
  formatDate,
  formatDays,
  formatRange,
  initialsOf,
  sessionLabel,
} from '../components/leaveDisplay';
import { LeaveRequestDrawer } from '../components/LeaveRequestDrawer';
import { ApplyOnBehalfModal } from '../components/ApplyOnBehalfModal';
import { LeaveSectionTabs } from '../components/LeaveSectionTabs';

type Option = { id: string; name: string };
const PAGE_SIZE = 20;
const EMPTY_FILTERS: LeaveRequestQuery = {
  status: '',
  departmentId: '',
  locationId: '',
  from: '',
  to: '',
  search: '',
  appliedByHr: false,
};

export interface LeaveRequestsPageProps {
  initialData?: LeaveRequestList;
  initialFilterOpen?: boolean;
}

export function LeaveRequestsPage({
  initialData,
  initialFilterOpen = false,
}: LeaveRequestsPageProps = {}) {
  const { canAny } = useAuthorization();
  const toast = useToast();
  const canApplyOnBehalf = canAny(['hrms.leave.apply_on_behalf']);
  const [filters, setFilters] = useState<LeaveRequestQuery>(EMPTY_FILTERS);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LeaveRequestList | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [openRequest, setOpenRequest] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(initialFilterOpen);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await leaveOperationsApi.requests({ ...filters, page, pageSize: PAGE_SIZE }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leave requests');
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    if (!initialData) void load();
  }, [initialData, load]);

  // Debounce free-text search into the filters.
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setFilters((f) => (f.search === search ? f : { ...f, search }));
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

  const setFilter = (patch: Partial<LeaveRequestQuery>) => {
    setPage(1);
    setFilters((f) => ({ ...f, ...patch }));
  };
  const hasFilters =
    JSON.stringify({ ...filters, search: '' }) !==
      JSON.stringify({ ...EMPTY_FILTERS, search: '' }) || search !== '';
  const clearFilters = () => {
    setSearch('');
    setPage(1);
    setFilters(EMPTY_FILTERS);
  };

  const activeFilterCount =
    (filters.status ? 1 : 0) +
    (filters.departmentId ? 1 : 0) +
    (filters.locationId ? 1 : 0) +
    (filters.from ? 1 : 0) +
    (filters.to ? 1 : 0) +
    (filters.appliedByHr ? 1 : 0);
  const counts = data?.counts;
  const total = data?.total ?? 0;
  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, total);

  return (
    <Page>
      <PageHeader title="Leave Requests" actions={<LeaveSectionTabs group="requests" />} />

      <Stack gap="lg">
        {counts && (
          <RequestStatStrip
            ariaLabel="Leave requests summary"
            stats={[
              {
                label: 'Pending',
                value: counts.pending + counts.cancellation_pending,
                tone: 'warning',
                active: filters.status === 'pending',
                onClick: () => setFilter({ status: filters.status === 'pending' ? '' : 'pending' }),
                hint: 'Awaiting approval (including cancellations)',
              },
              {
                label: 'Approved',
                value: counts.approved,
                tone: 'success',
                active: filters.status === 'approved',
                onClick: () =>
                  setFilter({ status: filters.status === 'approved' ? '' : 'approved' }),
                hint: 'Confirmed leave requests',
              },
              {
                label: 'Rejected',
                value: counts.rejected,
                tone: 'danger',
                active: filters.status === 'rejected',
                onClick: () =>
                  setFilter({ status: filters.status === 'rejected' ? '' : 'rejected' }),
                hint: 'Declined leave requests',
              },
              {
                label: 'Cancelled',
                value: counts.cancelled,
                tone: 'info',
                active: filters.status === 'cancelled',
                onClick: () =>
                  setFilter({ status: filters.status === 'cancelled' ? '' : 'cancelled' }),
                hint: 'Withdrawn leave requests',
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
                aria-label="Search leave requests"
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

              <LocaleDatePicker
                placeholder="From"
                value={filters.from ?? ''}
                onChange={(d) => setFilter({ from: d })}
              />
              <LocaleDatePicker
                placeholder="To"
                value={filters.to ?? ''}
                minDate={filters.from || undefined}
                onChange={(d) => setFilter({ to: d })}
              />

              {canApplyOnBehalf && (
                <Button
                  variant="primary"
                  size="md"
                  shape="rounded"
                  type="button"
                  onClick={() => setApplyOpen(true)}
                  aria-label="Apply on Behalf"
                  title="Apply on Behalf"
                >
                  <BezentIcon name="plus" size={16} />
                </Button>
              )}
            </Inline>
          }
          right={
            data ? (
              <Badge variant="neutral">
                {total} {total === 1 ? 'Record' : 'Records'}
              </Badge>
            ) : undefined
          }
        />

        {error && (
          <Alert variant="error" title="Could not load leave requests">
            {error}
          </Alert>
        )}

        <div className={`bezent-att-workspace-layout ${isFilterOpen ? 'is-filter-open' : ''}`}>
          <div className="bezent-att-table-container">
            <Card padding="none">
              {loading && !data ? (
                <LoadingState label="Loading leave requests..." />
              ) : !data || data.items.length === 0 ? (
                <EmptyState
                  title={hasFilters ? 'No matching requests' : 'No leave requests yet'}
                  description={
                    hasFilters
                      ? 'No leave request matches these filters.'
                      : 'Requests appear here as employees apply from ESS or HR applies on their behalf.'
                  }
                  primaryAction={
                    hasFilters ? { label: 'Clear Filters', onClick: clearFilters } : undefined
                  }
                />
              ) : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Employee</TableHeaderCell>
                      <TableHeaderCell>Leave Type</TableHeaderCell>
                      <TableHeaderCell>Dates</TableHeaderCell>
                      <TableHeaderCell>Days</TableHeaderCell>
                      <TableHeaderCell>Applied</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.items.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <Inline gap="sm" align="center">
                            <Avatar initials={initialsOf(r.employeeName)} size="sm" />
                            <Stack gap="none">
                              <strong>{r.employeeName}</strong>
                              <CardDescription>
                                {r.employeeNumber}
                                {r.departmentName ? ` · ${r.departmentName}` : ''}
                              </CardDescription>
                            </Stack>
                          </Inline>
                        </TableCell>
                        <TableCell>
                          <Inline gap="xs" align="center">
                            <span>{r.leaveTypeName}</span>
                            <Badge variant="neutral">{r.leaveTypeCode}</Badge>
                          </Inline>
                        </TableCell>
                        <TableCell>
                          <Stack gap="none">
                            <span>{formatRange(r.startDate, r.endDate)}</span>
                            {r.session && (
                              <CardDescription>{sessionLabel(r.session)}</CardDescription>
                            )}
                          </Stack>
                        </TableCell>
                        <TableCell>{formatDays(r.totalDays)}</TableCell>
                        <TableCell>
                          <Stack gap="none">
                            <span>{formatDate(r.submittedAt.slice(0, 10))}</span>
                            {r.appliedOnBehalf && <CardDescription>By HR</CardDescription>}
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Stack gap="none">
                            <span>
                              <Badge variant={STATUS_VARIANTS[r.status]}>
                                {STATUS_LABELS[r.status]}
                              </Badge>
                            </span>
                            {(r.status === 'pending' || r.status === 'cancellation_pending') &&
                              r.currentLevel && (
                                <CardDescription>Level {r.currentLevel}</CardDescription>
                              )}
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="secondary"
                            size="sm"
                            type="button"
                            onClick={() => setOpenRequest(r.id)}
                          >
                            View
                          </Button>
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
                  Showing {firstRow}–{lastRow} of {total}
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
            <aside className="bezent-att-filter-drawer" aria-label="Filter Leave Requests">
              <div className="bezent-att-filter-drawer__header">
                <div className="bezent-att-filter-drawer__title">
                  <BezentIcon name="filter" size={15} />
                  <span>Filter Leave Requests</span>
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
                    label="Status"
                    aria-label="Status"
                    value={filters.status ?? ''}
                    onChange={(e) =>
                      setFilter({ status: e.target.value as LeaveRequestStatus | '' })
                    }
                    options={[
                      { value: '', label: 'All statuses' },
                      ...(Object.keys(STATUS_LABELS) as LeaveRequestStatus[]).map((s) => ({
                        value: s,
                        label: STATUS_LABELS[s],
                      })),
                    ]}
                  />
                  <Select
                    label="Department"
                    aria-label="Department"
                    value={filters.departmentId ?? ''}
                    onChange={(e) => setFilter({ departmentId: e.target.value })}
                    options={[
                      { value: '', label: 'All departments' },
                      ...departments.map((d) => ({ value: d.id, label: d.name })),
                    ]}
                  />
                  <Select
                    label="Location"
                    aria-label="Location"
                    value={filters.locationId ?? ''}
                    onChange={(e) => setFilter({ locationId: e.target.value })}
                    options={[
                      { value: '', label: 'All locations' },
                      ...locations.map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                  <Checkbox
                    label="Applied by HR only"
                    checked={!!filters.appliedByHr}
                    onChange={(e) => setFilter({ appliedByHr: e.target.checked })}
                  />
                </Stack>
              </div>
            </aside>
          )}
        </div>
      </Stack>

      <LeaveRequestDrawer
        requestId={openRequest}
        onClose={() => setOpenRequest(null)}
        onChanged={() => void load()}
        canCancel={canApplyOnBehalf}
      />
      <ApplyOnBehalfModal
        isOpen={applyOpen}
        onClose={() => setApplyOpen(false)}
        onApplied={(msg) => {
          toast.success(msg);
          void load();
        }}
        canBackdateOverride={canAny(['hrms.leave.backdated_override'])}
        canPayrollOverride={canAny(['hrms.leave.payroll_override'])}
      />
    </Page>
  );
}

export default LeaveRequestsPage;
