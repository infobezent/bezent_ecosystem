import {
  ShiftRepository,
  shiftRepository,
  type ShiftDbExecutor,
} from '../repository/shift.repository.js';
import {
  ShiftResolutionService,
  shiftResolutionService,
  selectEffectiveAssignment,
} from './shiftResolution.service.js';
import { AuditService } from '../../../../platform/audit/service/audit.service.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  BadRequestError,
} from '../../../../app/errors/AppError.js';
import type {
  CreateShiftDto,
  UpdateShiftDto,
  ShiftFilterQuery,
  CreateShiftAssignmentDto,
  UpdateShiftAssignmentDto,
  EndShiftAssignmentDto,
  AssignmentFilterQuery,
  ResolvedShiftDetail,
  EnrichedShiftAssignment,
  ShiftAssignmentScope,
} from '../types/shift.types.js';
import type { HrmsShift, HrmsShiftAssignment } from '../../../../db/schema.js';
import {
  validateCreateShift,
  validateUpdateShift,
  validateCreateAssignment,
  validateUpdateAssignment,
  validateEndAssignment,
  validateReassignAssignment,
} from '../validation/shift.schema.js';
import { addDays, localDateInTimeZone } from '../utils/shiftDates.js';
import { DEFAULT_COMPANY_SHIFTS } from '../../attendance/repository/attendanceSettings.repository.js';

/** Shift fields that change how attendance is calculated for employees on the shift. */
function shiftTimingsChanged(before: HrmsShift, after: HrmsShift): boolean {
  return (
    before.startTime !== after.startTime ||
    before.endTime !== after.endTime ||
    before.breakMinutes !== after.breakMinutes ||
    before.lunchMinutes !== after.lunchMinutes ||
    before.graceMinutes !== after.graceMinutes ||
    JSON.stringify(before.workingDays) !== JSON.stringify(after.workingDays)
  );
}

function assignmentTargetId(assignment: HrmsShiftAssignment): string {
  return assignment.employeeId || assignment.departmentId || assignment.locationId || '';
}

export class ShiftService {
  constructor(
    private readonly repo: ShiftRepository = shiftRepository,
    private readonly resolutionService: ShiftResolutionService = shiftResolutionService,
    private readonly auditService: AuditService = new AuditService(),
  ) {}

  // ---------------------------------------------------------------------------
  // Shift Definitions
  // ---------------------------------------------------------------------------

  async createShift(
    tenantId: string,
    companyId: string,
    input: unknown,
    userId?: string,
  ): Promise<HrmsShift> {
    const validated = validateCreateShift(input);

    const existingCode = await this.repo.getShiftByCode(tenantId, companyId, validated.code);
    if (existingCode) {
      throw new ConflictError(
        `A shift with code '${validated.code}' already exists in this company`,
      );
    }

    const shift = await this.repo.createShift({
      id: validated.id || undefined,
      tenantId,
      companyId,
      name: validated.name,
      code: validated.code,
      description: validated.description,
      startTime: validated.startTime,
      endTime: validated.endTime,
      workingDays: validated.workingDays,
      breakMinutes: validated.breakMinutes ?? 60,
      lunchMinutes: validated.lunchMinutes ?? 30,
      graceMinutes: validated.graceMinutes ?? 15,
      color: validated.color ?? '#2563EB',
      isActive: validated.isActive !== false,
      createdBy: userId,
      updatedBy: userId,
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift.created',
      targetType: 'shift',
      targetId: shift.id,
      metadata: {
        name: shift.name,
        code: shift.code,
        startTime: shift.startTime,
        endTime: shift.endTime,
        isOvernight: shift.isOvernight,
      },
    });

    return shift;
  }

  async getShiftById(tenantId: string, companyId: string, id: string): Promise<HrmsShift> {
    const shift = await this.repo.getShiftById(tenantId, companyId, id);
    if (!shift) {
      throw new NotFoundError(`Shift with ID '${id}' was not found`);
    }
    return shift;
  }

  async listShifts(
    tenantId: string,
    companyId: string,
    query: ShiftFilterQuery = {},
  ): Promise<{ items: HrmsShift[]; total: number }> {
    // If company has no shifts seeded yet, seed defaults from DEFAULT_COMPANY_SHIFTS
    let result = await this.repo.listShifts(tenantId, companyId, query);
    if (
      result.total === 0 &&
      (!query.search || !query.search.trim()) &&
      (!query.status || query.status === 'all')
    ) {
      await this.seedDefaultCompanyShifts(tenantId, companyId);
      result = await this.repo.listShifts(tenantId, companyId, query);
    }
    return result;
  }

  async updateShift(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    userId?: string,
  ): Promise<HrmsShift> {
    const validated = validateUpdateShift(input);
    const existing = await this.getShiftById(tenantId, companyId, id);

    if (validated.code && validated.code !== existing.code) {
      const codeClash = await this.repo.getShiftByCode(tenantId, companyId, validated.code);
      if (codeClash && codeClash.id !== id) {
        throw new ConflictError(`A shift with code '${validated.code}' already exists`);
      }
    }

    const updated = await this.repo.transaction(async (tx) => {
      const row = await this.repo.updateShift(
        tenantId,
        companyId,
        id,
        { ...validated, updatedBy: userId },
        tx,
      );
      if (!row) {
        throw new NotFoundError(`Shift with ID '${id}' was not found`);
      }

      // Employees on this shift get its new timings (and name) in their working hours.
      const timingsChanged = shiftTimingsChanged(existing, row);
      if (timingsChanged || existing.name !== row.name) {
        await this.repo.syncWorkSchedulesForShift(tenantId, companyId, existing, row, tx);
      }
      if (timingsChanged) {
        await this.repo.markMonthlySummariesStale(tenantId, companyId, tx);
      }
      return row;
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift.updated',
      targetType: 'shift',
      targetId: id,
      metadata: {
        previous: {
          name: existing.name,
          code: existing.code,
          startTime: existing.startTime,
          endTime: existing.endTime,
          isActive: existing.isActive,
        },
        current: {
          name: updated.name,
          code: updated.code,
          startTime: updated.startTime,
          endTime: updated.endTime,
          isActive: updated.isActive,
        },
      },
    });

    return updated;
  }

  async setShiftStatus(
    tenantId: string,
    companyId: string,
    id: string,
    isActive: boolean,
    userId?: string,
  ): Promise<HrmsShift> {
    const existing = await this.getShiftById(tenantId, companyId, id);
    const updated = await this.repo.updateShift(tenantId, companyId, id, {
      isActive,
      updatedBy: userId,
    });
    if (!updated) {
      throw new NotFoundError(`Shift with ID '${id}' was not found`);
    }

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift.status_changed',
      targetType: 'shift',
      targetId: id,
      metadata: {
        previousActive: existing.isActive,
        currentActive: updated.isActive,
      },
    });

    return updated;
  }

  async deleteShift(
    tenantId: string,
    companyId: string,
    id: string,
    userId?: string,
  ): Promise<boolean> {
    const existing = await this.getShiftById(tenantId, companyId, id);

    // Prevent deletion if active assignments reference this shift
    const assignments = await this.repo.listAssignments(tenantId, companyId, {
      shiftId: id,
      status: 'active',
      limit: 1,
    });
    if (assignments.total > 0) {
      throw new ConflictError(
        'Cannot delete shift while active shift assignments are currently assigned to it',
      );
    }

    await this.repo.deleteShift(tenantId, companyId, id);

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift.deleted',
      targetType: 'shift',
      targetId: id,
      metadata: {
        name: existing.name,
        code: existing.code,
      },
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // Shift Assignments
  // ---------------------------------------------------------------------------

  async createAssignment(
    tenantId: string,
    companyId: string,
    input: unknown,
    userId?: string,
  ): Promise<HrmsShiftAssignment> {
    const validated = validateCreateAssignment(input);

    // 1. Verify shift existence & tenancy
    const shift = await this.getShiftById(tenantId, companyId, validated.shiftId);
    if (!shift.isActive) {
      throw new BadRequestError(`Cannot assign inactive shift '${shift.name}'`);
    }

    // 2. Validate target existence within company
    const targetId = validated.targetId!;
    if (validated.assignmentScope === 'employee') {
      const org = await this.repo.getEmployeeWithOrg(tenantId, companyId, targetId);
      if (!org) {
        throw new NotFoundError(`Employee '${targetId}' was not found in this company`);
      }
    } else if (validated.assignmentScope === 'department') {
      const dept = await this.repo.getDepartment(tenantId, companyId, targetId);
      if (!dept) {
        throw new NotFoundError(`Department '${targetId}' was not found in this company`);
      }
    } else if (validated.assignmentScope === 'location') {
      const loc = await this.repo.getLocation(tenantId, companyId, targetId);
      if (!loc) {
        throw new NotFoundError(`Location '${targetId}' was not found in this company`);
      }
    }

    const assignment = await this.repo.transaction(async (tx) => {
      // 3. Check for overlapping active assignments
      const overlaps = await this.repo.findOverlappingAssignments(
        tenantId,
        companyId,
        validated.assignmentScope,
        targetId,
        validated.effectiveStartDate,
        validated.effectiveEndDate ?? null,
        undefined,
        tx,
      );

      if (overlaps.length > 0) {
        throw new ConflictError(
          `Active shift assignment already exists for this ${validated.assignmentScope} within the specified effective period (${validated.effectiveStartDate} to ${validated.effectiveEndDate || 'Indefinite'})`,
        );
      }

      // 4. Create assignment
      const created = await this.repo.createAssignment(
        {
          tenantId,
          companyId,
          shiftId: validated.shiftId,
          assignmentScope: validated.assignmentScope,
          employeeId: validated.employeeId ?? null,
          departmentId: validated.departmentId ?? null,
          locationId: validated.locationId ?? null,
          effectiveStartDate: validated.effectiveStartDate,
          effectiveEndDate: validated.effectiveEndDate ?? null,
          isActive: validated.isActive !== false,
          notes: validated.notes,
          createdBy: userId,
          updatedBy: userId,
        },
        tx,
      );

      // 5. Working hours follow the shift that applies today
      await this.syncWorkSchedulesForTarget(
        tenantId,
        companyId,
        validated.assignmentScope,
        targetId,
        { executor: tx },
      );
      return created;
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift_assignment.created',
      targetType: 'shift_assignment',
      targetId: assignment.id,
      metadata: {
        shiftId: assignment.shiftId,
        scope: assignment.assignmentScope,
        effectiveStartDate: assignment.effectiveStartDate,
        effectiveEndDate: assignment.effectiveEndDate,
      },
    });

    return assignment;
  }

  async getAssignmentById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<HrmsShiftAssignment> {
    const asgn = await this.repo.getAssignmentById(tenantId, companyId, id);
    if (!asgn) {
      throw new NotFoundError(`Shift assignment '${id}' was not found`);
    }
    return asgn;
  }

  async listAssignments(
    tenantId: string,
    companyId: string,
    query: AssignmentFilterQuery = {},
  ): Promise<{ items: EnrichedShiftAssignment[]; total: number }> {
    return this.repo.listAssignments(tenantId, companyId, query);
  }

  async updateAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    userId?: string,
  ): Promise<HrmsShiftAssignment> {
    const validated = validateUpdateAssignment(input);
    const existing = await this.getAssignmentById(tenantId, companyId, id);

    const targetId = assignmentTargetId(existing);
    const newStart = validated.effectiveStartDate ?? existing.effectiveStartDate;
    const newEnd =
      validated.effectiveEndDate !== undefined
        ? validated.effectiveEndDate
        : existing.effectiveEndDate;

    if (validated.shiftId && validated.shiftId !== existing.shiftId) {
      const shift = await this.getShiftById(tenantId, companyId, validated.shiftId);
      if (!shift.isActive) {
        throw new BadRequestError(`Cannot assign inactive shift '${shift.name}'`);
      }
    }

    const updated = await this.repo.transaction(async (tx) => {
      if (newStart || newEnd !== undefined) {
        const overlaps = await this.repo.findOverlappingAssignments(
          tenantId,
          companyId,
          existing.assignmentScope,
          targetId,
          newStart,
          newEnd ?? null,
          id,
          tx,
        );
        if (overlaps.length > 0) {
          throw new ConflictError('Updated assignment period overlaps with an existing assignment');
        }
      }

      const row = await this.repo.updateAssignment(
        tenantId,
        companyId,
        id,
        { ...validated, updatedBy: userId },
        tx,
      );
      if (!row) {
        throw new NotFoundError(`Shift assignment '${id}' was not found`);
      }

      await this.syncWorkSchedulesForTarget(
        tenantId,
        companyId,
        existing.assignmentScope,
        targetId,
        { executor: tx },
      );
      return row;
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift_assignment.updated',
      targetType: 'shift_assignment',
      targetId: id,
      metadata: {
        previous: {
          shiftId: existing.shiftId,
          effectiveStartDate: existing.effectiveStartDate,
          effectiveEndDate: existing.effectiveEndDate,
        },
        current: {
          shiftId: updated.shiftId,
          effectiveStartDate: updated.effectiveStartDate,
          effectiveEndDate: updated.effectiveEndDate,
        },
      },
    });

    return updated;
  }

  async endAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    userId?: string,
  ): Promise<HrmsShiftAssignment> {
    const validated = validateEndAssignment(input);
    const existing = await this.getAssignmentById(tenantId, companyId, id);

    if (validated.effectiveEndDate < existing.effectiveStartDate) {
      throw new ValidationError('End date cannot precede assignment effective start date');
    }

    const updated = await this.repo.transaction(async (tx) => {
      const row = await this.repo.endAssignment(
        tenantId,
        companyId,
        id,
        validated.effectiveEndDate,
        userId,
        tx,
      );
      if (!row) {
        throw new NotFoundError(`Shift assignment '${id}' was not found`);
      }

      await this.syncWorkSchedulesForTarget(
        tenantId,
        companyId,
        existing.assignmentScope,
        assignmentTargetId(existing),
        { executor: tx },
      );
      return row;
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift_assignment.ended',
      targetType: 'shift_assignment',
      targetId: id,
      metadata: {
        previousEndDate: existing.effectiveEndDate,
        effectiveEndDate: updated.effectiveEndDate,
      },
    });

    return updated;
  }

  /**
   * Moves the assignment's employee, department or location to another shift from a date.
   * The current assignment ends the day before; when the date is its first day, the new
   * shift replaces it in place. Both happen in one transaction with the working hours.
   */
  async reassignAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    userId?: string,
  ): Promise<{ previous: HrmsShiftAssignment; assignment: HrmsShiftAssignment }> {
    const validated = validateReassignAssignment(input);
    const existing = await this.getAssignmentById(tenantId, companyId, id);

    if (!existing.isActive) {
      throw new BadRequestError('Only an active shift assignment can be reassigned');
    }
    const start = validated.effectiveStartDate;
    if (start < existing.effectiveStartDate) {
      throw new ValidationError(
        `The new shift must start on or after ${existing.effectiveStartDate}, when this assignment starts`,
      );
    }
    if (existing.effectiveEndDate && start > existing.effectiveEndDate) {
      throw new ValidationError(
        `This assignment ends on ${existing.effectiveEndDate}. Assign a new shift for dates after that instead`,
      );
    }
    if (validated.shiftId === existing.shiftId) {
      throw new ValidationError('This assignment is already on that shift');
    }

    const shift = await this.getShiftById(tenantId, companyId, validated.shiftId);
    if (!shift.isActive) {
      throw new BadRequestError(`Cannot assign inactive shift '${shift.name}'`);
    }

    const targetId = assignmentTargetId(existing);
    const end = validated.effectiveEndDate;

    const result = await this.repo.transaction(async (tx) => {
      const overlaps = await this.repo.findOverlappingAssignments(
        tenantId,
        companyId,
        existing.assignmentScope,
        targetId,
        start,
        end,
        existing.id,
        tx,
      );
      if (overlaps.length > 0) {
        throw new ConflictError(
          `Another shift assignment already covers this ${existing.assignmentScope} between ${start} and ${end || 'Indefinite'}`,
        );
      }

      let previous: HrmsShiftAssignment | null;
      let assignment: HrmsShiftAssignment | null;
      if (start === existing.effectiveStartDate) {
        // The new shift applies from this assignment's first day: change it in place.
        assignment = await this.repo.updateAssignment(
          tenantId,
          companyId,
          id,
          {
            shiftId: validated.shiftId,
            effectiveEndDate: end,
            notes: validated.notes ?? existing.notes,
            updatedBy: userId,
          },
          tx,
        );
        previous = existing;
      } else {
        previous = await this.repo.endAssignment(
          tenantId,
          companyId,
          id,
          addDays(start, -1),
          userId,
          tx,
        );
        assignment = await this.repo.createAssignment(
          {
            tenantId,
            companyId,
            shiftId: validated.shiftId,
            assignmentScope: existing.assignmentScope,
            employeeId: existing.employeeId,
            departmentId: existing.departmentId,
            locationId: existing.locationId,
            effectiveStartDate: start,
            effectiveEndDate: end,
            isActive: true,
            notes: validated.notes,
            createdBy: userId,
            updatedBy: userId,
          },
          tx,
        );
      }
      if (!previous || !assignment) {
        throw new NotFoundError(`Shift assignment '${id}' was not found`);
      }

      await this.syncWorkSchedulesForTarget(
        tenantId,
        companyId,
        existing.assignmentScope,
        targetId,
        { executor: tx },
      );
      return { previous, assignment };
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift_assignment.reassigned',
      targetType: 'shift_assignment',
      targetId: result.assignment.id,
      metadata: {
        scope: existing.assignmentScope,
        previousAssignmentId: existing.id,
        previousShiftId: existing.shiftId,
        shiftId: result.assignment.shiftId,
        effectiveStartDate: result.assignment.effectiveStartDate,
        effectiveEndDate: result.assignment.effectiveEndDate,
      },
    });

    return result;
  }

  async deleteAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    userId?: string,
  ): Promise<boolean> {
    const existing = await this.getAssignmentById(tenantId, companyId, id);
    await this.repo.transaction(async (tx) => {
      await this.repo.deleteAssignment(tenantId, companyId, id, tx);
      await this.syncWorkSchedulesForTarget(
        tenantId,
        companyId,
        existing.assignmentScope,
        assignmentTargetId(existing),
        { executor: tx },
      );
    });

    await this.auditService.logEvent({
      actorUserId: userId,
      tenantId,
      companyId,
      action: 'shift_assignment.deleted',
      targetType: 'shift_assignment',
      targetId: id,
      metadata: {
        shiftId: existing.shiftId,
        scope: existing.assignmentScope,
      },
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // Working hours (employee_work_schedules)
  // ---------------------------------------------------------------------------

  /**
   * Writes the shift that applies today (or on `options.date`) into the working hours of
   * the employee, or of everyone in the department or work location. Employees with no
   * assignment covering that date keep their working hours. Returns how many were updated.
   */
  async syncWorkSchedulesForTarget(
    tenantId: string,
    companyId: string,
    scope: ShiftAssignmentScope,
    targetId: string,
    options: { executor?: ShiftDbExecutor; date?: string } = {},
  ): Promise<number> {
    if (!targetId) return 0;
    const { executor } = options;
    const today =
      options.date ??
      localDateInTimeZone(
        new Date(),
        await this.repo.getCompanyTimezone(tenantId, companyId, executor),
      );
    const employeeIds =
      scope === 'employee'
        ? [targetId]
        : await this.repo.listEmployeeIdsForScope(tenantId, companyId, scope, targetId, executor);

    let updated = 0;
    for (const employeeId of employeeIds) {
      if (await this.syncEmployeeWorkSchedule(tenantId, companyId, employeeId, today, executor)) {
        updated += 1;
      }
    }
    return updated;
  }

  /**
   * Writes the shift that applies to the employee on `date` (own, department or location
   * assignment, as attendance resolves it) into their working hours. Returns false when
   * no assignment applies, leaving the working hours as they are.
   */
  async syncEmployeeWorkSchedule(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
    executor?: ShiftDbExecutor,
  ): Promise<boolean> {
    const org = await this.repo.getEmployeeWithOrg(tenantId, companyId, employeeId, executor);
    if (!org) return false;

    const departmentId = org.employee.departmentId ?? null;
    const locationId = org.employee.locationId ?? null;
    const active = await this.repo.getActiveAssignmentsForDate(
      tenantId,
      companyId,
      date,
      employeeId,
      departmentId,
      locationId,
      executor,
    );
    const effective = selectEffectiveAssignment(active, departmentId, locationId);
    if (!effective) return false;

    await this.repo.upsertEmployeeWorkSchedule(
      tenantId,
      companyId,
      employeeId,
      effective.assignment.shift,
      executor,
    );
    return true;
  }

  // ---------------------------------------------------------------------------
  // Shift Resolution
  // ---------------------------------------------------------------------------

  async resolveEmployeeShift(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
    punchInTime?: string,
    enableAutoShiftAllocation?: boolean,
    shiftMatchingWindowMinutes?: number,
  ): Promise<ResolvedShiftDetail> {
    return this.resolutionService.resolveEmployeeShift(
      tenantId,
      companyId,
      employeeId,
      date,
      punchInTime,
      enableAutoShiftAllocation,
      shiftMatchingWindowMinutes,
    );
  }

  // ---------------------------------------------------------------------------
  // Seeding Helpers
  // ---------------------------------------------------------------------------

  private async seedDefaultCompanyShifts(tenantId: string, companyId: string): Promise<void> {
    for (const s of DEFAULT_COMPANY_SHIFTS) {
      await this.repo
        .createShift({
          id: s.id,
          tenantId,
          companyId,
          name: s.name,
          code: s.code,
          description: s.description,
          startTime: s.startTime,
          endTime: s.endTime,
          workingDays: s.workingDays,
          breakMinutes: s.breakMinutes,
          lunchMinutes: s.lunchMinutes,
          graceMinutes: s.graceMinutes,
          isOvernight: s.isOvernight,
          color: s.color || '#2563EB',
          isActive: s.isActive,
        })
        .catch(() => null); // Ignore if exists
    }
  }
}

export const shiftService = new ShiftService();
