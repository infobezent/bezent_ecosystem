import { BadRequestError } from '../../../../app/errors/AppError.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { buildForecast } from '../rules/leaveForecast.js';
import { isValidIsoDate } from '../rules/leaveValidation.js';
import { leaveService, type LeaveService } from './leave.service.js';
import { leaveAccrualService, type LeaveAccrualService } from './leaveAccrual.service.js';

/** "How much leave will I have on a given date?" within the current leave year. */
export class LeaveForecastService {
  constructor(
    private readonly leave: Pick<LeaveService, 'getWorkspace'> = leaveService,
    private readonly accrual: Pick<LeaveAccrualService, 'accruedAsOf'> = leaveAccrualService,
  ) {}

  async forecast(ctx: EmployeeContext, rawDate: unknown, today = new Date()) {
    const date = typeof rawDate === 'string' ? rawDate : '';
    if (!isValidIsoDate(date)) throw new BadRequestError('date must be a valid YYYY-MM-DD date.');
    const workspace = await this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id);
    const { start, end, label } = workspace.cycle;
    const now = today.toISOString().slice(0, 10);
    if (date < now || date > end) {
      throw new BadRequestError(`Choose a date between today and ${end}.`);
    }
    const cycle = { start, end, label, startYear: Number(start.slice(0, 4)) };
    const [accruedToday, accruedThen] = await Promise.all(
      [now, date].map((asOf) =>
        this.accrual.accruedAsOf(ctx.tenantId, ctx.companyId, ctx.id, cycle, asOf),
      ),
    );
    return {
      date,
      cycleEnd: end,
      lines: buildForecast(workspace.balances, accruedToday!, accruedThen!),
    };
  }
}

export const leaveForecastService = new LeaveForecastService();
