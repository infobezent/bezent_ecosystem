import { eq, and, asc } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  users,
  leaveBalanceTransactions,
  leaveTypes,
  employeeLeaveBalances,
} from '../../../../db/schema.js';

/** Data access for the Leave module's Employee Self-Service endpoints. */
export class EssLeaveRepository {
  // ---------------------------------------------------------------------------
  // Leave Balance Ledger Transactions
  // ---------------------------------------------------------------------------
  async getRawLeaveTransactions(tenantId: string, companyId: string, employeeId: string) {
    const db = getDb();
    const [balances, rows] = await Promise.all([
      db
        .select()
        .from(employeeLeaveBalances)
        .where(
          and(
            eq(employeeLeaveBalances.tenantId, tenantId),
            eq(employeeLeaveBalances.companyId, companyId),
            eq(employeeLeaveBalances.employeeId, employeeId),
          ),
        ),
      db
        .select({
          id: leaveBalanceTransactions.id,
          balanceId: leaveBalanceTransactions.balanceId,
          leaveTypeId: leaveBalanceTransactions.leaveTypeId,
          leaveTypeName: leaveTypes.name,
          leaveTypeCode: leaveTypes.code,
          colorToken: leaveTypes.colorToken,
          cycleStartDate: leaveBalanceTransactions.cycleStartDate,
          txnType: leaveBalanceTransactions.txnType,
          days: leaveBalanceTransactions.days,
          referenceType: leaveBalanceTransactions.referenceType,
          referenceId: leaveBalanceTransactions.referenceId,
          reason: leaveBalanceTransactions.reason,
          createdByUserId: leaveBalanceTransactions.createdByUserId,
          actorFirstName: users.firstName,
          actorLastName: users.lastName,
          createdAt: leaveBalanceTransactions.createdAt,
        })
        .from(leaveBalanceTransactions)
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveBalanceTransactions.leaveTypeId))
        .leftJoin(users, eq(users.id, leaveBalanceTransactions.createdByUserId))
        .where(
          and(
            eq(leaveBalanceTransactions.tenantId, tenantId),
            eq(leaveBalanceTransactions.companyId, companyId),
            eq(leaveBalanceTransactions.employeeId, employeeId),
          ),
        )
        .orderBy(asc(leaveBalanceTransactions.createdAt), asc(leaveBalanceTransactions.id)),
    ]);

    return { balances, rows };
  }
}
