import { essRequest } from './essApi';
import type { TeamCalendar } from '../../leave/types/leaveOperations.types';
import type { BalancePrecision } from '../../settings/leave/types/settings.types';

/**
 * ESS client of the Leave module: the employee's leave workspace, applications,
 * balance ledger and assigned leave approvals (/api/v1/ess/leave*).
 */

/** A leave type the employee can apply for, with its balance in the current leave cycle. */
export interface EssLeaveBalanceItem {
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  colorToken: string;
  isTracked: boolean;
  allowHalfDay: boolean;
  instructions: string | null;
  cycleStartDate: string;
  cycleEndDate: string;
  /** null when the type is not tracked (unlimited). */
  totalDays: number | null;
  usedDays: number;
  pendingDays: number;
  availableDays: number | null;
}

export type EssHalfDaySession = 'first_half' | 'second_half';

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

export interface EssLeaveTransactionsResponse {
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

/** A leave approval step assigned to the signed-in employee. */
export interface EssLeaveForecast {
  date: string;
  cycleEnd: string;
  lines: Array<{
    leaveTypeId: string;
    leaveTypeName: string;
    leaveTypeCode: string;
    availableToday: number;
    accruing: number;
    projected: number;
  }>;
}

export interface EssLeaveDelegation {
  id: string;
  startDate: string;
  endDate: string;
  direction: 'given' | 'received';
  delegatorName: string;
  delegateName: string;
}

export interface EssLeaveApprovalItem {
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  teamOnLeave?: import('../../leave/types/leaveOperations.types').TeamMemberOnLeave[];
  approvalId: string;
  requestId: string;
  level: number;
  purpose: 'approval' | 'cancellation';
  slaDueAt: string | null;
  employeeName: string;
  employeeNumber: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  session: string | null;
  reason: string;
}

export interface EssLeaveAttachmentInput {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface EssLeaveRequest {
  id: string;
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  colorToken: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  session: EssHalfDaySession | null;
  reason: string;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  attachmentUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'cancellation_pending';
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the server would charge for the chosen dates. */
export interface EssLeavePreview {
  totalDays: number;
  isTracked: boolean;
  availableDays: number | null;
  negativeAllowance: number;
  documentRequired: boolean;
  payrollImpact?: 'paid' | 'unpaid' | 'partly_paid';
  warnings: string[];
}

/** Sent on `window` when leave was requested outside the Leave page, so an open page reloads. */
export const ESS_LEAVE_CHANGED_EVENT = 'bezent:ess-leave-changed';

export const essLeaveApi = {
  /** Who is out across the signed-in manager's reporting line, for a date range. */
  getTeamCalendar: (from: string, to: string) =>
    essRequest<TeamCalendar>(`/leave/team-calendar?from=${from}&to=${to}`),

  // Leave
  getLeave: () =>
    essRequest<{
      policy: { id: string; name: string } | null;
      cycle: { start: string; end: string; label: string };
      balances: EssLeaveBalanceItem[];
      balancePrecision?: BalancePrecision;
      requests: EssLeaveRequest[];
      holidays: Array<{ name: string; date: string; dayOfWeek: string; type: string }>;
      workingDays?: string[];
      holidayCalendarMissing: boolean;
      optionalHolidayQuota: number;
    }>('/leave'),
  getForecast: (date: string) => essRequest<EssLeaveForecast>(`/leave/forecast?date=${date}`),
  getCalendarSubscription: () => essRequest<{ path: string }>('/leave/calendar-subscription'),
  listDelegations: () => essRequest<EssLeaveDelegation[]>('/leave/delegations'),
  listDelegationColleagues: () =>
    essRequest<Array<{ id: string; name: string }>>('/leave/delegations/colleagues'),
  createDelegation: (dto: { delegateEmployeeId: string; startDate: string; endDate: string }) =>
    essRequest<{ id: string }>('/leave/delegations', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),
  revokeDelegation: (id: string) =>
    essRequest<{ id: string }>(`/leave/delegations/${id}/revoke`, { method: 'POST' }),
  getLeaveApprovals: () => essRequest<EssLeaveApprovalItem[]>('/leave/approvals'),
  approveLeave: (approvalId: string, comment?: string) =>
    essRequest<{ status: string }>(`/leave/approvals/${approvalId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),
  rejectLeave: (approvalId: string, comment: string) =>
    essRequest<{ status: string }>(`/leave/approvals/${approvalId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),
  previewLeave: (payload: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    session?: EssHalfDaySession | null;
  }) =>
    essRequest<EssLeavePreview>('/leave/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  applyLeave: (payload: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
    session?: EssHalfDaySession | null;
    attachment?: EssLeaveAttachmentInput | null;
  }) =>
    essRequest<{ id: string; totalDays: string; status?: EssLeaveRequest['status'] }>(
      '/leave/apply',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  cancelLeave: (id: string) =>
    essRequest<{ id: string; status: string }>(`/leave/${id}/cancel`, { method: 'POST' }),
  getLeaveTransactions: (params?: {
    leaveTypeId?: string;
    txnType?: string;
    direction?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.leaveTypeId && params.leaveTypeId !== 'all')
      q.set('leaveTypeId', params.leaveTypeId);
    if (params?.txnType && params.txnType !== 'all') q.set('txnType', params.txnType);
    if (params?.direction && params.direction !== 'all') q.set('direction', params.direction);
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset !== undefined) q.set('offset', String(params.offset));
    const qs = q.toString();
    return essRequest<EssLeaveTransactionsResponse>(`/leave/transactions${qs ? `?${qs}` : ''}`);
  },
};
