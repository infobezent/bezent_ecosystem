import { env } from '../../../../app/config/env.js';
import { BadRequestError, NotFoundError } from '../../../../app/errors/AppError.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import {
  buildFeed,
  createFeedToken,
  readFeedToken,
  type FeedEvent,
} from '../rules/leaveCalendarFeed.js';
import { leaveService, type LeaveService } from './leave.service.js';

/**
 * A private link an employee adds to Google Calendar or Outlook ("subscribe by URL") so approved
 * leave and holidays appear there and stay current. The link is the credential: it shows only
 * dates and a generic "Leave" title, never the leave type or reason.
 */
export class LeaveCalendarFeedService {
  constructor(
    private readonly leave: Pick<LeaveService, 'getWorkspace'> = leaveService,
    private readonly secret: () => string | undefined = () => env.otpSecret,
  ) {}

  private requireSecret(): string {
    const secret = this.secret();
    if (!secret) throw new BadRequestError('Calendar subscriptions are not configured.');
    return secret;
  }

  tokenFor(ctx: EmployeeContext): string {
    return createFeedToken(this.requireSecret(), {
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
    });
  }

  async feed(token: string): Promise<string> {
    const subject = readFeedToken(this.requireSecret(), token);
    if (!subject) throw new NotFoundError('Calendar not found.');
    const workspace = await this.leave.getWorkspace(
      subject.tenantId,
      subject.companyId,
      subject.employeeId,
    );
    const events: FeedEvent[] = [
      ...workspace.requests
        .filter((r) => r.status === 'approved' || r.status === 'cancellation_pending')
        .map((r) => ({
          uid: r.id,
          title: 'Leave',
          startDate: r.startDate,
          endDate: r.endDate,
        })),
      ...workspace.holidays.map((h) => ({
        uid: `holiday-${h.date}`,
        title: h.name,
        startDate: h.date,
        endDate: h.date,
      })),
    ];
    return buildFeed(events);
  }
}

export const leaveCalendarFeedService = new LeaveCalendarFeedService();
