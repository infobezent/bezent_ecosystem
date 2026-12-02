import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  Input,
  SearchInput,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type { EssLeaveRequest } from '../../api/essApi';
import {
  capitalise,
  formatDaysLabel,
  formatRangeLabel,
  formatShortDate,
  statusBadgeVariant,
  todayIsoDate,
  toneOf,
} from './leaveUtils';

export type LeaveStatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled';
type SortField = 'startDate' | 'totalDays' | 'createdAt' | 'status';
type SortDir = 'asc' | 'desc';

export interface MyLeaveRequestsSectionProps {
  requests: EssLeaveRequest[];
  cancellingId: string | null;
  onViewDetails: (req: EssLeaveRequest) => void;
  onRequestCancel: (req: EssLeaveRequest) => void;
}

const FILTER_OPTIONS: Array<{ value: LeaveStatusFilter; label: string }> = [
  { value: 'all', label: 'All Requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PAGE_SIZE = 10;

/**
 * Full-width My Leave Requests section with status pills, leave-type search,
 * date range filters, sortable columns, pagination, and responsive mobile cards.
 */
export function MyLeaveRequestsSection({
  requests,
  cancellingId,
  onViewDetails,
  onRequestCancel,
}: MyLeaveRequestsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<LeaveStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);

  const today = todayIsoDate();

  const canCancel = (req: EssLeaveRequest) =>
    req.status === 'pending' || (req.status === 'approved' && req.startDate > today);

  const approverLabel = (req: EssLeaveRequest) => {
    if (req.status === 'cancelled') return '—';
    if (req.status === 'pending') return 'Reporting Manager';
    return 'Reporting Manager';
  };

  const handleStatusChange = (next: LeaveStatusFilter) => {
    setStatusFilter(next);
    setPage(1);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = requests.filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (
        q &&
        !req.leaveTypeName.toLowerCase().includes(q) &&
        !req.reason.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (fromDate && req.endDate < fromDate) return false;
      if (toDate && req.startDate > toDate) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'totalDays') {
        cmp = a.totalDays - b.totalDays;
      } else if (sortField === 'startDate') {
        cmp = a.startDate.localeCompare(b.startDate);
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else {
        cmp = a.createdAt.localeCompare(b.createdAt);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [requests, statusFilter, searchQuery, fromDate, toDate, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredAndSorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const renderSortIndicator = (field: SortField) => {
    if (sortField !== field) return null;
    return <BezentIcon name={sortDir === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} />;
  };

  const hasActiveFilters =
    statusFilter !== 'all' || Boolean(searchQuery) || Boolean(fromDate) || Boolean(toDate);

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <div>
          <h2 className="ess-leave-section-title">My Leave Requests</h2>
        </div>
        <Badge variant="neutral">
          {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'Request' : 'Requests'}
        </Badge>
      </div>

      <div className="ess-leave-requests-toolbar">
        <div
          className="ess-leave-filter-pills"
          role="tablist"
          aria-label="Filter requests by status"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === opt.value}
              className={`ess-leave-filter-pill${
                statusFilter === opt.value ? ' ess-leave-filter-pill--active' : ''
              }`}
              onClick={() => handleStatusChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="ess-leave-controls-row">
          <div className="ess-leave-controls-inputs">
            <div className="ess-leave-search-wrap">
              <SearchInput
                placeholder="Search by leave type or reason..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="ess-leave-date-filter">
              <Input
                type="date"
                aria-label="Filter from date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="ess-leave-date-filter">
              <Input
                type="date"
                aria-label="Filter to date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchQuery('');
                  setFromDate('');
                  setToDate('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>
      </div>

      {pageItems.length === 0 ? (
        <EmptyState
          title="No leave requests found"
          description={
            hasActiveFilters
              ? 'Try adjusting your status, search, or date range filters.'
              : 'When you apply for leave, your requests will appear here.'
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="ess-leave-table-desktop">
            <Table hoverable>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Leave Type</TableHeaderCell>
                  <TableHeaderCell>
                    <button
                      type="button"
                      className="ess-leave-sort-btn"
                      onClick={() => handleSort('startDate')}
                    >
                      From Date {renderSortIndicator('startDate')}
                    </button>
                  </TableHeaderCell>
                  <TableHeaderCell>To Date</TableHeaderCell>
                  <TableHeaderCell>
                    <button
                      type="button"
                      className="ess-leave-sort-btn"
                      onClick={() => handleSort('totalDays')}
                    >
                      Duration {renderSortIndicator('totalDays')}
                    </button>
                  </TableHeaderCell>
                  <TableHeaderCell>
                    <button
                      type="button"
                      className="ess-leave-sort-btn"
                      onClick={() => handleSort('createdAt')}
                    >
                      Applied On {renderSortIndicator('createdAt')}
                    </button>
                  </TableHeaderCell>
                  <TableHeaderCell>Approver</TableHeaderCell>
                  <TableHeaderCell>
                    <button
                      type="button"
                      className="ess-leave-sort-btn"
                      onClick={() => handleSort('status')}
                    >
                      Status {renderSortIndicator('status')}
                    </button>
                  </TableHeaderCell>
                  <TableHeaderCell align="right">Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pageItems.map((req) => (
                  <TableRow key={req.id}>
                    <TableCell>
                      <Badge variant={toneOf(req.colorToken)}>{req.leaveTypeName}</Badge>
                    </TableCell>
                    <TableCell>{formatShortDate(req.startDate)}</TableCell>
                    <TableCell>{formatShortDate(req.endDate)}</TableCell>
                    <TableCell>{formatDaysLabel(req.totalDays, req.session)}</TableCell>
                    <TableCell>{formatShortDate(req.createdAt.slice(0, 10))}</TableCell>
                    <TableCell>{approverLabel(req)}</TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(req.status)}>
                        {capitalise(req.status)}
                      </Badge>
                    </TableCell>
                    <TableCell align="right">
                      <Inline gap="xs" justify="end">
                        <Button variant="ghost" size="sm" onClick={() => onViewDetails(req)}>
                          Details
                        </Button>
                        {canCancel(req) && (
                          <Button
                            id={`cancel-leave-${req.id}`}
                            variant="danger"
                            size="sm"
                            loading={cancellingId === req.id}
                            onClick={() => onRequestCancel(req)}
                          >
                            Cancel
                          </Button>
                        )}
                      </Inline>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="ess-leave-mobile-list">
            {pageItems.map((req) => (
              <div key={req.id} className="ess-leave-mobile-card">
                <div className="ess-leave-mobile-card-top">
                  <Badge variant={toneOf(req.colorToken)}>{req.leaveTypeName}</Badge>
                  <Badge variant={statusBadgeVariant(req.status)}>{capitalise(req.status)}</Badge>
                </div>
                <div className="ess-leave-mobile-card-meta">
                  <span>{formatRangeLabel(req.startDate, req.endDate)}</span>
                  <strong>{formatDaysLabel(req.totalDays, req.session)}</strong>
                </div>
                <div className="ess-leave-mobile-card-meta">
                  <span>Applied: {formatShortDate(req.createdAt.slice(0, 10))}</span>
                  <span>Approver: {approverLabel(req)}</span>
                </div>
                <div className="ess-leave-mobile-card-actions">
                  <Button variant="ghost" size="sm" onClick={() => onViewDetails(req)}>
                    View Details
                  </Button>
                  {canCancel(req) && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={cancellingId === req.id}
                      onClick={() => onRequestCancel(req)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="ess-leave-pagination">
              <span>
                Page {safePage} of {totalPages} ({filteredAndSorted.length} total)
              </span>
              <Inline gap="xs">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </Inline>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
