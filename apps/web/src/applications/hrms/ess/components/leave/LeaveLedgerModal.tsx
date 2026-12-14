import type { BalancePrecision } from '../../../settings/leave/types/settings.types';
import { formatBalance } from '../../../leave/components/leaveDisplay';
import {
  Badge,
  Button,
  EmptyState,
  LoadingState,
  Modal,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../../design-system/components';
import type { EssLeaveTransactionItem } from '../../api/essLeaveApi';
import { formatShortDate } from './leaveUtils';

export interface LeaveLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: EssLeaveTransactionItem[];
  loading: boolean;
  precision?: BalancePrecision;
}

/**
 * Secondary modal displaying the employee's leave balance ledger transactions.
 */
export function LeaveLedgerModal({
  isOpen,
  onClose,
  transactions,
  loading,
  precision,
}: LeaveLedgerModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="Leave Balance Ledger"
      description="Detailed credit and debit history for your leave accounts."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <LoadingState label="Loading ledger transactions..." />
      ) : transactions.length === 0 ? (
        <EmptyState
          title="No ledger entries yet"
          description="Accruals, deductions, and adjustments will appear here."
        />
      ) : (
        <Table hoverable>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Date</TableHeaderCell>
              <TableHeaderCell>Leave Type</TableHeaderCell>
              <TableHeaderCell>Description</TableHeaderCell>
              <TableHeaderCell align="right">Change</TableHeaderCell>
              <TableHeaderCell align="right">Balance</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {transactions.map((txn) => (
              <TableRow key={txn.id}>
                <TableCell>{formatShortDate(txn.transactionDate.slice(0, 10))}</TableCell>
                <TableCell>{txn.leaveTypeName}</TableCell>
                <TableCell>{txn.description}</TableCell>
                <TableCell align="right">
                  <Badge variant={txn.direction === 'credit' ? 'success' : 'warning'}>
                    {txn.direction === 'credit' ? `+${txn.days}` : `-${txn.days}`}
                  </Badge>
                </TableCell>
                <TableCell align="right">{formatBalance(txn.runningBalance, precision)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Modal>
  );
}
