import { formatBalance } from '../../leave/components/leaveDisplay';
import { TeamClashNote } from '../../leave/components/TeamClashNote';
import { AttachmentLink } from '../../leave/components/AttachmentLink';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  LoadingState,
  Modal,
  Page,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import {
  ESS_LEAVE_CHANGED_EVENT,
  essLeaveApi,
  type EssLeaveApprovalItem,
  type EssLeaveRequest,
  type EssLeaveTransactionItem,
} from '../api/essLeaveApi';
import { LeaveForecastCard } from '../components/leave/LeaveForecastCard';
import { LongWeekendCard } from '../components/leave/LongWeekendCard';
import { CalendarSyncButton } from '../components/leave/CalendarSyncButton';
import { buildIcs } from '../components/leave/leaveIcs';
import { LeaveDelegationCard } from '../components/leave/LeaveDelegationCard';
import { useSearchParams } from 'react-router-dom';
import { ApplyLeaveDrawer } from '../components/leave/ApplyLeaveDrawer';
import { LeaveBalancesCard } from '../components/leave/LeaveBalancesCard';
import { EssLeaveViewSwitch } from '../components/leave/EssLeaveViewSwitch';
import { LeaveDetailsModal } from '../components/leave/LeaveDetailsModal';
import { LeaveKpiStrip } from '../components/leave/LeaveKpiStrip';
import { LeaveLedgerModal } from '../components/leave/LeaveLedgerModal';
import { MyLeaveRequestsSection } from '../components/leave/MyLeaveRequestsSection';
import { UpcomingLeavesCard } from '../components/leave/UpcomingLeavesCard';
import {
  countLeaveTaken,
  formatRangeLabel,
  todayIsoDate,
  type LeaveWorkspace,
} from '../components/leave/leaveUtils';

export interface EssLeavePageProps {
  initialWorkspace?: LeaveWorkspace | null;
  initialLoading?: boolean;
  initialApprovals?: EssLeaveApprovalItem[];
  initialTransactions?: EssLeaveTransactionItem[];
  initialActiveTab?: 'requests' | 'ledger';
}

export function EssLeavePage({
  initialWorkspace,
  initialLoading,
  initialApprovals,
  initialTransactions,
}: EssLeavePageProps = {}) {
  const toast = useToast();
  const [workspace, setWorkspace] = useState<LeaveWorkspace | null>(initialWorkspace ?? null);
  const [loading, setLoading] = useState(
    initialLoading !== undefined ? initialLoading : initialWorkspace === undefined,
  );
  const [error, setError] = useState<string | null>(null);

  // Team Approvals (shown only when employee is an assigned approver)
  const [approvals, setApprovals] = useState<EssLeaveApprovalItem[]>(initialApprovals ?? []);
  const [rejectTarget, setRejectTarget] = useState<EssLeaveApprovalItem | null>(null);
  const [rejectComment, setRejectComment] = useState('');
  const [decisionLoadingId, setDecisionLoadingId] = useState<string | null>(null);

  // Drawers & Modals
  const [applyOpen, setApplyOpen] = useState(false);
  // The assistant can link here with dates prefilled; it only opens the form.
  const [searchParams, setSearchParams] = useSearchParams();
  const [draftDates, setDraftDates] = useState<{
    from: string | null;
    to: string | null;
    type: string | null;
  } | null>(null);
  // Watches the URL, not just the first load: the assistant may link here while the page is open.
  useEffect(() => {
    if (searchParams.get('apply') !== '1') return;
    const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    setDraftDates({
      from: ok(searchParams.get('from')),
      to: ok(searchParams.get('to')),
      type: (searchParams.get('type') ?? '').replace(/[^a-z ]/gi, '').slice(0, 30) || null,
    });
    setApplyOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [selectedRequest, setSelectedRequest] = useState<EssLeaveRequest | null>(null);
  const [confirmCancelRequest, setConfirmCancelRequest] = useState<EssLeaveRequest | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Ledger Modal
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [transactions, setTransactions] = useState<EssLeaveTransactionItem[]>(
    initialTransactions ?? [],
  );
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leaveData, approvalData] = await Promise.all([
        essLeaveApi.getLeave(),
        essLeaveApi.getLeaveApprovals().catch(() => {
          toast.danger('Team approvals could not be loaded. Reload to try again.');
          return [] as EssLeaveApprovalItem[];
        }),
      ]);
      setWorkspace(leaveData);
      setApprovals(approvalData);
      // The ledger is re-read the next time it is opened.
      setTransactions(initialTransactions ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load leave workspace');
    } finally {
      setLoading(false);
    }
  }, [toast, initialTransactions]);

  useEffect(() => {
    if (initialWorkspace === undefined) {
      void load();
    }
  }, [load, initialWorkspace]);

  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(ESS_LEAVE_CHANGED_EVENT, reload);
    return () => window.removeEventListener(ESS_LEAVE_CHANGED_EVENT, reload);
  }, [load]);

  const handleOpenLedger = async () => {
    setLedgerOpen(true);
    if (initialTransactions !== undefined || transactions.length > 0) return;
    setLedgerLoading(true);
    try {
      const res = await essLeaveApi.getLeaveTransactions({ limit: 50 });
      setTransactions(res.items);
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to load leave ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleApprove = async (item: EssLeaveApprovalItem) => {
    setDecisionLoadingId(item.approvalId);
    try {
      await essLeaveApi.approveLeave(item.approvalId);
      toast.success(
        item.purpose === 'cancellation'
          ? `Approved ${item.employeeName}'s cancellation.`
          : `Approved ${item.employeeName}'s leave request.`,
      );
      await load();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to approve leave');
    } finally {
      setDecisionLoadingId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget || !rejectComment.trim()) return;
    setDecisionLoadingId(rejectTarget.approvalId);
    try {
      await essLeaveApi.rejectLeave(rejectTarget.approvalId, rejectComment.trim());
      toast.success(
        rejectTarget.purpose === 'cancellation'
          ? `Rejected the cancellation. ${rejectTarget.employeeName}'s leave stays booked.`
          : `Rejected ${rejectTarget.employeeName}'s leave request.`,
      );
      setRejectTarget(null);
      setRejectComment('');
      await load();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to reject leave');
    } finally {
      setDecisionLoadingId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!confirmCancelRequest) return;
    setCancellingId(confirmCancelRequest.id);
    try {
      const result = await essLeaveApi.cancelLeave(confirmCancelRequest.id);
      toast.success(
        result?.status === 'cancellation_pending'
          ? 'Cancellation sent for approval. The leave stays booked until then.'
          : 'Leave request cancelled successfully.',
      );
      setConfirmCancelRequest(null);
      await load();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to cancel leave');
    } finally {
      setCancellingId(null);
    }
  };

  const kpis = useMemo(() => {
    const balances = workspace?.balances ?? [];
    const requests = workspace?.requests ?? [];

    const availableBalance = Number(
      balances
        .filter((b) => b.isTracked && b.availableDays !== null)
        .reduce((sum, b) => sum + (b.availableDays ?? 0), 0)
        .toFixed(1),
    );

    const pendingRequests = requests.filter((r) => r.status === 'pending').length;

    const approved = requests.filter(
      (r) =>
        (r.status === 'approved' || r.status === 'cancellation_pending') &&
        (!workspace?.cycle ||
          (r.startDate >= workspace.cycle.start && r.startDate <= workspace.cycle.end)),
    );

    return {
      availableBalance,
      leaveTaken: countLeaveTaken(
        balances,
        approved,
        todayIsoDate(),
        workspace?.holidays,
        workspace?.workingDays,
      ),
      pendingRequests,
      approvedLeaves: approved.length,
    };
  }, [workspace]);

  if (loading) {
    return <LoadingState label="Loading leave workspace..." />;
  }

  if (error) {
    return (
      <Page>
        <Alert variant="error" title="Error loading leave data">
          {error}
        </Alert>
      </Page>
    );
  }

  if (!workspace) {
    return (
      <Page>
        <EmptyState
          title="Leave workspace unavailable"
          description="Unable to load your leave balances and requests right now."
        />
      </Page>
    );
  }

  const downloadCalendar = () => {
    const events = [
      ...workspace.requests
        .filter((r) => r.status === 'approved' || r.status === 'cancellation_pending')
        .map((r) => ({
          uid: r.id,
          title: r.leaveTypeName,
          startDate: r.startDate,
          endDate: r.endDate,
        })),
      ...workspace.holidays.map((h) => ({
        uid: `holiday-${h.date}`,
        title: h.name,
        startDate: h.date,
        endDate: h.date,
      })),
    ];
    const url = URL.createObjectURL(new Blob([buildIcs(events)], { type: 'text/calendar' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'my-leave.ics';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Page>
      <div className="ess-leave-page">
        {/* ── Page Header ── */}
        <header className="ess-leave-header">
          <div className="ess-leave-header-text">
            <h1 className="ess-leave-title">My Leave</h1>
          </div>

          <div className="ess-leave-header-actions">
            <EssLeaveViewSwitch active="my" />

            {workspace.cycle?.label && (
              <span className="ess-leave-cycle-pill">{workspace.cycle.label}</span>
            )}

            <Button
              id="apply-leave-btn"
              variant="primary"
              onClick={() => setApplyOpen(true)}
              disabled={workspace.balances.length === 0}
            >
              <BezentIcon name="plus" size={16} />
              Apply Leave
            </Button>
            <Button variant="secondary" onClick={downloadCalendar}>
              Add to calendar
            </Button>
            <CalendarSyncButton />
          </div>
        </header>

        {/* ── Policy / Calendar Warnings ── */}
        {!workspace.policy && (
          <Alert variant="warning" title="No leave policy assigned">
            Your profile does not have an active leave policy yet. Contact HR to enable leave
            applications.
          </Alert>
        )}

        {workspace.holidayCalendarMissing && (
          <Alert variant="info" title="Holiday calendar not published">
            No company holiday calendar has been published for the current cycle.
          </Alert>
        )}

        {/* ── KPI Overview: 4 Compact Indicators ── */}
        <LeaveKpiStrip
          availableBalance={
            workspace.balancePrecision
              ? formatBalance(kpis.availableBalance, workspace.balancePrecision)
              : kpis.availableBalance
          }
          leaveTaken={kpis.leaveTaken}
          pendingRequests={kpis.pendingRequests}
          approvedLeaves={kpis.approvedLeaves}
        />

        <LeaveForecastCard cycleEnd={workspace.cycle?.end} />
        <LongWeekendCard
          holidays={workspace.holidays}
          workingDays={workspace.workingDays}
          cycleEnd={workspace.cycle?.end}
        />
        <LeaveDelegationCard />

        {/* ── Team Approvals (Conditional for Approvers) ── */}
        {approvals.length > 0 && (
          <Card padding="lg" className="ess-leave-section-card">
            <div className="ess-leave-section-head">
              <div>
                <h2 className="ess-leave-section-title">Team Approvals</h2>
              </div>
              <Badge variant="warning">{approvals.length} Pending</Badge>
            </div>

            <Table hoverable>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Employee</TableHeaderCell>
                  <TableHeaderCell>Leave Type</TableHeaderCell>
                  <TableHeaderCell>Dates</TableHeaderCell>
                  <TableHeaderCell>Duration</TableHeaderCell>
                  <TableHeaderCell>Reason</TableHeaderCell>
                  <TableHeaderCell align="right">Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {approvals.map((item) => (
                  <TableRow key={item.approvalId}>
                    <TableCell>
                      <strong>{item.employeeName}</strong>
                    </TableCell>
                    <TableCell>
                      {item.leaveTypeName}{' '}
                      {item.purpose === 'cancellation' && (
                        <Badge variant="warning">Cancellation request</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {formatRangeLabel(item.startDate, item.endDate)}
                      <TeamClashNote members={item.teamOnLeave} />
                    </TableCell>
                    <TableCell>{item.totalDays} day(s)</TableCell>
                    <TableCell>
                      {item.reason}
                      <AttachmentLink url={item.attachmentUrl} name={item.attachmentName} />
                    </TableCell>
                    <TableCell align="right">
                      <Inline gap="xs" justify="end">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={decisionLoadingId === item.approvalId}
                          onClick={() => handleApprove(item)}
                        >
                          {item.purpose === 'cancellation' ? 'Approve cancellation' : 'Approve'}
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={decisionLoadingId === item.approvalId}
                          onClick={() => setRejectTarget(item)}
                        >
                          {item.purpose === 'cancellation' ? 'Keep leave' : 'Reject'}
                        </Button>
                      </Inline>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}

        {/* ── Two-Column Main Content: Leave Balances & Upcoming Leaves ── */}
        <div className="ess-leave-main-grid">
          <LeaveBalancesCard
            balances={workspace.balances}
            precision={workspace.balancePrecision}
            onOpenLedger={handleOpenLedger}
          />
          <UpcomingLeavesCard
            requests={workspace.requests}
            onSelectRequest={(req) => setSelectedRequest(req)}
          />
        </div>

        {/* ── Bottom Section: My Leave Requests Table ── */}
        <MyLeaveRequestsSection
          requests={workspace.requests}
          cancellingId={cancellingId}
          onViewDetails={(req) => setSelectedRequest(req)}
          onRequestCancel={(req) => setConfirmCancelRequest(req)}
        />
      </div>

      {/* ── Apply Leave Right-Side Drawer ── */}
      <ApplyLeaveDrawer
        isOpen={applyOpen}
        initialDate={draftDates?.from}
        initialEndDate={draftDates?.to}
        initialTypeHint={draftDates?.type}
        onClose={() => {
          setApplyOpen(false);
          setDraftDates(null);
        }}
        cycle={workspace.cycle}
        balances={workspace.balances}
        existingRequests={workspace.requests}
        precision={workspace.balancePrecision}
        holidays={workspace.holidays}
        onSuccess={load}
      />

      {/* ── Request Details Modal ── */}
      <LeaveDetailsModal request={selectedRequest} onClose={() => setSelectedRequest(null)} />

      {/* ── Leave Ledger Modal ── */}
      <LeaveLedgerModal
        isOpen={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        transactions={transactions}
        precision={workspace.balancePrecision}
        loading={ledgerLoading}
      />

      {/* ── Cancel Confirmation Modal ── */}
      {confirmCancelRequest && (
        <Modal
          isOpen={true}
          title="Confirm Leave Cancellation"
          onClose={() => setConfirmCancelRequest(null)}
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setConfirmCancelRequest(null)}>
                Keep Request
              </Button>
              <Button
                variant="danger"
                onClick={handleConfirmCancel}
                loading={cancellingId === confirmCancelRequest.id}
              >
                Yes, Cancel Leave
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            <span>
              Are you sure you want to cancel your{' '}
              <strong>{confirmCancelRequest.leaveTypeName}</strong> request for{' '}
              <strong>
                {formatRangeLabel(confirmCancelRequest.startDate, confirmCancelRequest.endDate)}
              </strong>{' '}
              ({confirmCancelRequest.totalDays} day(s))?
            </span>
            {/* Loss of Pay has no balance to give back. */}
            {workspace?.balances.some(
              (b) => b.leaveTypeCode === confirmCancelRequest.leaveTypeCode && b.isTracked,
            ) && <span>Your leave balance will be restored automatically.</span>}
          </Stack>
        </Modal>
      )}

      {/* ── Reject Team Approval Modal ── */}
      {rejectTarget && (
        <Modal
          isOpen={true}
          title="Reject Leave Request"
          onClose={() => {
            setRejectTarget(null);
            setRejectComment('');
          }}
          footer={
            <Inline gap="sm" justify="end">
              <Button
                variant="secondary"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectComment('');
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleRejectConfirm}
                disabled={!rejectComment.trim()}
                loading={decisionLoadingId === rejectTarget.approvalId}
              >
                Confirm Rejection
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            <span>
              Provide a reason for rejecting <strong>{rejectTarget.employeeName}</strong>&apos;s{' '}
              {rejectTarget.leaveTypeName} request.
            </span>
            <Textarea
              label="Rejection Reason"
              placeholder="Enter reason..."
              value={rejectComment}
              onChange={(e) => setRejectComment(e.target.value)}
            />
          </Stack>
        </Modal>
      )}
    </Page>
  );
}
