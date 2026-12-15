import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../../app/errors/AppError.js';
import {
  attendanceCompOffService,
  type AttendanceCompOffService,
} from './attendanceCompOff.service.js';

/**
 * Self-service comp-off: an employee files and tracks their own claims and a manager decides the
 * claims of the people who report to them. Everything is scoped to the signed-in employee here,
 * so the HR-wide comp-off endpoints are never exposed to the portal.
 */
export class EssCompOffService {
  constructor(private readonly compOff: AttendanceCompOffService = attendanceCompOffService) {}

  /** The signed-in employee's own claims, newest first. */
  async listMine(ctx: EmployeeContext) {
    const result = await this.compOff.listRequests(ctx.tenantId, ctx.companyId, {
      employeeId: ctx.id,
      status: 'all',
      page: 1,
      limit: 50,
    });
    return result.items;
  }

  /** Whether the employee can claim for a day, and how many days it is worth. */
  async checkEligibility(ctx: EmployeeContext, workDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate ?? '')) {
      throw new BadRequestError('workDate (YYYY-MM-DD) is required');
    }
    const { calculation } = await this.compOff.getWorkdayContext(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      workDate,
    );
    return {
      isEligible: calculation.isEligible,
      eligibleCreditDays: calculation.eligibleCreditDays,
      reason: calculation.isEligible ? null : (calculation.nonEligibilityReason ?? null),
    };
  }

  /** Files a claim for the signed-in employee, whatever employee id the body carries. */
  async submit(
    ctx: EmployeeContext,
    body: { workDate?: string; requestedCreditDays?: number; reason?: string },
    actorUserId: string,
  ) {
    return this.compOff.createRequest(
      ctx.tenantId,
      ctx.companyId,
      {
        employeeId: ctx.id,
        workDate: body.workDate ?? '',
        requestedCreditDays: Number(body.requestedCreditDays ?? 1),
        reason: body.reason ?? '',
      },
      actorUserId,
      'employee',
    );
  }

  async withdraw(
    ctx: EmployeeContext,
    requestId: string,
    reason: string | undefined,
    userId: string,
  ) {
    const request = await this.compOff.getRequestById(ctx.tenantId, ctx.companyId, requestId);
    if (!request || request.employeeId !== ctx.id) {
      throw new NotFoundError('Comp-Off request not found.');
    }
    return this.compOff.withdrawRequest(
      ctx.tenantId,
      ctx.companyId,
      requestId,
      userId,
      reason?.trim() || 'Withdrawn by employee',
    );
  }

  /** Claims waiting for this manager. */
  async approvals(ctx: EmployeeContext, userId: string) {
    return this.compOff.getApprovalQueue(ctx.tenantId, ctx.companyId, {
      reviewerEmpId: ctx.id,
      reviewerUserId: userId,
      isHrAdmin: false,
    });
  }

  async decide(
    ctx: EmployeeContext,
    requestId: string,
    body: { decision?: string; reviewNotes?: string; approvedCreditDays?: number },
    userId: string,
  ) {
    if (body.decision !== 'approved' && body.decision !== 'rejected') {
      throw new BadRequestError('decision must be "approved" or "rejected"');
    }
    const request = await this.compOff.getRequestById(ctx.tenantId, ctx.companyId, requestId);
    if (!request) throw new NotFoundError('Comp-Off request not found.');
    if (request.assignedTo !== ctx.id) {
      throw new ForbiddenError('Only the reporting manager can decide this claim.');
    }
    return this.compOff.decideRequest(
      ctx.tenantId,
      ctx.companyId,
      requestId,
      {
        decision: body.decision,
        reviewNotes: body.reviewNotes,
        approvedCreditDays:
          body.approvedCreditDays !== undefined ? Number(body.approvedCreditDays) : undefined,
      },
      userId,
      'manager',
      ctx.id,
    );
  }
}

export const essCompOffService = new EssCompOffService();
