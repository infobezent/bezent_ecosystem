import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import {
  employeeLeaveBalances,
  employeeLeaveRequests,
  leaveRequestApprovals,
  leaveEncashmentHandovers,
  leaveTypes,
  type EmployeeLeaveBalance,
} from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { insertLedgerEntry, moveUsage, type Tx } from './leave.repository.js';

/** How much of one leave type may be paid out when the employee leaves. */
export interface ExitEncashRule {
  leaveTypeId: string;
  minBalanceToRetain: number;
  maxEncashableDays: number | null;
  basis: 'basic' | 'gross';
}

export interface ExitSettlementInput {
  tenantId: string;
  companyId: string;
  employeeId: string;
  cycleStart: string;
  /** Requests starting after this date are cancelled with the exit. */
  lastWorkingDate: string;
  /** Days of notice to be covered from Annual Leave. */
  offsetDays: number;
  encashRules: ExitEncashRule[];
  actionId: string;
  actorUserId: string;
}

export interface ExitSettlementResult {
  offsetDays: number;
  encashedDays: number;
  cancelledRequests: number;
}

/** Codes used for annual leave, the type notice periods are offset against. */
export const NOTICE_OFFSET_LEAVE_CODES = ['AL', 'EL', 'PL'];

const halfDown = (n: number) => Math.floor(Math.max(0, n) * 2) / 2;

export class LeaveExitRepository {
  /** Runs inside the separation's transaction, so the exit and the balances move together. */
  async settle(tx: Tx, input: ExitSettlementInput): Promise<ExitSettlementResult> {
    // Leave dated after the last working day will never be taken: give those days back first,
    // so they count as available for the notice offset and encashment below.
    const cancelledRequests = await this.cancelRequestsAfter(tx, input);

    const rows = await tx
      .select({ balance: employeeLeaveBalances, code: leaveTypes.code })
      .from(employeeLeaveBalances)
      .innerJoin(leaveTypes, eq(leaveTypes.id, employeeLeaveBalances.leaveTypeId))
      .where(
        and(
          eq(employeeLeaveBalances.tenantId, input.tenantId),
          eq(employeeLeaveBalances.companyId, input.companyId),
          eq(employeeLeaveBalances.employeeId, input.employeeId),
          eq(employeeLeaveBalances.cycleStartDate, input.cycleStart),
        ),
      )
      .for('update');

    const result: ExitSettlementResult = { offsetDays: 0, encashedDays: 0, cancelledRequests };
    for (const { balance, code } of rows) {
      let available =
        Number(balance.totalDays) - Number(balance.usedDays) - Number(balance.pendingDays);

      // Notice comes first: a day used to cover notice cannot also be paid out.
      if (NOTICE_OFFSET_LEAVE_CODES.includes(code) && result.offsetDays < input.offsetDays) {
        const days = halfDown(Math.min(input.offsetDays - result.offsetDays, available));
        if (days > 0) {
          await this.take(tx, balance, days);
          await insertLedgerEntry(
            tx,
            balance,
            'adjustment',
            -days,
            'notice_offset',
            input.actionId,
            input.actorUserId,
            'Used to cover the unserved notice period',
          );
          available -= days;
          result.offsetDays += days;
        }
      }

      const rule = input.encashRules.find((r) => r.leaveTypeId === balance.leaveTypeId);
      if (!rule) continue;
      const days = halfDown(
        Math.min(available - rule.minBalanceToRetain, rule.maxEncashableDays ?? Infinity),
      );
      if (days <= 0) continue;
      await this.take(tx, balance, days);
      await insertLedgerEntry(
        tx,
        balance,
        'encashment',
        days,
        'employee_exit',
        input.actionId,
        input.actorUserId,
      );
      await tx
        .insert(leaveEncashmentHandovers)
        .values({
          id: generateSurrogateId('lenc'),
          tenantId: input.tenantId,
          companyId: input.companyId,
          employeeId: input.employeeId,
          leaveTypeId: balance.leaveTypeId,
          cycleStartDate: input.cycleStart,
          days: days.toFixed(2),
          basis: rule.basis,
          trigger: 'exit',
        })
        // A rehired employee leaving again in the same leave year adds to the existing row.
        .onDuplicateKeyUpdate({
          set: {
            days: sql`${leaveEncashmentHandovers.days} + ${days.toFixed(2)}`,
            status: 'pending_payroll',
          },
        });
      result.encashedDays += days;
    }
    return result;
  }

  private async cancelRequestsAfter(tx: Tx, input: ExitSettlementInput): Promise<number> {
    const open = await tx
      .select()
      .from(employeeLeaveRequests)
      .where(
        and(
          eq(employeeLeaveRequests.tenantId, input.tenantId),
          eq(employeeLeaveRequests.companyId, input.companyId),
          eq(employeeLeaveRequests.employeeId, input.employeeId),
          gt(employeeLeaveRequests.startDate, input.lastWorkingDate),
          inArray(employeeLeaveRequests.status, ['pending', 'approved', 'cancellation_pending']),
        ),
      )
      .for('update');
    for (const request of open) {
      await tx
        .update(employeeLeaveRequests)
        .set({
          status: 'cancelled',
          currentLevel: null,
          cancelledByUserId: input.actorUserId,
          cancellationReason: 'Employee left before the leave start date',
          cancelledAt: new Date(),
        })
        .where(eq(employeeLeaveRequests.id, request.id));
      await tx
        .update(leaveRequestApprovals)
        .set({ action: 'cancelled' })
        .where(
          and(
            eq(leaveRequestApprovals.requestId, request.id),
            inArray(leaveRequestApprovals.action, ['pending', 'waiting']),
          ),
        );
      await moveUsage(
        tx,
        request,
        request.status === 'pending' ? 'release' : 'reversal',
        input.actorUserId,
      );
    }
    return open.length;
  }

  private async take(tx: Tx, balance: EmployeeLeaveBalance, days: number): Promise<void> {
    await tx
      .update(employeeLeaveBalances)
      .set({ totalDays: sql`${employeeLeaveBalances.totalDays} - ${days.toFixed(2)}` })
      .where(eq(employeeLeaveBalances.id, balance.id));
  }
}
