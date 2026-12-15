import { inArray } from 'drizzle-orm';
import { getDb } from '../../../db/connection.js';
import {
  employeeLeaveBalances,
  leaveAccrualRules,
  leaveBalanceTransactions,
  leavePolicyEntitlements,
  leaveTypes,
} from '../../../db/schema.js';

/**
 * Removes leave types a test created, with the rows that point at them, so repeated runs
 * do not pile "Test Leave" types up in the shared development database.
 */
export async function removeLeaveTypes(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = getDb();
  await db
    .delete(leaveBalanceTransactions)
    .where(inArray(leaveBalanceTransactions.leaveTypeId, ids));
  await db.delete(employeeLeaveBalances).where(inArray(employeeLeaveBalances.leaveTypeId, ids));
  await db.delete(leavePolicyEntitlements).where(inArray(leavePolicyEntitlements.leaveTypeId, ids));
  await db.delete(leaveAccrualRules).where(inArray(leaveAccrualRules.leaveTypeId, ids));
  await db.delete(leaveTypes).where(inArray(leaveTypes.id, ids));
}
