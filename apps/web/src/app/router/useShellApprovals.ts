import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ApprovalItem } from '../../platform/approvals';
import {
  essLeaveApi,
  type EssLeaveApprovalItem,
} from '../../applications/hrms/ess/api/essLeaveApi';

const REFRESH_MS = 60_000;

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function toApprovalItem(a: EssLeaveApprovalItem, now = Date.now()): ApprovalItem {
  const overdue = a.slaDueAt !== null && new Date(a.slaDueAt).getTime() < now;
  const dates =
    a.startDate === a.endDate ? day(a.startDate) : `${day(a.startDate)} – ${day(a.endDate)}`;
  return {
    id: a.approvalId,
    requester: a.employeeName,
    requestType: a.purpose === 'cancellation' ? 'Leave Cancellation' : `${a.leaveTypeName} Request`,
    icon: 'leave',
    summary: `${a.totalDays} ${a.totalDays === 1 ? 'day' : 'days'} • ${dates}`,
    submitted: overdue ? 'Overdue' : 'Awaiting decision',
    priority: overdue ? 'Urgent' : 'Normal',
    status: 'Pending',
  };
}

/** Leave approvals waiting for the signed-in person, for the header Approvals drawer. */
export function useShellApprovals(): ApprovalItem[] {
  const [raw, setRaw] = useState<EssLeaveApprovalItem[]>([]);

  const load = useCallback(async () => {
    try {
      setRaw(await essLeaveApi.getLeaveApprovals());
    } catch {
      // People without an employee record, or without approvals, simply see none.
      setRaw([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  return useMemo(() => raw.map((a) => toApprovalItem(a)), [raw]);
}
