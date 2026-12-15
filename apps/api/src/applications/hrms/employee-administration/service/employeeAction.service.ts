import { randomUUID } from 'node:crypto';
import { EmployeeActionRepository } from '../repository/employeeAction.repository.js';
import { LeaveExitService } from '../../leave/service/leaveExit.service.js';
import { workforceSettingsService } from '../../workforce/service/workforceSettings.service.js';
import { EmployeeRepository } from '../../employees/repository/employee.repository.js';
import { OrganizationRepository } from '../../../../platform/organization/repository/organization.repository.js';
import type {
  EmployeeDetails,
  EmploymentStatus,
  EmploymentType,
} from '../../employees/types/employee.types.js';
import {
  ACTION_VALUE_RULES,
  isSeparationType,
  validateActionValues,
  validateApplyEmployeeAction,
  validateCancelEmployeeAction,
  validateCreateEmployeeAction,
  validateListEmployeeActionsQuery,
  validateUpdateEmployeeAction,
} from '../validation/employeeAction.schema.js';
import type {
  ActionPolicyMeta,
  ChangeableEmployeeField,
  EmployeeActionChangeSet,
  EmployeeActionDetail,
  EmployeeActionHistoryEvent,
  EmployeeActionListItem,
  EmployeeActionStatus,
  EmployeeActionType,
  EmployeeActionValues,
  EmployeeFieldChange,
  PaginatedEmployeeActionsResult,
} from '../types/employeeAction.types.js';
import type { NewEmployeeActionHistory } from '../../../../db/schema.js';
import type { EmploymentFieldUpdate } from '../../employees/repository/employee.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../../../app/errors/AppError.js';

const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full Time',
  part_time: 'Part Time',
  contract: 'Contract',
  intern: 'Intern',
};

const EMPLOYMENT_STATUS_LABELS: Record<EmploymentStatus, string> = {
  pending_activation: 'Pending Activation',
  active: 'Active',
  probation: 'Probation',
  notice: 'Notice Period',
  terminated: 'Terminated',
  suspended: 'Suspended',
  resigned: 'Resigned',
};

const SEPARATED_STATUSES: EmploymentStatus[] = ['resigned', 'terminated'];
const MASTER_FIELDS: ChangeableEmployeeField[] = ['departmentId', 'designationId', 'locationId'];
const MAX_REPORTING_CHAIN_DEPTH = 100;

type MasterItem = { id: string; name: string };

/** Server-local calendar date as YYYY-MM-DD. */
export function todayIsoDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function isSeparated(employee: Pick<EmployeeDetails, 'employmentStatus'>): boolean {
  return SEPARATED_STATUSES.includes(employee.employmentStatus);
}

function change(
  field: ChangeableEmployeeField,
  from: string | null,
  fromLabel: string | null,
  to: string | null,
  toLabel: string | null,
): EmployeeFieldChange {
  return { field, from, fromLabel: from === null ? null : fromLabel, to, toLabel };
}

const TRANSFER_TYPES: EmployeeActionType[] = [
  'department_change',
  'location_transfer',
  'reporting_manager_change',
];
const EMPLOYMENT_TYPE_CODES: Record<EmploymentType, string> = {
  full_time: 'FT',
  part_time: 'PT',
  contract: 'CT',
  intern: 'IN',
};
const LEADERSHIP_PATTERN =
  /\b(chief|ceo|cto|cfo|coo|cio|cpo|vp|vice president|president|director|head of|general manager)\b/i;

/** First day of the month after `date`; a date already on the 1st is kept. */
function alignToNextPayrollMonth(date: string): string {
  if (date.endsWith('-01')) return date;
  const [y, m] = date.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function addDaysIso(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export class EmployeeActionService {
  constructor(
    private readonly repo = new EmployeeActionRepository(),
    private readonly employeeRepo = new EmployeeRepository(),
    private readonly orgRepo = new OrganizationRepository(),
    private readonly today: () => string = todayIsoDate,
    private readonly settings = workforceSettingsService,
    private readonly leaveExit = new LeaveExitService(),
  ) {}

  // ==========================================================================
  // Queries
  // ==========================================================================

  async listActions(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown> = {},
  ): Promise<PaginatedEmployeeActionsResult> {
    const result = await this.repo.list(
      tenantId,
      companyId,
      validateListEmployeeActionsQuery(query),
    );
    const separationIds = result.items
      .filter((a) => a.actionType === 'resignation' || a.actionType === 'termination')
      .map((a) => a.id);
    const summaries = await this.repo.clearanceSummaries(tenantId, companyId, separationIds);
    return {
      ...result,
      items: result.items.map((a) =>
        summaries.has(a.id) ? { ...a, clearance: summaries.get(a.id)! } : a,
      ),
    };
  }

  async getActionDetail(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<EmployeeActionDetail> {
    const action = await this.requireAction(tenantId, companyId, id);
    const [employee, history] = await Promise.all([
      this.employeeRepo.getById(tenantId, companyId, action.employeeId),
      this.repo.getHistory(tenantId, companyId, id),
    ]);

    if (!employee) {
      throw new NotFoundError(`Employee action not found for ID: ${id}`);
    }

    return { ...action, employee, history };
  }

  // ==========================================================================
  // Commands
  // ==========================================================================

  async createAction(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor: string | null,
  ): Promise<EmployeeActionDetail> {
    const dto = validateCreateEmployeeAction(input);
    const employee = await this.requireEmployee(tenantId, companyId, dto.employeeId);

    // Separations default their effective date to the last working date.
    const requestedDate = dto.effectiveDate ?? dto.values.lastWorkingDate!;
    const { date: effectiveDate, alignedFrom } = await this.alignEffectiveDate(
      tenantId,
      companyId,
      dto.actionType,
      requestedDate,
    );

    const changeSet = await this.buildChangeSet(
      tenantId,
      companyId,
      employee,
      dto.actionType,
      dto.values,
      effectiveDate,
    );
    await this.attachTransferPolicy(tenantId, companyId, employee, dto.actionType, changeSet, {
      alignedFrom,
    });
    await this.assertNoConflictingPendingAction(tenantId, companyId, employee.id, changeSet, null);

    const id = `ea_${randomUUID()}`;
    // Timestamps come from the application clock (like appliedAt/cancelledAt and
    // history), so a request's lifecycle times never mix two clock sources.
    const now = new Date();

    await this.repo.transaction(async (tx) => {
      await this.repo.insertAction(tx, {
        id,
        tenantId,
        companyId,
        employeeId: employee.id,
        actionType: dto.actionType,
        status: 'pending',
        effectiveDate,
        reason: dto.reason,
        changeData: changeSet,
        requestedBy: actor,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      await this.repo.insertHistory(
        tx,
        this.historyRecord(tenantId, companyId, id, 'created', null, 'pending', null, actor),
      );

      // Offboarding starts with the request: build the clearance checklist from
      // the Workforce Settings templates so departments can clear it during notice.
      if (dto.actionType === 'resignation' || dto.actionType === 'termination') {
        const templates = await this.settings.listClearanceTemplates(tenantId, companyId);
        await this.repo.insertClearanceItems(
          tx,
          templates.map((template) => ({
            id: `clr_${randomUUID()}`,
            tenantId,
            companyId,
            employeeId: employee.id,
            actionId: id,
            department: template.department,
            itemTitle: template.itemTitle,
            description: template.description,
            isMandatory: template.isMandatory,
            displayOrder: template.displayOrder,
          })),
        );
      }
    });

    return this.getActionDetail(tenantId, companyId, id);
  }

  async listClearance(tenantId: string, companyId: string, actionId: string) {
    await this.requireAction(tenantId, companyId, actionId);
    const items = await this.repo.listClearanceItems(tenantId, companyId, actionId);
    return {
      items,
      total: items.length,
      cleared: items.filter((item) => item.status !== 'pending').length,
    };
  }

  async updateClearanceItem(
    tenantId: string,
    companyId: string,
    actionId: string,
    itemId: string,
    input: unknown,
    actor: string | null,
  ) {
    await this.requireAction(tenantId, companyId, actionId);
    const body = (input ?? {}) as Record<string, unknown>;
    const status = body.status;
    if (status !== 'pending' && status !== 'cleared' && status !== 'waived') {
      throw new BadRequestError('Status must be pending, cleared or waived', 'VALIDATION_ERROR');
    }
    const remarks =
      typeof body.remarks === 'string' && body.remarks.trim()
        ? body.remarks.trim().slice(0, 500)
        : null;
    const items = await this.repo.listClearanceItems(tenantId, companyId, actionId);
    const item = items.find((candidate) => candidate.id === itemId);
    if (!item) throw new NotFoundError(`Clearance item not found for ID: ${itemId}`);
    if (status === 'waived' && item.isMandatory && !remarks) {
      throw new BadRequestError(
        'A reason is required to waive a mandatory clearance item',
        'VALIDATION_ERROR',
      );
    }
    await this.repo.updateClearanceItem(tenantId, companyId, actionId, itemId, {
      status,
      remarks,
      clearedBy: actor,
    });
    return this.listClearance(tenantId, companyId, actionId);
  }

  async updateAction(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor: string | null,
  ): Promise<EmployeeActionDetail> {
    const dto = validateUpdateEmployeeAction(input);
    const action = await this.requireAction(tenantId, companyId, id);
    this.assertPending(action, 'updated');
    this.assertVersion(action, dto.version);

    const employee = await this.requireEmployee(tenantId, companyId, action.employeeId);
    const previousValues = this.valuesFromAction(action);
    const values =
      dto.values !== undefined
        ? validateActionValues(action.actionType, dto.values)
        : previousValues;

    let effectiveDate = dto.effectiveDate ?? action.effectiveDate;
    if (
      dto.effectiveDate === undefined &&
      isSeparationType(action.actionType) &&
      action.effectiveDate === previousValues.lastWorkingDate
    ) {
      // Effective date was defaulted from the last working date — keep them aligned.
      effectiveDate = values.lastWorkingDate ?? effectiveDate;
    }

    let alignedFrom = action.policy?.alignedFrom ?? null;
    if (dto.effectiveDate !== undefined) {
      const aligned = await this.alignEffectiveDate(
        tenantId,
        companyId,
        action.actionType,
        effectiveDate,
      );
      effectiveDate = aligned.date;
      alignedFrom = aligned.alignedFrom;
    }

    const changeSet = await this.buildChangeSet(
      tenantId,
      companyId,
      employee,
      action.actionType,
      values,
      effectiveDate,
    );
    await this.attachTransferPolicy(tenantId, companyId, employee, action.actionType, changeSet, {
      alignedFrom,
    });
    await this.assertNoConflictingPendingAction(tenantId, companyId, employee.id, changeSet, id);

    await this.repo.transaction(async (tx) => {
      const updated = await this.repo.updatePendingWithVersion(
        tx,
        tenantId,
        companyId,
        id,
        dto.version,
        {
          effectiveDate,
          reason: dto.reason ?? action.reason,
          changeData: changeSet,
        },
      );
      if (!updated) throw this.staleVersionError();

      await this.repo.insertHistory(
        tx,
        this.historyRecord(tenantId, companyId, id, 'updated', 'pending', 'pending', null, actor),
      );
    });

    return this.getActionDetail(tenantId, companyId, id);
  }

  async cancelAction(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor: string | null,
  ): Promise<EmployeeActionDetail> {
    const dto = validateCancelEmployeeAction(input);
    const action = await this.requireAction(tenantId, companyId, id);
    this.assertPending(action, 'cancelled');
    this.assertVersion(action, dto.version);

    // Offboarding policy: a resignation can only be withdrawn within the configured window.
    if (action.actionType === 'resignation') {
      const policy = await this.settings.getOffboardingPolicy(tenantId, companyId);
      const submitted = action.requestDate ?? action.createdAt.toISOString().slice(0, 10);
      const lastDay = addDaysIso(submitted, policy.resignationWithdrawalWindowDays);
      if (this.today() > lastDay) {
        throw new ConflictError(
          `The ${policy.resignationWithdrawalWindowDays}-day withdrawal window for this resignation closed on ${lastDay}`,
          'WITHDRAWAL_WINDOW_CLOSED',
        );
      }
    }

    await this.repo.transaction(async (tx) => {
      const updated = await this.repo.updatePendingWithVersion(
        tx,
        tenantId,
        companyId,
        id,
        dto.version,
        {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancellationReason: dto.reason,
        },
      );
      if (!updated) throw this.staleVersionError();

      await this.repo.insertHistory(
        tx,
        this.historyRecord(
          tenantId,
          companyId,
          id,
          'cancelled',
          'pending',
          'cancelled',
          dto.reason,
          actor,
        ),
      );
    });

    return this.getActionDetail(tenantId, companyId, id);
  }

  /**
   * Applies a pending action to the canonical employee record. The action
   * status change, the employee update, and the history entry commit
   * together or not at all.
   */
  async applyAction(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor: string | null,
  ): Promise<EmployeeActionDetail> {
    const dto = validateApplyEmployeeAction(input);
    const action = await this.requireAction(tenantId, companyId, id);
    this.assertPending(action, 'applied');
    this.assertVersion(action, dto.version);

    if (action.effectiveDate > this.today()) {
      throw new ConflictError(
        `This action becomes effective on ${action.effectiveDate} and cannot be applied before then`,
        'NOT_YET_EFFECTIVE',
      );
    }

    if (action.policy?.requiresReleaseApproval && !action.policy.releaseApprovedAt) {
      throw new ConflictError(
        'The releasing manager must approve this transfer before it can be applied',
        'RELEASING_MANAGER_APPROVAL_REQUIRED',
      );
    }

    const employee = await this.requireEmployee(tenantId, companyId, action.employeeId);
    if (isSeparated(employee)) {
      throw new ConflictError(
        'This employee has already been separated; the action can no longer be applied',
        'EMPLOYEE_SEPARATED',
      );
    }

    // Stale check: the employee must still hold the values captured at request time.
    for (const fieldChange of action.changes) {
      if (this.currentValue(employee, fieldChange.field) !== fieldChange.from) {
        throw new ConflictError(
          'The employee record has changed since this action was requested. Cancel it and create a new action.',
          'STALE_ACTION',
        );
      }
    }

    await this.assertReferencesStillValid(tenantId, companyId, employee, action.changes);

    const employeeUpdate = Object.fromEntries(
      action.changes.map((fieldChange) => [fieldChange.field, fieldChange.to]),
    ) as EmploymentFieldUpdate;
    const lifecycle = TRANSFER_TYPES.includes(action.actionType)
      ? await this.settings.getLifecyclePolicy(tenantId, companyId)
      : null;
    const probationPolicy =
      action.actionType === 'confirm_employee'
        ? await this.settings.getProbationPolicy(tenantId, companyId)
        : null;

    const isExit = action.actionType === 'resignation' || action.actionType === 'termination';
    const exitPlan = isExit
      ? await this.leaveExit.plan(tenantId, companyId, employee.id, action.effectiveDate)
      : null;

    await this.repo.transaction(async (tx) => {
      const marked = await this.repo.updatePendingWithVersion(
        tx,
        tenantId,
        companyId,
        id,
        dto.version,
        {
          status: 'applied',
          appliedAt: new Date(),
        },
      );
      if (!marked) throw this.staleVersionError();

      const updated = await this.employeeRepo.updateEmploymentFields(
        tx,
        tenantId,
        companyId,
        employee.id,
        employeeUpdate,
      );
      if (!updated) {
        throw new ConflictError('Employee record could not be updated', 'STALE_ACTION');
      }

      // Transfers & Lifecycle: knock-on reassignments.
      const notes: string[] = [];
      if (probationPolicy?.autoGenerateLetter) {
        await this.repo.insertLetterDocument(tx, {
          id: `doc_${randomUUID()}`,
          tenantId,
          companyId,
          employeeId: employee.id,
          name: 'Confirmation Letter',
        });
        notes.push('Confirmation letter filed in Records');
      }
      if (
        lifecycle?.autoReassignShifts &&
        (action.actionType === 'department_change' || action.actionType === 'location_transfer')
      ) {
        const ended = await this.repo.endEmployeeShiftAssignments(
          tx,
          tenantId,
          companyId,
          employee.id,
          this.today(),
        );
        if (ended > 0) notes.push(`${ended} personal shift assignment(s) ended`);
      }
      if (
        lifecycle?.autoReassignLeaveApprover &&
        action.actionType === 'reporting_manager_change' &&
        employee.reportingManagerId &&
        typeof employeeUpdate.reportingManagerId === 'string'
      ) {
        const moved = await this.repo.reassignLeaveApprover(
          tx,
          tenantId,
          companyId,
          employee.reportingManagerId,
          employeeUpdate.reportingManagerId,
          employee.id,
        );
        if (moved > 0) notes.push(`${moved} open leave approval(s) re-assigned`);
      }

      if (exitPlan) {
        const settled = await this.leaveExit.settle(tx, {
          ...exitPlan,
          lastWorkingDate: action.effectiveDate,
          tenantId,
          companyId,
          employeeId: employee.id,
          offsetDays: action.policy?.notice?.leaveOffsetDays ?? 0,
          actionId: id,
          actorUserId: actor ?? 'system',
        });
        if (settled.cancelledRequests > 0) {
          notes.push(
            `${settled.cancelledRequests} leave request(s) after the last working day cancelled`,
          );
        }
        const agreed = action.policy?.notice?.leaveOffsetDays ?? 0;
        if (agreed > 0) {
          notes.push(`${settled.offsetDays} of ${agreed} notice day(s) taken from Annual Leave`);
        }
        if (settled.encashedDays > 0) {
          notes.push(`${settled.encashedDays} leave day(s) sent to payroll for encashment`);
        }
      }

      await this.repo.insertHistory(
        tx,
        this.historyRecord(
          tenantId,
          companyId,
          id,
          'applied',
          'pending',
          'applied',
          notes.length ? notes.join('; ') : null,
          actor,
        ),
      );
    });

    return this.getActionDetail(tenantId, companyId, id);
  }

  /**
   * Probation policy `auto_confirm`: employees whose probation end date has arrived are
   * confirmed through the normal confirm action (ledger, history, letter) without manual review.
   */
  async autoConfirmDueProbations(tenantId: string, companyId: string): Promise<number> {
    const policy = await this.settings.getProbationPolicy(tenantId, companyId);
    if (policy.confirmationMode !== 'auto_confirm') return 0;
    const due = await this.employeeRepo.listProbationDue(tenantId, companyId, this.today());
    let confirmed = 0;
    for (const row of due) {
      try {
        const created = await this.createAction(
          tenantId,
          companyId,
          {
            employeeId: row.id,
            actionType: 'confirm_employee',
            effectiveDate: row.probationEndDate,
            reason: 'Auto-confirmed at the end of probation (Probation policy)',
            values: {},
          },
          'system:auto-confirm',
        );
        await this.applyAction(
          tenantId,
          companyId,
          created.id,
          { version: created.version },
          'system:auto-confirm',
        );
        confirmed += 1;
      } catch {
        // A pending conflicting action or a stale record: leave it for manual handling.
      }
    }
    return confirmed;
  }

  /** Releasing manager sign-off on a pending transfer (Transfers & Lifecycle policy). */
  async approveRelease(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor: string | null,
  ): Promise<EmployeeActionDetail> {
    const dto = validateApplyEmployeeAction(input);
    const action = await this.requireAction(tenantId, companyId, id);
    this.assertPending(action, 'approved for release');
    this.assertVersion(action, dto.version);
    if (!action.policy?.requiresReleaseApproval) {
      throw new BadRequestError(
        'This action does not need releasing manager approval',
        'NO_RELEASE_APPROVAL_NEEDED',
      );
    }
    if (action.policy.releaseApprovedAt) return this.getActionDetail(tenantId, companyId, id);

    const changeSet: EmployeeActionChangeSet = {
      changes: action.changes,
      requestDate: action.requestDate,
      policy: {
        ...action.policy,
        releaseApprovedBy: actor,
        releaseApprovedAt: new Date().toISOString(),
      },
    };
    await this.repo.transaction(async (tx) => {
      const updated = await this.repo.updatePendingWithVersion(
        tx,
        tenantId,
        companyId,
        id,
        dto.version,
        { changeData: changeSet },
      );
      if (!updated) throw this.staleVersionError();
      await this.repo.insertHistory(
        tx,
        this.historyRecord(
          tenantId,
          companyId,
          id,
          'updated',
          'pending',
          'pending',
          'Releasing manager approved the transfer',
          actor,
        ),
      );
    });
    return this.getActionDetail(tenantId, companyId, id);
  }

  /** Transfers & Lifecycle → effective date alignment. */
  private async alignEffectiveDate(
    tenantId: string,
    companyId: string,
    actionType: EmployeeActionType,
    date: string,
  ): Promise<{ date: string; alignedFrom: string | null }> {
    if (!TRANSFER_TYPES.includes(actionType)) return { date, alignedFrom: null };
    const lifecycle = await this.settings.getLifecyclePolicy(tenantId, companyId);
    if (lifecycle.effectiveDateAlignment !== 'next_payroll_month') {
      return { date, alignedFrom: null };
    }
    const aligned = alignToNextPayrollMonth(date);
    return { date: aligned, alignedFrom: aligned === date ? null : date };
  }

  private async attachTransferPolicy(
    tenantId: string,
    companyId: string,
    employee: EmployeeDetails,
    actionType: EmployeeActionType,
    changeSet: EmployeeActionChangeSet,
    extra: { alignedFrom: string | null },
  ): Promise<void> {
    const policy: ActionPolicyMeta = { ...(changeSet.policy ?? {}) };
    if (extra.alignedFrom) policy.alignedFrom = extra.alignedFrom;
    if (actionType === 'department_change' || actionType === 'location_transfer') {
      const lifecycle = await this.settings.getLifecyclePolicy(tenantId, companyId);
      if (lifecycle.requireReleasingManagerApproval && employee.reportingManagerId) {
        policy.requiresReleaseApproval = true;
      }
    }
    if (Object.keys(policy).length > 0) changeSet.policy = policy;
  }

  // ==========================================================================
  // Business rules
  // ==========================================================================

  /**
   * Validates an action against the employee's current state and organization
   * masters, and captures old → new values (with labels) for every field it
   * will change.
   */
  private async buildChangeSet(
    tenantId: string,
    companyId: string,
    employee: EmployeeDetails,
    actionType: EmployeeActionType,
    values: EmployeeActionValues,
    effectiveDate: string,
  ): Promise<EmployeeActionChangeSet> {
    if (isSeparated(employee)) {
      throw new ConflictError(
        'This employee has already been separated; no further employment actions are allowed',
        'EMPLOYEE_SEPARATED',
      );
    }

    if (effectiveDate < employee.joiningDate) {
      throw new BadRequestError(
        `Effective date cannot be before the employee's joining date (${employee.joiningDate})`,
        'INVALID_EFFECTIVE_DATE',
      );
    }

    const changes: EmployeeFieldChange[] = [];

    switch (actionType) {
      case 'department_change': {
        const masters = await this.orgRepo.getMasters(tenantId, companyId);
        const department = this.requireMaster(
          masters.departments,
          values.departmentId!,
          'Department',
        );
        this.assertDiffers(department.id, employee.departmentId, 'department');
        changes.push(
          change(
            'departmentId',
            employee.departmentId,
            employee.departmentName,
            department.id,
            department.name,
          ),
        );

        if (values.designationId) {
          const designation = this.requireMaster(
            masters.designations,
            values.designationId,
            'Designation',
          );
          if (designation.id !== employee.designationId) {
            changes.push(
              change(
                'designationId',
                employee.designationId,
                employee.designationName,
                designation.id,
                designation.name,
              ),
            );
          }
        }

        if (values.reportingManagerId) {
          const reportingManager = await this.requireReportingManager(
            tenantId,
            companyId,
            employee,
            values.reportingManagerId,
          );
          if (reportingManager.id !== employee.reportingManagerId) {
            changes.push(
              change(
                'reportingManagerId',
                employee.reportingManagerId,
                employee.reportingManagerName,
                reportingManager.id,
                reportingManager.fullName,
              ),
            );
          }
        }
        break;
      }

      case 'designation_change': {
        const masters = await this.orgRepo.getMasters(tenantId, companyId);
        const designation = this.requireMaster(
          masters.designations,
          values.designationId!,
          'Designation',
        );
        this.assertDiffers(designation.id, employee.designationId, 'designation');
        changes.push(
          change(
            'designationId',
            employee.designationId,
            employee.designationName,
            designation.id,
            designation.name,
          ),
        );
        break;
      }

      case 'location_transfer': {
        const masters = await this.orgRepo.getMasters(tenantId, companyId);
        const location = this.requireMaster(masters.locations, values.locationId!, 'Location');
        this.assertDiffers(location.id, employee.locationId, 'location');
        changes.push(
          change(
            'locationId',
            employee.locationId,
            employee.locationName,
            location.id,
            location.name,
          ),
        );
        break;
      }

      case 'reporting_manager_change': {
        const reportingManager = await this.requireReportingManager(
          tenantId,
          companyId,
          employee,
          values.reportingManagerId!,
        );
        this.assertDiffers(reportingManager.id, employee.reportingManagerId, 'reporting manager');
        changes.push(
          change(
            'reportingManagerId',
            employee.reportingManagerId,
            employee.reportingManagerName,
            reportingManager.id,
            reportingManager.fullName,
          ),
        );
        break;
      }

      case 'employment_type_change': {
        const employmentType = values.employmentType!;
        this.assertDiffers(employmentType, employee.employmentType, 'employment type');
        changes.push(
          change(
            'employmentType',
            employee.employmentType,
            EMPLOYMENT_TYPE_LABELS[employee.employmentType],
            employmentType,
            EMPLOYMENT_TYPE_LABELS[employmentType],
          ),
        );
        break;
      }

      case 'confirm_employee': {
        this.assertOnProbation(employee);
        changes.push(
          change(
            'employmentStatus',
            'probation',
            EMPLOYMENT_STATUS_LABELS.probation,
            'active',
            EMPLOYMENT_STATUS_LABELS.active,
          ),
          change(
            'confirmationDate',
            employee.confirmationDate,
            employee.confirmationDate,
            effectiveDate,
            effectiveDate,
          ),
        );
        break;
      }

      case 'extend_probation': {
        this.assertOnProbation(employee);
        const newEnd = values.probationEndDate!;
        const currentEnd = employee.probationEndDate ?? employee.joiningDate;
        if (newEnd <= currentEnd) {
          throw new BadRequestError(
            `New probation end date must be after ${currentEnd}`,
            'INVALID_PROBATION_DATE',
          );
        }
        // Workforce Settings → Probation Policy limits
        const probationPolicy = await this.settings.getProbationPolicy(tenantId, companyId);
        const extensionDays = daysBetween(currentEnd, newEnd);
        if (extensionDays > probationPolicy.maxExtensionDays) {
          throw new BadRequestError(
            `Probation can be extended by at most ${probationPolicy.maxExtensionDays} days per the probation policy`,
            'PROBATION_EXTENSION_TOO_LONG',
          );
        }
        const priorExtensions = await this.repo.countApplied(
          tenantId,
          companyId,
          employee.id,
          'extend_probation',
        );
        if (priorExtensions >= probationPolicy.maxExtensionsAllowed) {
          throw new ConflictError(
            `The probation policy allows at most ${probationPolicy.maxExtensionsAllowed} extension(s); this employee has used them`,
            'PROBATION_EXTENSIONS_EXHAUSTED',
          );
        }
        changes.push(
          change(
            'probationEndDate',
            employee.probationEndDate,
            employee.probationEndDate,
            newEnd,
            newEnd,
          ),
        );
        break;
      }

      case 'employment_status_change': {
        const status = values.employmentStatus!;
        this.assertDiffers(status, employee.employmentStatus, 'employment status');
        if (employee.employmentStatus === 'probation' && status === 'active') {
          throw new BadRequestError(
            'Use the Confirm Employee action to end probation',
            'USE_CONFIRMATION',
          );
        }
        changes.push(
          change(
            'employmentStatus',
            employee.employmentStatus,
            EMPLOYMENT_STATUS_LABELS[employee.employmentStatus],
            status,
            EMPLOYMENT_STATUS_LABELS[status],
          ),
        );
        break;
      }

      case 'resignation':
      case 'termination': {
        const lastWorkingDate = values.lastWorkingDate!;
        if (lastWorkingDate < employee.joiningDate) {
          throw new BadRequestError(
            `Last working date cannot be before the employee's joining date (${employee.joiningDate})`,
            'INVALID_LAST_WORKING_DATE',
          );
        }
        if (effectiveDate < lastWorkingDate) {
          throw new BadRequestError(
            'Effective date cannot be before the last working date',
            'INVALID_EFFECTIVE_DATE',
          );
        }
        // Workforce Settings → Offboarding Policy: notice period
        let notice: NonNullable<ActionPolicyMeta['notice']> | null = null;
        if (actionType === 'resignation') {
          notice = await this.computeNotice(
            tenantId,
            companyId,
            employee,
            values.requestDate ?? this.today(),
            lastWorkingDate,
          );
        }
        const separatedStatus: EmploymentStatus =
          actionType === 'resignation' ? 'resigned' : 'terminated';
        changes.push(
          change(
            'employmentStatus',
            employee.employmentStatus,
            EMPLOYMENT_STATUS_LABELS[employee.employmentStatus],
            separatedStatus,
            EMPLOYMENT_STATUS_LABELS[separatedStatus],
          ),
          change(
            'lastWorkingDate',
            employee.lastWorkingDate,
            employee.lastWorkingDate,
            lastWorkingDate,
            lastWorkingDate,
          ),
        );
        return {
          changes,
          requestDate: values.requestDate ?? null,
          ...(notice ? { policy: { notice } } : {}),
        };
      }
    }

    return { changes };
  }

  /**
   * Notice requirement: probation → probation days; leadership designation → leadership days;
   * otherwise the employment type's default, else the confirmed-employee days. A shortfall can be
   * covered by notice buyout and/or unused leave, only where the policy allows it.
   */
  private async computeNotice(
    tenantId: string,
    companyId: string,
    employee: EmployeeDetails,
    requestDate: string,
    lastWorkingDate: string,
  ): Promise<NonNullable<ActionPolicyMeta['notice']>> {
    const policy = await this.settings.getOffboardingPolicy(tenantId, companyId);
    let requiredDays = policy.confirmedNoticeDays;
    let basis = 'confirmed';
    if (employee.employmentStatus === 'probation') {
      requiredDays = policy.probationNoticeDays;
      basis = 'probation';
    } else if (employee.designationName && LEADERSHIP_PATTERN.test(employee.designationName)) {
      requiredDays = policy.leadershipNoticeDays;
      basis = 'leadership';
    } else {
      const types = await this.settings.listEmploymentTypes(tenantId, companyId, false);
      const type = types.find((t) => t.code === EMPLOYMENT_TYPE_CODES[employee.employmentType]);
      if (type) {
        requiredDays = type.defaultNoticeDays;
        basis = `employment_type:${type.code}`;
      }
    }

    const servedDays = Math.max(0, daysBetween(requestDate, lastWorkingDate));
    const shortfallDays = Math.max(0, requiredDays - servedDays);
    let leaveOffsetDays = 0;
    let buyoutDays = 0;
    if (shortfallDays > 0) {
      if (policy.allowLeaveOffset) {
        const unused = await this.repo.unusedLeaveDays(
          tenantId,
          companyId,
          employee.id,
          this.today(),
        );
        leaveOffsetDays = Math.min(shortfallDays, Math.floor(unused));
      }
      buyoutDays = shortfallDays - leaveOffsetDays;
      if (buyoutDays > 0 && !policy.allowNoticeBuyout) {
        const earliest = addDaysIso(requestDate, requiredDays);
        throw new BadRequestError(
          `Notice period of ${requiredDays} days applies; the last working date must be on or after ${earliest}`,
          'NOTICE_PERIOD_NOT_SERVED',
        );
      }
    }
    return { basis, requiredDays, servedDays, shortfallDays, buyoutDays, leaveOffsetDays };
  }

  /** At apply time, referenced masters and managers must still be valid for the company. */
  private async assertReferencesStillValid(
    tenantId: string,
    companyId: string,
    employee: EmployeeDetails,
    changes: EmployeeFieldChange[],
  ): Promise<void> {
    const masterChanges = changes.filter((c) => MASTER_FIELDS.includes(c.field) && c.to);
    if (masterChanges.length > 0) {
      const masters = await this.orgRepo.getMasters(tenantId, companyId);
      const lists: Record<string, { items: MasterItem[]; label: string }> = {
        departmentId: { items: masters.departments, label: 'Department' },
        designationId: { items: masters.designations, label: 'Designation' },
        locationId: { items: masters.locations, label: 'Location' },
      };
      for (const masterChange of masterChanges) {
        const list = lists[masterChange.field]!;
        this.requireMaster(list.items, masterChange.to!, list.label);
      }
    }

    const managerChange = changes.find((c) => c.field === 'reportingManagerId' && c.to);
    if (managerChange) {
      await this.requireReportingManager(tenantId, companyId, employee, managerChange.to!);
    }
  }

  private async assertNoConflictingPendingAction(
    tenantId: string,
    companyId: string,
    employeeId: string,
    changeSet: EmployeeActionChangeSet,
    excludeActionId: string | null,
  ): Promise<void> {
    const fields = new Set(changeSet.changes.map((c) => c.field));
    const pending = await this.repo.listPendingForEmployee(tenantId, companyId, employeeId);
    const conflicting = pending.find(
      (action) => action.id !== excludeActionId && action.changes.some((c) => fields.has(c.field)),
    );

    if (conflicting) {
      throw new ConflictError(
        'A pending action already changes the same employee details. Apply or cancel it first.',
        'PENDING_ACTION_EXISTS',
      );
    }
  }

  private requireMaster(items: MasterItem[], id: string, label: string): MasterItem {
    const item = items.find((candidate) => candidate.id === id);
    if (!item) {
      throw new BadRequestError(
        `${label} '${id}' does not exist or does not belong to this company`,
        `INVALID_${label.toUpperCase()}`,
      );
    }
    return item;
  }

  private async requireReportingManager(
    tenantId: string,
    companyId: string,
    employee: EmployeeDetails,
    managerId: string,
  ): Promise<EmployeeDetails> {
    if (managerId === employee.id) {
      throw new BadRequestError(
        'An employee cannot report to themselves',
        'INVALID_REPORTING_MANAGER',
      );
    }

    const reportingManager = await this.employeeRepo.getById(tenantId, companyId, managerId);
    if (!reportingManager) {
      throw new BadRequestError(
        `Reporting manager '${managerId}' does not exist or does not belong to this company`,
        'INVALID_REPORTING_MANAGER',
      );
    }
    if (isSeparated(reportingManager)) {
      throw new BadRequestError(
        'A separated employee cannot be assigned as reporting manager',
        'INVALID_REPORTING_MANAGER',
      );
    }

    // Reject reporting cycles: walk up from the proposed manager.
    let cursor = reportingManager.reportingManagerId;
    for (let depth = 0; cursor && depth < MAX_REPORTING_CHAIN_DEPTH; depth += 1) {
      if (cursor === employee.id) {
        throw new BadRequestError(
          'This reporting manager would create a reporting cycle',
          'INVALID_REPORTING_MANAGER',
        );
      }
      const next = await this.employeeRepo.getById(tenantId, companyId, cursor);
      cursor = next?.reportingManagerId ?? null;
    }

    return reportingManager;
  }

  private assertDiffers(next: string, current: string | null, label: string): void {
    if (next === current) {
      throw new BadRequestError(
        `The new ${label} is the same as the current ${label}`,
        'NO_CHANGE',
      );
    }
  }

  private assertOnProbation(employee: EmployeeDetails): void {
    if (employee.employmentStatus !== 'probation') {
      throw new ConflictError('This employee is not on probation', 'EMPLOYEE_NOT_ON_PROBATION');
    }
  }

  private assertPending(action: EmployeeActionListItem, verb: string): void {
    if (action.status !== 'pending') {
      throw new ConflictError(
        `A ${action.status} action cannot be ${verb}`,
        'INVALID_ACTION_TRANSITION',
      );
    }
  }

  private assertVersion(action: EmployeeActionListItem, version: number): void {
    if (action.version !== version) {
      throw this.staleVersionError();
    }
  }

  private staleVersionError(): ConflictError {
    return new ConflictError(
      'This action was modified by another request. Reload and try again.',
      'STALE_VERSION',
    );
  }

  private currentValue(employee: EmployeeDetails, field: ChangeableEmployeeField): string | null {
    return employee[field] ?? null;
  }

  /** Reconstructs the requested values of a stored action (for partial updates). */
  private valuesFromAction(action: EmployeeActionListItem): EmployeeActionValues {
    const rule = ACTION_VALUE_RULES[action.actionType];
    const allowed = new Set<string>([...rule.required, ...rule.optional]);
    const values: Record<string, string> = {};
    for (const fieldChange of action.changes) {
      if (allowed.has(fieldChange.field) && fieldChange.to) {
        values[fieldChange.field] = fieldChange.to;
      }
    }
    if (allowed.has('requestDate') && action.requestDate) {
      values.requestDate = action.requestDate;
    }
    return values as EmployeeActionValues;
  }

  private async requireAction(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<EmployeeActionListItem> {
    const action = await this.repo.getById(tenantId, companyId, id);
    if (!action) {
      throw new NotFoundError(`Employee action not found for ID: ${id}`);
    }
    return action;
  }

  private async requireEmployee(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<EmployeeDetails> {
    const employee = await this.employeeRepo.getById(tenantId, companyId, employeeId);
    if (!employee) {
      throw new NotFoundError(`Employee not found for ID: ${employeeId}`);
    }
    return employee;
  }

  private historyRecord(
    tenantId: string,
    companyId: string,
    actionId: string,
    event: EmployeeActionHistoryEvent,
    fromStatus: EmployeeActionStatus | null,
    toStatus: EmployeeActionStatus,
    notes: string | null,
    actor: string | null,
  ): NewEmployeeActionHistory {
    return {
      id: `eah_${Date.now()}_${randomUUID().slice(0, 8)}`,
      tenantId,
      companyId,
      actionId,
      event,
      fromStatus,
      toStatus,
      notes,
      actor,
      createdAt: new Date(),
    };
  }
}
