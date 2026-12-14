import { EssTimesheetsRepository } from '../repository/essTimesheets.repository.js';
import {
  essNotificationRepository,
  type EssNotificationWriter,
} from '../../ess/shared/essNotification.repository.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError } from '../../../../app/errors/AppError.js';
import type { LogTimesheetInput, UpdateTimesheetInput } from '../types/essTimesheets.types.js';

/** Employee Self-Service timesheets: the signed-in employee's own timesheet entries. */
export class EssTimesheetsService {
  constructor(
    private readonly repo: EssTimesheetsRepository = new EssTimesheetsRepository(),
    private readonly notifications: EssNotificationWriter = essNotificationRepository,
  ) {}

  async getTimesheetsWorkspace(ctx: EmployeeContext) {
    const timesheets = await this.repo.getTimesheets(ctx.tenantId, ctx.companyId, ctx.id);
    return {
      timesheets,
    };
  }

  async logTimesheet(ctx: EmployeeContext, input: LogTimesheetInput) {
    if (!input.date || !input.projectName || !input.taskDescription || input.hours === undefined) {
      throw new BadRequestError('Date, project name, task description, and hours are required');
    }
    if (input.hours <= 0 || input.hours > 24) {
      throw new BadRequestError('Logged hours must be between 1 and 24 hours per entry');
    }

    const entry = await this.repo.logTimesheet({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      date: input.date,
      projectName: input.projectName.trim(),
      taskDescription: input.taskDescription.trim(),
      hours: Math.round(input.hours),
    });

    return entry;
  }

  async submitTimesheets(ctx: EmployeeContext, ids?: string[]) {
    const count = await this.repo.submitTimesheets(ctx.tenantId, ctx.companyId, ctx.id, ids);
    if (count > 0) {
      await this.notifications.createNotification({
        tenantId: ctx.tenantId,
        companyId: ctx.companyId,
        employeeId: ctx.id,
        title: 'Timesheets Submitted',
        message: `${count} timesheet draft(s) submitted for approval.`,
        type: 'success',
        link: '/ess/timesheets',
      });
    }
    return { submittedCount: count };
  }

  async updateTimesheet(ctx: EmployeeContext, id: string, input: UpdateTimesheetInput) {
    if (input.hours !== undefined && (input.hours <= 0 || input.hours > 24)) {
      throw new BadRequestError('Logged hours must be between 1 and 24 hours per entry');
    }
    const updated = await this.repo.updateTimesheet(ctx.tenantId, ctx.companyId, ctx.id, id, {
      ...(input.date ? { date: input.date } : {}),
      ...(input.projectName ? { projectName: input.projectName.trim() } : {}),
      ...(input.taskDescription ? { taskDescription: input.taskDescription.trim() } : {}),
      ...(input.hours !== undefined ? { hours: Math.round(input.hours) } : {}),
    });
    if (!updated) {
      throw new BadRequestError(
        'Timesheet entry not found or cannot be modified because it is not in draft status',
      );
    }
    return updated;
  }

  async deleteTimesheet(ctx: EmployeeContext, id: string) {
    const deleted = await this.repo.deleteTimesheet(ctx.tenantId, ctx.companyId, ctx.id, id);
    if (!deleted) {
      throw new BadRequestError(
        'Timesheet entry not found or cannot be deleted because it is not in draft status',
      );
    }
    return { success: true };
  }
}
