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
import type {
  AssessmentAssignment,
  AssessmentDecision,
  AssessmentStatus,
  AssessmentType,
} from '../types/assessment';

export type AssessmentSortField =
  | 'candidateNumber'
  | 'candidateName'
  | 'title'
  | 'type'
  | 'jobTitle'
  | 'dueDate'
  | 'score'
  | 'status';

export type AssessmentSortDirection = 'asc' | 'desc';

export interface AssessmentsTableProps {
  assessments: AssessmentAssignment[];
  loading?: boolean;
  onSelectAssessment: (assessment: AssessmentAssignment) => void;
  onGradeAssessment?: (assessment: AssessmentAssignment) => void;
}

export function formatAssessmentTypeLabel(type: AssessmentType): string {
  switch (type) {
    case 'coding_challenge':
      return 'Coding Challenge';
    case 'design_project':
      return 'Design Project';
    case 'take_home_assignment':
      return 'Take-Home Project';
    case 'aptitude_cognitive':
      return 'Aptitude / Cognitive';
    case 'domain_case_study':
      return 'Case Study';
    default:
      return type;
  }
}

export function formatAssessmentStatusBadge(status: AssessmentStatus) {
  switch (status) {
    case 'assigned':
      return (
        <Badge variant="neutral" showDot>
          Assigned
        </Badge>
      );
    case 'in_progress':
      return (
        <Badge variant="info" showDot>
          In Progress
        </Badge>
      );
    case 'submitted':
      return (
        <Badge variant="warning" showDot>
          Submitted
        </Badge>
      );
    case 'under_review':
      return (
        <Badge variant="warning" showDot>
          Under Review
        </Badge>
      );
    case 'evaluated':
      return (
        <Badge variant="success" showDot>
          Evaluated
        </Badge>
      );
    case 'expired':
      return (
        <Badge variant="danger" showDot>
          Expired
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

export function formatDecisionBadge(decision?: AssessmentDecision) {
  if (!decision) return null;
  switch (decision) {
    case 'passed':
      return <Badge variant="success">Passed</Badge>;
    case 'failed':
      return <Badge variant="danger">Failed</Badge>;
    case 'needs_follow_up':
      return <Badge variant="warning">Follow-up</Badge>;
    default:
      return <Badge variant="neutral">{decision}</Badge>;
  }
}

const SORTABLE_COLUMNS: Array<{ field: AssessmentSortField; label: string }> = [
  { field: 'candidateNumber', label: 'Candidate ID' },
  { field: 'candidateName', label: 'Candidate' },
  { field: 'title', label: 'Assessment' },
  { field: 'type', label: 'Category' },
  { field: 'jobTitle', label: 'Job Role' },
  { field: 'dueDate', label: 'Due Date' },
  { field: 'score', label: 'Score' },
  { field: 'status', label: 'Status' },
];

export function AssessmentsTable({
  assessments,
  loading = false,
  onSelectAssessment,
  onGradeAssessment,
}: AssessmentsTableProps) {
  const [sortField, setSortField] = useState<AssessmentSortField>('candidateNumber');
  const [sortDirection, setSortDirection] = useState<AssessmentSortDirection>('asc');

  const handleSort = (field: AssessmentSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedAssessments = useMemo(() => {
    const list = [...assessments];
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
        case 'title':
          comparison = (a.title || '').localeCompare(b.title || '');
          break;
        case 'type':
          comparison = formatAssessmentTypeLabel(a.type).localeCompare(
            formatAssessmentTypeLabel(b.type),
          );
          break;
        case 'jobTitle':
          comparison = (a.jobTitle || '').localeCompare(b.jobTitle || '');
          break;
        case 'dueDate':
          comparison = (a.dueDate || '').localeCompare(b.dueDate || '');
          break;
        case 'score':
          comparison = (a.score ?? -1) - (b.score ?? -1);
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
  }, [assessments, sortField, sortDirection]);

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
          <TableSkeleton rows={8} columns={9} label="Loading assessments…" />
        ) : sortedAssessments.length === 0 ? (
          <TableBody>
            <TableRow>
              <TableCell colSpan={9}>
                <EmptyState
                  title="No assessments found"
                  description="Try adjusting your status tab, job filter, or search query."
                  variant="recruitment"
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <TableBody>
            {sortedAssessments.map((item) => (
              <TableRow
                key={item.id}
                onClick={() => onSelectAssessment(item)}
                className="bezent-hiring-clickable"
              >
                {/* 1. Candidate ID */}
                <TableCell>
                  <span className="bezent-table-meta-dim font-mono">#{item.candidateNumber}</span>
                </TableCell>

                {/* 2. Candidate */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.candidateName}</span>
                </TableCell>

                {/* 3. Assessment */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.title}</span>
                </TableCell>

                {/* 4. Category */}
                <TableCell>
                  <span className="bezent-table-meta-title">
                    {formatAssessmentTypeLabel(item.type)}
                  </span>
                </TableCell>

                {/* 5. Job Role */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.jobTitle}</span>
                </TableCell>

                {/* 6. Due Date */}
                <TableCell>
                  <span className="bezent-table-meta-title">{item.dueDate}</span>
                </TableCell>

                {/* 7. Score */}
                <TableCell>
                  {item.score !== undefined ? (
                    <span className="bezent-table-meta-title">
                      {item.score} / {item.maxScore}
                    </span>
                  ) : item.status === 'submitted' || item.status === 'under_review' ? (
                    <Badge variant="warning" size="sm">
                      Awaiting Grading
                    </Badge>
                  ) : (
                    <span className="bezent-table-meta-dim">—</span>
                  )}
                </TableCell>

                {/* 8. Status */}
                <TableCell>{formatAssessmentStatusBadge(item.status)}</TableCell>

                {/* 9. Actions */}
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <Inline gap="xs" align="center" justify="end">
                    {(item.status === 'submitted' || item.status === 'under_review') &&
                      onGradeAssessment && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            onGradeAssessment(item);
                          }}
                        >
                          Grade
                        </Button>
                      )}
                    <button
                      type="button"
                      className="bezent-table-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAssessment(item);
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
