import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Inline,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
} from '../../../../design-system/components';
import type { EmployeeActionListItem } from '../../employee-administration/api/employeeAdministrationApi';
import {
  ACTION_STATUS_LABELS,
  actionStatusVariant,
  actionTypeLabel,
  summarizeChange,
} from '../../employee-administration/model/actionCatalog';
import { formatDate } from '../model/employeeModel';

export interface EmploymentHistoryProps {
  status: 'loading' | 'error' | 'ready';
  actions: EmployeeActionListItem[];
  error?: string | null;
  hasMore?: boolean;
  loadingMore?: boolean;
  onRetry: () => void;
  onLoadMore?: () => void;
  /** Opens the existing Employee Administration Action Detail. */
  onOpenAction: (actionId: string) => void;
}

/**
 * Read-only employment history of one employee, sourced from the persisted
 * Employee Administration actions. Actions themselves are managed in
 * Employee Administration.
 */
export function EmploymentHistory({
  status,
  actions,
  error,
  hasMore = false,
  loadingMore = false,
  onRetry,
  onLoadMore,
  onOpenAction,
}: EmploymentHistoryProps) {
  if (status === 'loading') {
    return (
      <Table hoverable aria-label="Employment history">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Action</TableHeaderCell>
            <TableHeaderCell>Previous → New</TableHeaderCell>
            <TableHeaderCell>Effective Date</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell>Updated</TableHeaderCell>
            <TableHeaderCell>Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableSkeleton rows={4} columns={6} label="Loading employment history…" />
      </Table>
    );
  }

  if (status === 'error') {
    return (
      <Stack gap="sm" align="start">
        <Alert variant="error" title="Employment history could not be loaded">
          {error ?? 'An unexpected error occurred.'}
        </Alert>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </Stack>
    );
  }

  if (actions.length === 0) {
    return (
      <EmptyState
        size="compact"
        variant="employees"
        title="No employment activity yet"
        description="Job changes, confirmations, transfers, status changes and separations recorded in Employee Administration will appear here."
      />
    );
  }

  return (
    <Stack gap="md">
      <Table hoverable aria-label="Employment history">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Action</TableHeaderCell>
            <TableHeaderCell>Previous → New</TableHeaderCell>
            <TableHeaderCell>Effective Date</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell>Updated</TableHeaderCell>
            <TableHeaderCell>Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {actions.map((action) => (
            <TableRow key={action.id}>
              <TableCell>
                <Button variant="text" size="sm" onClick={() => onOpenAction(action.id)}>
                  {actionTypeLabel(action.actionType)}
                </Button>
              </TableCell>
              <TableCell>{summarizeChange(action.changes)}</TableCell>
              <TableCell>{formatDate(action.effectiveDate)}</TableCell>
              <TableCell>
                <Badge variant={actionStatusVariant(action.status)} size="sm">
                  {ACTION_STATUS_LABELS[action.status]}
                </Badge>
              </TableCell>
              <TableCell>{formatDate(action.appliedAt ?? action.updatedAt)}</TableCell>
              <TableCell>
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => onOpenAction(action.id)}
                  aria-label={`View ${actionTypeLabel(action.actionType)}`}
                >
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {hasMore && onLoadMore && (
        <Inline justify="center">
          <Button variant="outline" size="sm" loading={loadingMore} onClick={onLoadMore}>
            Load More History
          </Button>
        </Inline>
      )}
    </Stack>
  );
}
