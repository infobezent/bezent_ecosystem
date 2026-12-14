import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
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
import type { HandoffStatus, OnboardingHandoffItem } from '../types/handoff';

export type HandoffSortField =
  | 'candidateNumber'
  | 'candidateName'
  | 'jobTitle'
  | 'department'
  | 'targetJoiningDate'
  | 'duplicateCheck'
  | 'status';

export type HandoffSortDirection = 'asc' | 'desc';

export interface HandoffTableProps {
  handoffs: OnboardingHandoffItem[];
  loading?: boolean;
  onSelectHandoff: (item: OnboardingHandoffItem) => void;
  onInitiateConversion: (item: OnboardingHandoffItem) => void;
  onOpenWorkforceOnboarding?: (item: OnboardingHandoffItem) => void;
}

export function formatHandoffStatusPill(status: HandoffStatus) {
  switch (status) {
    case 'ready_for_handoff':
      return (
        <Badge variant="info" showDot>
          Ready to Convert
        </Badge>
      );
    case 'handoff_in_progress':
      return (
        <Badge variant="warning" showDot>
          Pre-Boarding
        </Badge>
      );
    case 'handoff_completed':
      return (
        <Badge variant="success" showDot>
          Handoff Complete
        </Badge>
      );
    case 'on_hold':
      return (
        <Badge variant="neutral" showDot>
          On Hold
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

const SORTABLE_COLUMNS: Array<{ field: HandoffSortField; label: string }> = [
  { field: 'candidateNumber', label: 'Candidate #' },
  { field: 'candidateName', label: 'Candidate' },
  { field: 'jobTitle', label: 'Role' },
  { field: 'department', label: 'Department' },
  { field: 'targetJoiningDate', label: 'Joining Date' },
  { field: 'duplicateCheck', label: 'Duplicate Guard' },
  { field: 'status', label: 'Status' },
];

export function HandoffTable({
  handoffs,
  loading = false,
  onSelectHandoff,
  onInitiateConversion,
  onOpenWorkforceOnboarding,
}: HandoffTableProps) {
  const [sortField, setSortField] = useState<HandoffSortField>('candidateNumber');
  const [sortDirection, setSortDirection] = useState<HandoffSortDirection>('asc');

  const handleSort = (field: HandoffSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedHandoffs = useMemo(() => {
    const list = [...handoffs];
    list.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'candidateNumber':
          comparison = (a.candidateNumber || '').localeCompare(b.candidateNumber || '', undefined, {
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
        case 'targetJoiningDate':
          comparison = (a.targetJoiningDate || '').localeCompare(b.targetJoiningDate || '');
          break;
        case 'duplicateCheck':
          comparison =
            Number(a.duplicateCheck.hasDuplicate) - Number(b.duplicateCheck.hasDuplicate);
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
  }, [handoffs, sortField, sortDirection]);

  return (
    <Card>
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
          <TableSkeleton rows={8} columns={8} label="Loading onboarding handoff queue…" />
        ) : sortedHandoffs.length === 0 ? (
          <TableBody>
            <TableRow>
              <TableCell colSpan={8}>
                <EmptyState
                  title="No Handoff Items"
                  description="No hired candidates currently match your filter criteria."
                  variant="recruitment"
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <TableBody>
            {sortedHandoffs.map((item) => (
              <TableRow
                key={item.id}
                onClick={() => onSelectHandoff(item)}
                className="bezent-hiring-clickable"
              >
                {/* 1. Candidate # */}
                <TableCell>
                  <span className="bezent-table-meta-dim font-mono">#{item.candidateNumber}</span>
                </TableCell>

                {/* 2. Candidate */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.candidateName}</span>
                </TableCell>

                {/* 3. Role */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.jobTitle}</span>
                </TableCell>

                {/* 4. Department */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.department}</span>
                </TableCell>

                {/* 5. Joining Date */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.targetJoiningDate}</span>
                </TableCell>

                {/* 6. Duplicate Guard */}
                <TableCell>
                  {item.duplicateCheck.hasDuplicate ? (
                    <Badge variant="warning" size="sm">
                      Match Detected
                    </Badge>
                  ) : (
                    <Badge variant="neutral" size="sm">
                      Clean Record
                    </Badge>
                  )}
                </TableCell>

                {/* 7. Status */}
                <TableCell>{formatHandoffStatusPill(item.status)}</TableCell>

                {/* 8. Actions */}
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <Inline align="center" gap="xs" justify="end">
                    {item.status === 'ready_for_handoff' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInitiateConversion(item);
                        }}
                      >
                        Convert to Case
                      </Button>
                    )}

                    {item.status === 'handoff_completed' && onOpenWorkforceOnboarding && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenWorkforceOnboarding(item);
                        }}
                      >
                        Open in Onboarding
                      </Button>
                    )}

                    <button
                      type="button"
                      className="bezent-table-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectHandoff(item);
                      }}
                      title="View Details"
                      aria-label="View Details"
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
    </Card>
  );
}
