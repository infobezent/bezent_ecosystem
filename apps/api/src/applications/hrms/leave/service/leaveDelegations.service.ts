import { BadRequestError, NotFoundError } from '../../../../app/errors/AppError.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { activeOn, delegationProblem } from '../rules/leaveDelegation.js';
import { isValidIsoDate } from '../rules/leaveValidation.js';
import {
  leaveDelegationsRepository,
  type LeaveDelegationsRepository,
} from '../repository/leaveDelegations.repository.js';

const todayIso = (now: Date) => now.toISOString().slice(0, 10);

/** Lets an approver hand their pending leave approvals to a colleague for a while. */
export class LeaveDelegationsService {
  constructor(private readonly repo: LeaveDelegationsRepository = leaveDelegationsRepository) {}

  /** Employees whose approvals `employeeId` may decide today. */
  async delegatorsFor(tenantId: string, companyId: string, employeeId: string, now = new Date()) {
    const rows = await this.repo.listReceived(tenantId, companyId, employeeId);
    return activeOn(rows, todayIso(now)).map((r) => r.delegatorEmployeeId);
  }

  async list(ctx: EmployeeContext) {
    const rows = await this.repo.listFor(ctx.tenantId, ctx.companyId, ctx.id);
    const names = await this.repo.names(
      ctx.tenantId,
      ctx.companyId,
      rows.flatMap((r) => [r.delegatorEmployeeId, r.delegateEmployeeId]),
    );
    return rows
      .filter((r) => !r.revokedAt)
      .map((r) => ({
        id: r.id,
        startDate: r.startDate,
        endDate: r.endDate,
        direction: r.delegatorEmployeeId === ctx.id ? ('given' as const) : ('received' as const),
        delegatorName: names.get(r.delegatorEmployeeId) ?? '',
        delegateName: names.get(r.delegateEmployeeId) ?? '',
      }));
  }

  async colleagues(ctx: EmployeeContext) {
    return this.repo.colleagues(ctx.tenantId, ctx.companyId, ctx.id);
  }

  async create(ctx: EmployeeContext, body: Record<string, unknown>, now = new Date()) {
    const delegateEmployeeId =
      typeof body.delegateEmployeeId === 'string' ? body.delegateEmployeeId : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate : '';
    if (!delegateEmployeeId || !isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      throw new BadRequestError('Choose a colleague and a valid start and end date.');
    }
    const onward = activeOn(
      await this.repo.listGiven(ctx.tenantId, ctx.companyId, delegateEmployeeId),
      endDate,
    ).length;
    const problem = delegationProblem({
      delegatorEmployeeId: ctx.id,
      delegateEmployeeId,
      startDate,
      endDate,
      today: todayIso(now),
      delegateDelegatesOnward: onward > 0,
    });
    if (problem) throw new BadRequestError(problem);
    const id = await this.repo.create({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      delegatorEmployeeId: ctx.id,
      delegateEmployeeId,
      startDate,
      endDate,
    });
    return { id };
  }

  async revoke(ctx: EmployeeContext, id: string, now = new Date()) {
    const row = await this.repo.findOwned(ctx.tenantId, ctx.companyId, id, ctx.id);
    if (!row) throw new NotFoundError('Delegation not found.');
    await this.repo.revoke(id, now);
    return { id };
  }
}

export const leaveDelegationsService = new LeaveDelegationsService();
