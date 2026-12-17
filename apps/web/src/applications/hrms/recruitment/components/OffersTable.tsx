import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  Inline,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { JobOffer, OfferStatus } from '../types/offer';

export type OfferSortField =
  | 'offerNumber'
  | 'candidateName'
  | 'jobTitle'
  | 'department'
  | 'totalCtc'
  | 'targetJoiningDate'
  | 'status';

export type OfferSortDirection = 'asc' | 'desc';

export interface OffersTableProps {
  offers: JobOffer[];
  loading?: boolean;
  onSelectOffer: (offer: JobOffer) => void;
  onApproveOffer?: (offer: JobOffer) => void;
  onSendOffer?: (offer: JobOffer) => void;
  onResubmitOffer?: (offer: JobOffer) => void;
  onInitiateHandoff?: (offer: JobOffer) => void;
}

export function formatOfferStatusPill(status: OfferStatus) {
  switch (status) {
    case 'accepted':
      return (
        <Badge variant="success" showDot>
          Accepted
        </Badge>
      );
    case 'sent':
      return (
        <Badge variant="info" showDot>
          Sent
        </Badge>
      );
    case 'approved':
      return (
        <Badge variant="info" showDot>
          Approved
        </Badge>
      );
    case 'pending_approval':
      return (
        <Badge variant="warning" showDot>
          Pending Sign-Off
        </Badge>
      );
    case 'draft':
      return (
        <Badge variant="neutral" showDot>
          Draft
        </Badge>
      );
    case 'declined':
      return (
        <Badge variant="danger" showDot>
          Declined
        </Badge>
      );
    case 'expired':
      return (
        <Badge variant="neutral" showDot>
          Expired
        </Badge>
      );
    case 'revoked':
      return (
        <Badge variant="danger" showDot>
          Revoked
        </Badge>
      );
    default:
      return (
        <Badge variant="neutral" showDot>
          {status}
        </Badge>
      );
  }
}

export function formatCtc(amount: number, currency: string = 'INR'): string {
  if (currency === 'INR') {
    const lpa = (amount / 100000).toFixed(2);
    return `₹${lpa} LPA`;
  }
  return `$${amount.toLocaleString()}`;
}

const SORTABLE_COLUMNS: Array<{ field: OfferSortField; label: string }> = [
  { field: 'offerNumber', label: 'Offer #' },
  { field: 'candidateName', label: 'Candidate' },
  { field: 'jobTitle', label: 'Role' },
  { field: 'department', label: 'Department' },
  { field: 'totalCtc', label: 'Annual CTC' },
  { field: 'targetJoiningDate', label: 'Joining Date' },
  { field: 'status', label: 'Status' },
];

export function OffersTable({
  offers,
  loading = false,
  onSelectOffer,
  onApproveOffer,
  onSendOffer,
  onResubmitOffer,
  onInitiateHandoff,
}: OffersTableProps) {
  const [sortField, setSortField] = useState<OfferSortField>('offerNumber');
  const [sortDirection, setSortDirection] = useState<OfferSortDirection>('asc');

  const handleSort = (field: OfferSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedOffers = useMemo(() => {
    const list = [...offers];
    list.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'offerNumber':
          comparison = (a.offerNumber || '').localeCompare(b.offerNumber || '', undefined, {
            numeric: true,
          });
          break;
        case 'candidateName':
          comparison = (a.candidateName || '').localeCompare(b.candidateName || '');
          break;
        case 'jobTitle':
          comparison = (a.jobTitle || '').localeCompare(b.jobTitle || '');
          break;
        case 'department':
          comparison = (a.department || '').localeCompare(b.department || '');
          break;
        case 'totalCtc':
          comparison = (a.compensation.totalCtc ?? 0) - (b.compensation.totalCtc ?? 0);
          break;
        case 'targetJoiningDate':
          comparison = (a.targetJoiningDate || '').localeCompare(b.targetJoiningDate || '');
          break;
        case 'status':
          comparison = (a.status || '').localeCompare(b.status || '');
          break;
        default:
          comparison = 0;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
    return list;
  }, [offers, sortField, sortDirection]);

  return (
    <Table hoverable>
      <TableHead>
        <TableRow>
          {SORTABLE_COLUMNS.map(({ field, label }) => {
            const isActive = sortField === field;
            return (
              <TableHeaderCell
                key={field}
                aria-sort={
                  isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'
                }
              >
                <button
                  type="button"
                  className={`bezent-table-th-sortable ${
                    isActive ? 'bezent-table-th-sortable--active' : ''
                  }`}
                  onClick={() => handleSort(field)}
                  aria-label={`Sort by ${label} ${
                    isActive && sortDirection === 'asc' ? 'descending' : 'ascending'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`bezent-table-sort-arrow ${
                      isActive ? 'bezent-table-sort-arrow--active' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isActive ? (sortDirection === 'asc' ? '▲' : '▼') : '⇅'}
                  </span>
                </button>
              </TableHeaderCell>
            );
          })}
          <TableHeaderCell align="right">Actions</TableHeaderCell>
        </TableRow>
      </TableHead>
      {loading ? (
        <TableSkeleton rows={8} columns={8} label="Loading offers…" />
      ) : sortedOffers.length === 0 ? (
        <TableBody>
          <TableRow>
            <TableCell colSpan={8}>
              <EmptyState
                title="No Offers Found"
                description="No job offers match the current filters. Adjust your search criteria or create a new offer."
                variant="recruitment"
              />
            </TableCell>
          </TableRow>
        </TableBody>
      ) : (
        <TableBody>
          {sortedOffers.map((offer) => (
            <TableRow
              key={offer.id}
              onClick={() => onSelectOffer(offer)}
              className="bezent-hiring-clickable"
            >
              {/* 1. Offer # */}
              <TableCell>
                <span className="bezent-table-meta-dim font-mono">#{offer.offerNumber}</span>
              </TableCell>

              {/* 2. Candidate */}
              <TableCell>
                <span className="bezent-table-meta-title">{offer.candidateName}</span>
              </TableCell>

              {/* 3. Role */}
              <TableCell>
                <span className="bezent-table-meta-title">{offer.jobTitle}</span>
              </TableCell>

              {/* 4. Department */}
              <TableCell>
                <span className="bezent-table-meta-title">{offer.department}</span>
              </TableCell>

              {/* 5. Annual CTC */}
              <TableCell>
                <span className="bezent-table-meta-title">
                  {formatCtc(offer.compensation.totalCtc, offer.currency)}
                </span>
              </TableCell>

              {/* 6. Joining Date */}
              <TableCell>
                <span className="bezent-table-meta-title">{offer.targetJoiningDate}</span>
              </TableCell>

              {/* 7. Status */}
              <TableCell>{formatOfferStatusPill(offer.status)}</TableCell>

              {/* 8. Actions */}
              <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                <Inline align="center" gap="xs" justify="end">
                  {offer.status === 'pending_approval' && onApproveOffer && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onApproveOffer(offer);
                      }}
                    >
                      Review
                    </Button>
                  )}

                  {offer.status === 'draft' && onResubmitOffer && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onResubmitOffer(offer);
                      }}
                    >
                      Resubmit
                    </Button>
                  )}

                  {offer.status === 'approved' && onSendOffer && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendOffer(offer);
                      }}
                    >
                      Send Letter
                    </Button>
                  )}

                  {offer.status === 'accepted' && onInitiateHandoff && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInitiateHandoff(offer);
                      }}
                    >
                      Handoff
                    </Button>
                  )}

                  <button
                    type="button"
                    className="bezent-table-action-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectOffer(offer);
                    }}
                    title="View Offer"
                    aria-label="View Offer"
                  >
                    <BezentIcon name="view" size={16} />
                  </button>
                </Inline>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      )}
    </Table>
  );
}
