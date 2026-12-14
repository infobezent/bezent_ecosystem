import type { LeaveBalanceSummary } from './leave.types.js';

/** Employee Self-Service types of the Leave module (served under /api/v1/ess/leave). */

/** Leave balances come from the leave domain's workspace. */
export type EssLeaveBalanceItem = LeaveBalanceSummary;

export interface EssLeaveTransactionItem {
  id: string;
  balanceId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  colorToken?: string;
  cycleStartDate: string;
  txnType: string;
  direction: 'credit' | 'debit';
  days: number;
  credit: number;
  debit: number;
  runningBalance: number;
  transactionDate: string;
  effectiveDate: string;
  description: string;
  referenceType?: string | null;
  referenceId?: string | null;
  reason?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface EssLeaveTransactionsQuery {
  page?: number | string;
  limit?: number | string;
  offset?: number | string;
  leaveTypeId?: string;
  txnType?: string;
  direction?: 'credit' | 'debit' | 'all';
  startDate?: string;
  endDate?: string;
}

export interface EssLeaveTransactionsResult {
  items: EssLeaveTransactionItem[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    page: number;
    pages: number;
  };
  balances: EssLeaveBalanceItem[];
}
