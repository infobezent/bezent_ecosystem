import { leaveService, type LeaveService } from './leave.service.js';
import { leaveOperationsService, type LeaveOperationsService } from './leaveOperations.service.js';
import { EssLeaveRepository } from '../repository/essLeave.repository.js';
import {
  essNotificationRepository,
  type EssNotificationWriter,
} from '../../ess/shared/essNotification.repository.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError } from '../../../../app/errors/AppError.js';
import type { ApplyLeaveInput } from '../types/leave.types.js';
import type {
  EssLeaveTransactionItem,
  EssLeaveTransactionsQuery,
  EssLeaveTransactionsResult,
} from '../types/essLeave.types.js';

/**
 * Employee Self-Service for the Leave module: the signed-in employee's leave
 * workspace, applications, cancellations, balance ledger and the leave
 * approvals assigned to them.
 */
export class EssLeaveService {
  constructor(
    private readonly repo: EssLeaveRepository = new EssLeaveRepository(),
    private readonly leave: Pick<
      LeaveService,
      | 'getWorkspace'
      | 'applyLeave'
      | 'previewLeave'
      | 'cancelLeave'
      | 'getApprovalQueue'
      | 'decideApproval'
    > = leaveService,
    private readonly notifications: EssNotificationWriter = essNotificationRepository,
    private readonly operations: Pick<
      LeaveOperationsService,
      'getCalendar'
    > = leaveOperationsService,
  ) {}

  async getLeaveWorkspace(ctx: EmployeeContext) {
    return this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id);
  }

  /**
   * Who is out across the signed-in employee's reporting line (direct and indirect reports).
   * Employees with no reports get an empty calendar. Each leave type's team-calendar setting
   * decides whether colleagues see the type, a plain "Leave", or nothing.
   */
  async getTeamCalendar(
    ctx: EmployeeContext,
    query: Record<string, unknown> = {},
    userId = 'system',
  ) {
    return this.operations.getCalendar(
      ctx.tenantId,
      ctx.companyId,
      {
        userId,
        scope: { kind: 'team', managerEmployeeId: ctx.id },
        isHrOverride: false,
        canBackdateOverride: false,
        canPayrollOverride: false,
      },
      query,
    );
  }

  async getLeaveTransactions(
    ctx: EmployeeContext,
    query: EssLeaveTransactionsQuery = {},
  ): Promise<EssLeaveTransactionsResult> {
    const [raw, workspace] = await Promise.all([
      this.repo.getRawLeaveTransactions(ctx.tenantId, ctx.companyId, ctx.id),
      this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id),
    ]);

    const { balances, rows } = raw;

    const LEDGER_SIGN: Record<string, number> = {
      opening: 1,
      accrual: 1,
      carry_forward_in: 1,
      carry_forward_out: -1,
      usage_reserve: -1,
      usage_release: 1,
      usage_confirm: 0,
      usage_reversal: 1,
      adjustment: 1,
      lapse: -1,
      encashment: -1,
      manual_credit: 1,
      manual_debit: -1,
      forfeit: -1,
      reversal: 1,
    };

    const running = new Map<string, number>();
    for (const b of balances) {
      const totalDays = Number(b.totalDays || 0);
      const usedDays = Number(b.usedDays || 0);
      const pendingDays = Number(b.pendingDays || 0);
      const currentAvailable = Math.round((totalDays - usedDays - pendingDays) * 100) / 100;
      const ledgerTotal = rows
        .filter((r) => r.balanceId === b.id)
        .reduce(
          (sum, r) => sum + Math.round(Number(r.days) * (LEDGER_SIGN[r.txnType] ?? 1) * 100) / 100,
          0,
        );
      running.set(b.id, Math.round((currentAvailable - ledgerTotal) * 100) / 100);
    }

    const enrichedItems: EssLeaveTransactionItem[] = rows.map((r) => {
      const rawDays = Number(r.days);
      const effect = Math.round(rawDays * (LEDGER_SIGN[r.txnType] ?? 1) * 100) / 100;
      const runningAvail = Math.round(((running.get(r.balanceId) ?? 0) + effect) * 100) / 100;
      running.set(r.balanceId, runningAvail);

      const meta = this.formatTransactionDescription(
        r.txnType,
        r.leaveTypeName,
        rawDays,
        r.reason,
        r.referenceType,
      );

      const createdBy =
        r.actorFirstName || r.actorLastName
          ? `${r.actorFirstName || ''} ${r.actorLastName || ''}`.trim()
          : r.createdByUserId === 'system'
            ? 'System'
            : 'HR';

      const txnDateStr = r.createdAt
        ? new Date(r.createdAt).toISOString().slice(0, 10)
        : r.cycleStartDate;

      return {
        id: r.id,
        balanceId: r.balanceId,
        leaveTypeId: r.leaveTypeId,
        leaveTypeName: r.leaveTypeName,
        leaveTypeCode: r.leaveTypeCode,
        colorToken: r.colorToken,
        cycleStartDate: r.cycleStartDate,
        txnType: r.txnType,
        direction: meta.direction,
        days: rawDays,
        credit: meta.credit,
        debit: meta.debit,
        runningBalance: runningAvail,
        transactionDate: txnDateStr,
        effectiveDate: r.cycleStartDate,
        description: meta.description,
        referenceType: r.referenceType,
        referenceId: r.referenceId,
        reason: r.reason,
        createdBy,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    // Order descending by transaction time, tie-breaking by id
    enrichedItems.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return b.id.localeCompare(a.id);
    });

    // Filter
    let filtered = enrichedItems;
    if (query.leaveTypeId && query.leaveTypeId.trim() && query.leaveTypeId !== 'all') {
      filtered = filtered.filter((item) => item.leaveTypeId === query.leaveTypeId?.trim());
    }
    if (query.txnType && query.txnType.trim() && query.txnType !== 'all') {
      filtered = filtered.filter((item) => item.txnType === query.txnType?.trim());
    }
    if (query.direction && query.direction !== 'all') {
      filtered = filtered.filter((item) => item.direction === query.direction);
    }
    if (query.startDate && query.startDate.trim()) {
      filtered = filtered.filter((item) => item.transactionDate >= query.startDate!.trim());
    }
    if (query.endDate && query.endDate.trim()) {
      filtered = filtered.filter((item) => item.transactionDate <= query.endDate!.trim());
    }

    const total = filtered.length;
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const page = Math.max(1, Number(query.page) || 1);
    const offset = query.offset !== undefined ? Number(query.offset) : (page - 1) * limit;
    const pagedItems = filtered.slice(offset, offset + limit);
    const pages = Math.ceil(total / limit) || 1;

    return {
      items: pagedItems,
      pagination: {
        total,
        limit,
        offset,
        page,
        pages,
      },
      balances: workspace.balances,
    };
  }

  private formatTransactionDescription(
    txnType: string,
    leaveTypeName: string,
    days: number,
    reason?: string | null,
    _referenceType?: string | null,
  ): { description: string; direction: 'credit' | 'debit'; credit: number; debit: number } {
    const absDays = Math.abs(days);
    const dayStr = `${absDays} day${absDays === 1 ? '' : 's'}`;

    switch (txnType) {
      case 'opening':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `${leaveTypeName} opening entitlement credited`,
        };
      case 'accrual':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `${leaveTypeName} accrual credited (${reason})`
            : `${leaveTypeName} accrual credited`,
        };
      case 'carry_forward_in':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `Carry-forward balance from previous cycle credited (${dayStr})`,
        };
      case 'usage_reserve':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason
            ? `Leave requested (${dayStr} reserved) - ${reason}`
            : `Leave requested (${dayStr} reserved pending approval)`,
        };
      case 'usage_confirm':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Leave request approved (${dayStr} deducted)`,
        };
      case 'usage_release':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `Leave reservation released (${dayStr} restored) - ${reason}`
            : `Leave reservation released (${dayStr} restored)`,
        };
      case 'usage_reversal':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `Approved leave cancelled (${dayStr} restored to balance)`,
        };
      case 'adjustment':
        if (days >= 0) {
          return {
            direction: 'credit',
            credit: absDays,
            debit: 0,
            description: reason
              ? `HR balance adjustment credited (${reason})`
              : `HR balance adjustment credited (${dayStr})`,
          };
        } else {
          return {
            direction: 'debit',
            credit: 0,
            debit: absDays,
            description: reason
              ? `HR balance adjustment debited (${reason})`
              : `HR balance adjustment debited (${dayStr})`,
          };
        }
      case 'lapse':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Unused leave lapsed/expired at cycle close (${dayStr})`,
        };
      case 'encashment':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Leave encashment payout deducted (${dayStr})`,
        };
      case 'manual_credit':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `Manual leave balance credit (${reason})`
            : `Manual leave balance credit (${dayStr})`,
        };
      case 'manual_debit':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason
            ? `Manual leave balance debit (${reason})`
            : `Manual leave balance debit (${dayStr})`,
        };
      case 'carry_forward_out':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Carry-forward balance transferred out (${dayStr})`,
        };
      case 'forfeit':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason ? `Leave forfeited (${reason})` : `Leave forfeited (${dayStr})`,
        };
      case 'reversal':
        if (days >= 0) {
          return {
            direction: 'credit',
            credit: absDays,
            debit: 0,
            description: reason
              ? `Leave transaction reversed (${reason})`
              : `Leave transaction reversed (${dayStr} restored)`,
          };
        } else {
          return {
            direction: 'debit',
            credit: 0,
            debit: absDays,
            description: reason
              ? `Leave transaction reversed (${reason})`
              : `Leave transaction reversed (${dayStr} deducted)`,
          };
        }
      default:
        return {
          direction: days >= 0 ? 'credit' : 'debit',
          credit: days >= 0 ? absDays : 0,
          debit: days < 0 ? absDays : 0,
          description: reason || `${leaveTypeName} balance transaction (${dayStr})`,
        };
    }
  }

  /** Leave approvals assigned to this employee (as manager, department head or role holder). */
  async getLeaveApprovals(ctx: EmployeeContext, userId: string | undefined) {
    if (!userId) return [];
    return this.leave.getApprovalQueue(ctx.tenantId, ctx.companyId, userId, false, 'mine');
  }

  async decideLeaveApproval(
    ctx: EmployeeContext,
    userId: string | undefined,
    approvalId: string,
    decision: 'approved' | 'rejected',
    comment: unknown,
  ) {
    if (!userId) throw new BadRequestError('A signed-in user is required to decide approvals.');
    return this.leave.decideApproval(
      ctx.tenantId,
      ctx.companyId,
      userId,
      false,
      approvalId,
      decision,
      comment,
    );
  }

  async previewLeave(ctx: EmployeeContext, input: ApplyLeaveInput, actorUserId?: string) {
    return this.leave.previewLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      actorUserId || ctx.id,
      input,
    );
  }

  async applyLeave(ctx: EmployeeContext, input: ApplyLeaveInput, actorUserId?: string) {
    const request = await this.leave.applyLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      actorUserId || ctx.id,
      input,
    );
    const totalDays = Number(request.totalDays);

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Leave Application Submitted',
      message: `Your leave application for ${totalDays} day(s) has been submitted.`,
      type: 'info',
      link: '/ess/leave',
    });

    return request;
  }

  async cancelLeave(ctx: EmployeeContext, leaveId: string, actorUserId?: string) {
    const updated = await this.leave.cancelLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      leaveId,
      actorUserId || ctx.id,
    );
    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title:
        updated.status === 'cancellation_pending'
          ? 'Leave Cancellation Requested'
          : 'Leave Request Cancelled',
      message:
        updated.status === 'cancellation_pending'
          ? `Your cancellation for ${updated.startDate} is waiting for approval. The leave stays booked until then.`
          : `Your leave request for ${updated.startDate} has been cancelled.`,
      type: 'info',
      link: '/ess/leave',
    });
    return updated;
  }
}
