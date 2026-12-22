import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { getDb } from '../../../../db/connection.js';
import {
  employees,
  leaveApprovalDelegations,
  type LeaveApprovalDelegationRecord,
} from '../../../../db/schema.js';

export interface DelegationView extends LeaveApprovalDelegationRecord {
  delegatorName: string;
  delegateName: string;
}

export class LeaveDelegationsRepository {
  /** Every unrevoked delegation the employee has given or received. */
  async listFor(tenantId: string, companyId: string, employeeId: string) {
    return getDb()
      .select()
      .from(leaveApprovalDelegations)
      .where(
        and(
          eq(leaveApprovalDelegations.tenantId, tenantId),
          eq(leaveApprovalDelegations.companyId, companyId),
          or(
            eq(leaveApprovalDelegations.delegatorEmployeeId, employeeId),
            eq(leaveApprovalDelegations.delegateEmployeeId, employeeId),
          ),
        ),
      )
      .orderBy(desc(leaveApprovalDelegations.startDate));
  }

  /** Delegations handed to `delegateEmployeeId`; the caller filters to those active today. */
  async listReceived(tenantId: string, companyId: string, delegateEmployeeId: string) {
    return getDb()
      .select()
      .from(leaveApprovalDelegations)
      .where(
        and(
          eq(leaveApprovalDelegations.tenantId, tenantId),
          eq(leaveApprovalDelegations.companyId, companyId),
          eq(leaveApprovalDelegations.delegateEmployeeId, delegateEmployeeId),
        ),
      );
  }

  async listGiven(tenantId: string, companyId: string, delegatorEmployeeId: string) {
    return getDb()
      .select()
      .from(leaveApprovalDelegations)
      .where(
        and(
          eq(leaveApprovalDelegations.tenantId, tenantId),
          eq(leaveApprovalDelegations.companyId, companyId),
          eq(leaveApprovalDelegations.delegatorEmployeeId, delegatorEmployeeId),
        ),
      );
  }

  async create(row: Omit<LeaveApprovalDelegationRecord, 'id' | 'createdAt' | 'revokedAt'>) {
    const id = randomUUID();
    await getDb()
      .insert(leaveApprovalDelegations)
      .values({ id, ...row });
    return id;
  }

  async findOwned(tenantId: string, companyId: string, id: string, delegatorEmployeeId: string) {
    const [row] = await getDb()
      .select()
      .from(leaveApprovalDelegations)
      .where(
        and(
          eq(leaveApprovalDelegations.tenantId, tenantId),
          eq(leaveApprovalDelegations.companyId, companyId),
          eq(leaveApprovalDelegations.id, id),
          eq(leaveApprovalDelegations.delegatorEmployeeId, delegatorEmployeeId),
        ),
      );
    return row ?? null;
  }

  async revoke(id: string, now: Date) {
    await getDb()
      .update(leaveApprovalDelegations)
      .set({ revokedAt: now })
      .where(eq(leaveApprovalDelegations.id, id));
  }

  /** Colleagues who can receive approvals: id and name only. */
  async colleagues(tenantId: string, companyId: string, exceptEmployeeId: string) {
    const rows = await getDb()
      .select({ id: employees.id, first: employees.firstName, last: employees.lastName })
      .from(employees)
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          inArray(employees.employmentStatus, ['active', 'probation']),
        ),
      );
    return rows
      .filter((r) => r.id !== exceptEmployeeId)
      .map((r) => ({ id: r.id, name: `${r.first} ${r.last ?? ''}`.trim() }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async names(tenantId: string, companyId: string, ids: string[]) {
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const rows = await getDb()
      .select({ id: employees.id, first: employees.firstName, last: employees.lastName })
      .from(employees)
      .where(and(eq(employees.tenantId, tenantId), eq(employees.companyId, companyId)));
    for (const r of rows) {
      if (ids.includes(r.id)) map.set(r.id, `${r.first} ${r.last ?? ''}`.trim());
    }
    return map;
  }
}

export const leaveDelegationsRepository = new LeaveDelegationsRepository();
