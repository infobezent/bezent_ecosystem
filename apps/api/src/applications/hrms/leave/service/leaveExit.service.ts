import type { Tx } from '../repository/leave.repository.js';
import {
  LeaveExitRepository,
  type ExitEncashRule,
  type ExitSettlementResult,
} from '../repository/leaveExit.repository.js';
import { LeaveTypesRepository, leaveTypesRepository } from '../repository/leaveTypes.repository.js';
import { leaveCycleFor } from '../rules/leaveCalendar.js';
import { LeaveAccrualService, leaveAccrualService } from './leaveAccrual.service.js';
import { LeaveGeneralSettingsService } from './leaveGeneralSettings.service.js';

export interface ExitPlan {
  cycleStart: string;
  encashRules: ExitEncashRule[];
}

/** What happens to an employee's leave balances when they leave the company. */
export class LeaveExitService {
  constructor(
    private readonly repo = new LeaveExitRepository(),
    private readonly types: LeaveTypesRepository = leaveTypesRepository,
    private readonly accrual: Pick<
      LeaveAccrualService,
      'reconcileEmployee' | 'ruleFor'
    > = leaveAccrualService,
    private readonly settings = new LeaveGeneralSettingsService(),
  ) {}

  /**
   * Call before the separation is applied: brings balances up to what has accrued by the last
   * working date and reads which types are paid out on exit.
   */
  async plan(
    tenantId: string,
    companyId: string,
    employeeId: string,
    lastWorkingDate: string,
  ): Promise<ExitPlan> {
    const { settings } = await this.settings.getSettings(tenantId, companyId);
    const cycle = leaveCycleFor(
      lastWorkingDate,
      settings.leaveYearCycle,
      settings.customYearStartDate,
    );
    await this.accrual.reconcileEmployee(tenantId, companyId, employeeId, cycle, lastWorkingDate, {
      lastWorkingDate,
    });

    const encashRules: ExitEncashRule[] = [];
    for (const type of await this.types.findAllForCompany(tenantId, companyId)) {
      if (!type.isTracked || !type.encashmentEnabled) continue;
      const rule = await this.accrual.ruleFor(type.id, lastWorkingDate, type.effectiveFrom);
      if (!rule.encashmentEnabled || rule.encashmentTrigger === 'cycle_end') continue;
      encashRules.push({
        leaveTypeId: type.id,
        minBalanceToRetain: rule.minBalanceToRetain,
        maxEncashableDays: rule.maxEncashableDays,
        basis: rule.encashmentBasis,
      });
    }
    return { cycleStart: cycle.start, encashRules };
  }

  async settle(
    tx: Tx,
    input: ExitPlan & {
      tenantId: string;
      companyId: string;
      employeeId: string;
      lastWorkingDate: string;
      offsetDays: number;
      actionId: string;
      actorUserId: string;
    },
  ): Promise<ExitSettlementResult> {
    return this.repo.settle(tx, input);
  }
}
