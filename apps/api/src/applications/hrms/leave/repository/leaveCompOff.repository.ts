import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { employeeLeaveBalances, leaveBalanceTransactions } from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { insertLedgerEntry, insertNotifications } from './leave.repository.js';

export const COMP_OFF_REFERENCE = 'comp_off';

export interface CompOffScope {
  tenantId: string;
  companyId: string;
  entitlementId: string;
  actorUserId: string;
}

export class LeaveCompOffRepository {
  /** Adds the earned days to the balance once per entitlement; repeats are ignored. */
  async credit(
    input: CompOffScope & {
      employeeId: string;
      leaveTypeId: string;
      cycle: { start: string; end: string; startYear: number };
      days: number;
      reason: string;
      notification: { title: string; message: string };
    },
  ): Promise<boolean> {
    return getDb().transaction(async (tx) => {
      const where = and(
        eq(employeeLeaveBalances.companyId, input.companyId),
        eq(employeeLeaveBalances.employeeId, input.employeeId),
        eq(employeeLeaveBalances.leaveTypeId, input.leaveTypeId),
        eq(employeeLeaveBalances.cycleStartDate, input.cycle.start),
      );
      let [balance] = await tx.select().from(employeeLeaveBalances).where(where).for('update');
      if (!balance) {
        await tx.insert(employeeLeaveBalances).values({
          id: generateSurrogateId('lvb'),
          tenantId: input.tenantId,
          companyId: input.companyId,
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          totalDays: '0.00',
          usedDays: '0.00',
          pendingDays: '0.00',
          year: input.cycle.startYear,
          cycleStartDate: input.cycle.start,
          cycleEndDate: input.cycle.end,
        });
        [balance] = await tx.select().from(employeeLeaveBalances).where(where).for('update');
      }
      const [posted] = await tx
        .select({ id: leaveBalanceTransactions.id })
        .from(leaveBalanceTransactions)
        .where(
          and(
            eq(leaveBalanceTransactions.companyId, input.companyId),
            eq(leaveBalanceTransactions.referenceType, COMP_OFF_REFERENCE),
            eq(leaveBalanceTransactions.referenceId, input.entitlementId),
          ),
        )
        .limit(1);
      if (posted) return false;

      await insertLedgerEntry(
        tx,
        balance!,
        'adjustment',
        input.days,
        COMP_OFF_REFERENCE,
        input.entitlementId,
        input.actorUserId,
        input.reason,
      );
      await tx
        .update(employeeLeaveBalances)
        .set({ totalDays: sql`${employeeLeaveBalances.totalDays} + ${input.days.toFixed(2)}` })
        .where(eq(employeeLeaveBalances.id, balance!.id));
      await insertNotifications(tx, input.tenantId, input.companyId, [
        { employeeId: input.employeeId, type: 'success', ...input.notification },
      ]);
      return true;
    });
  }

  /** Takes back whatever is still unused of an entitlement's credit. Safe to repeat. */
  async withdraw(
    input: CompOffScope & { txnType: 'lapse' | 'adjustment'; reason: string },
  ): Promise<number> {
    return getDb().transaction(async (tx) => {
      const posted = await tx
        .select()
        .from(leaveBalanceTransactions)
        .where(
          and(
            eq(leaveBalanceTransactions.companyId, input.companyId),
            eq(leaveBalanceTransactions.referenceType, COMP_OFF_REFERENCE),
            eq(leaveBalanceTransactions.referenceId, input.entitlementId),
          ),
        );
      // A second ledger row means the credit has already been withdrawn.
      if (posted.length !== 1) return 0;

      const [balance] = await tx
        .select()
        .from(employeeLeaveBalances)
        .where(eq(employeeLeaveBalances.id, posted[0]!.balanceId!))
        .for('update');
      if (!balance) return 0;

      const available =
        Number(balance.totalDays) - Number(balance.usedDays) - Number(balance.pendingDays);
      // Days are used oldest first, so what is left belongs to the newest credits before this one.
      let keptForNewer = 0;
      if (input.txnType === 'lapse') {
        const rows = await tx
          .select()
          .from(leaveBalanceTransactions)
          .where(
            and(
              eq(leaveBalanceTransactions.balanceId, balance.id),
              eq(leaveBalanceTransactions.referenceType, COMP_OFF_REFERENCE),
            ),
          );
        const withdrawn = new Set(
          rows
            .filter((r) => Number(r.days) <= 0 || r.txnType === 'lapse')
            .map((r) => r.referenceId),
        );
        keptForNewer = rows
          .filter((r) => !withdrawn.has(r.referenceId) && r.createdAt > posted[0]!.createdAt)
          .reduce((sum, r) => sum + Number(r.days), 0);
      }
      const days = Math.max(0, Math.min(Number(posted[0]!.days), available - keptForNewer));
      await insertLedgerEntry(
        tx,
        balance,
        input.txnType,
        // Lapse rows store a positive quantity; adjustments are signed.
        input.txnType === 'lapse' ? days : -days,
        COMP_OFF_REFERENCE,
        input.entitlementId,
        input.actorUserId,
        input.reason,
      );
      await tx
        .update(employeeLeaveBalances)
        .set({ totalDays: sql`${employeeLeaveBalances.totalDays} - ${days.toFixed(2)}` })
        .where(eq(employeeLeaveBalances.id, balance.id));
      return days;
    });
  }
}
