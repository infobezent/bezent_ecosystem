import { and, desc, eq, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '../../../db/connection.js';
import { aiSetupPlans, companies, type AiSetupPlanRow } from '../../../db/schema.js';
import { generateSurrogateId } from '../../auth/security.js';
import type { SetupScope } from '../setup/aiSetup.js';
import type { SetupPlan } from '../setup/aiSetupPlan.service.js';
import type { ApplyGroupResult } from '../setup/aiSetupApply.service.js';

export type SetupPlanStatus = AiSetupPlanRow['status'];

/** Whose plan: only the person who made a plan can open it. */
export interface PlanOwner extends SetupScope {
  userId: string;
}

export interface StoredSetupPlan {
  id: string;
  status: SetupPlanStatus;
  plan: SetupPlan;
  results: ApplyGroupResult[] | null;
}

/** Work that saved nothing for this long has stopped, for example in a server restart. */
const STALLED = sql`${aiSetupPlans.updatedAt} < now() - interval 2 minute`;

export class AiSetupPlansRepository {
  async companyTimeZone({ tenantId, companyId }: SetupScope): Promise<string> {
    const [row] = await getDb()
      .select({ timeZone: companies.timeZone })
      .from(companies)
      .where(and(eq(companies.tenantId, tenantId), eq(companies.id, companyId)));
    return row?.timeZone || 'UTC';
  }

  async create(owner: PlanOwner, plan: SetupPlan): Promise<string> {
    const id = generateSurrogateId('aisp');
    await getDb()
      .insert(aiSetupPlans)
      .values({
        id,
        tenantId: owner.tenantId,
        companyId: owner.companyId,
        createdByUserId: owner.userId,
        plan: { ...plan },
      });
    return id;
  }

  /** The plan the person approved last, to look at or undo later. */
  async findLastApprovedId(owner: PlanOwner): Promise<string | null> {
    const [row] = await getDb()
      .select({ id: aiSetupPlans.id })
      .from(aiSetupPlans)
      .where(and(this.owned(owner), ne(aiSetupPlans.status, 'ready')))
      .orderBy(desc(aiSetupPlans.approvedAt), desc(aiSetupPlans.id))
      .limit(1);
    return row?.id ?? null;
  }

  async find(owner: PlanOwner, id: string): Promise<StoredSetupPlan | null> {
    const [row] = await getDb()
      .select({
        status: aiSetupPlans.status,
        plan: aiSetupPlans.plan,
        results: aiSetupPlans.results,
        stalled: sql<number>`${STALLED}`,
      })
      .from(aiSetupPlans)
      .where(this.owned(owner, id));
    if (!row) return null;
    const working = row.status === 'applying' || row.status === 'undoing';
    return {
      id,
      // Stalled work can be carried on with a retry.
      status: working && Number(row.stalled) ? 'applied' : row.status,
      plan: row.plan as unknown as SetupPlan,
      results: row.results as unknown as ApplyGroupResult[] | null,
    };
  }

  /** Starts work on a plan. False when it is already being worked on or is not in `from`. */
  async claim(
    owner: PlanOwner,
    id: string,
    from: SetupPlanStatus,
    to: 'applying' | 'undoing',
    results: ApplyGroupResult[],
  ): Promise<boolean> {
    const [result] = await getDb()
      .update(aiSetupPlans)
      .set({
        status: to,
        results: results.map((r) => ({ ...r })),
        updatedAt: sql`now()`,
        ...(from === 'ready' ? { approvedAt: sql`now()` } : {}),
      })
      .where(
        and(
          this.owned(owner, id),
          or(
            eq(aiSetupPlans.status, from),
            from === 'applied'
              ? and(inArray(aiSetupPlans.status, ['applying', 'undoing']), STALLED)
              : undefined,
          ),
        ),
      );
    return result.affectedRows === 1;
  }

  async saveResults(
    id: string,
    results: ApplyGroupResult[],
    status?: SetupPlanStatus,
  ): Promise<void> {
    await getDb()
      .update(aiSetupPlans)
      .set({
        results: results.map((r) => ({ ...r })),
        updatedAt: sql`now()`,
        ...(status ? { status } : {}),
      })
      .where(eq(aiSetupPlans.id, id));
  }

  private owned(owner: PlanOwner, id?: string): SQL | undefined {
    return and(
      id === undefined ? undefined : eq(aiSetupPlans.id, id),
      eq(aiSetupPlans.tenantId, owner.tenantId),
      eq(aiSetupPlans.companyId, owner.companyId),
      eq(aiSetupPlans.createdByUserId, owner.userId),
    );
  }
}

export const aiSetupPlansRepository = new AiSetupPlansRepository();
