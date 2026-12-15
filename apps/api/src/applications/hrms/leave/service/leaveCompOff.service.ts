import { generateSurrogateId } from '../../../../platform/auth/security.js';
import {
  LeaveCompOffRepository,
  type CompOffScope,
} from '../repository/leaveCompOff.repository.js';
import { LeaveTypesRepository, leaveTypesRepository } from '../repository/leaveTypes.repository.js';
import { leaveCycleFor } from '../rules/leaveCalendar.js';
import { isDuplicateKeyError } from '../rules/leaveValidation.js';
import { LeaveGeneralSettingsService } from './leaveGeneralSettings.service.js';

export const COMP_OFF_CODE = 'COMP_OFF';

/** Turns approved comp-off entitlements into a leave balance the employee can book against. */
export class LeaveCompOffService {
  constructor(
    private readonly repo = new LeaveCompOffRepository(),
    private readonly types: LeaveTypesRepository = leaveTypesRepository,
    private readonly settings = new LeaveGeneralSettingsService(),
  ) {}

  /** Returns false when the company has switched its comp-off leave type off. */
  async credit(
    input: CompOffScope & {
      employeeId: string;
      days: number;
      workDate: string;
      validUntil: string;
    },
  ): Promise<boolean> {
    const type = await this.compOffType(input.tenantId, input.companyId);
    if (!type) return false;
    const { settings } = await this.settings.getSettings(input.tenantId, input.companyId);
    const cycle = leaveCycleFor(
      new Date().toISOString().slice(0, 10),
      settings.leaveYearCycle,
      settings.customYearStartDate,
    );
    await this.repo.credit({
      ...input,
      leaveTypeId: type.id,
      cycle,
      reason: `Comp-off earned on ${input.workDate}, valid until ${input.validUntil}`,
      notification: {
        title: `${type.name} credited`,
        message: `${input.days} day(s) were added for work on ${input.workDate}. Use them by ${input.validUntil}.`,
      },
    });
    return true;
  }

  async reverse(input: CompOffScope & { reason: string }): Promise<number> {
    return this.repo.withdraw({ ...input, txnType: 'adjustment' });
  }

  async lapse(input: CompOffScope): Promise<number> {
    return this.repo.withdraw({ ...input, txnType: 'lapse', reason: 'Comp-off validity ended' });
  }

  private async compOffType(tenantId: string, companyId: string) {
    const find = async () => {
      const all = await this.types.findAllForCompany(tenantId, companyId);
      return {
        usable: all.find(
          (t) => t.category === 'compensatory' && t.isActive && t.isTracked && !t.isArchived,
        ),
        exists: all.some((t) => t.category === 'compensatory' || t.code === COMP_OFF_CODE),
      };
    };
    const found = await find();
    if (found.usable || found.exists) return found.usable ?? null;
    try {
      await this.types.create({
        id: generateSurrogateId('lvt'),
        tenantId,
        companyId,
        name: 'Compensatory Off',
        code: COMP_OFF_CODE,
        shortLabel: 'Comp-Off',
        colorToken: 'info',
        category: 'compensatory',
        payrollImpact: 'paid',
        isTracked: true,
        allowHalfDay: true,
        minPerRequest: '0.50',
        attendanceStatusCode: COMP_OFF_CODE,
        effectiveFrom: '2000-01-01',
      });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err; // a concurrent approval created it
    }
    return (await find()).usable ?? null;
  }
}
