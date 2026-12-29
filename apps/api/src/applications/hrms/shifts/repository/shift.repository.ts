import {
  eq,
  and,
  desc,
  asc,
  like,
  or,
  count,
  sql,
  inArray,
  isNull,
  notInArray,
  gte,
  lte,
  type SQL,
} from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  hrmsShifts,
  hrmsShiftAssignments,
  employees,
  departments,
  locations,
  employeeWorkSchedules,
  attendanceGeneralSettings,
  attendanceMonthlySummaries,
  type HrmsShift,
  type NewHrmsShift,
  type HrmsShiftAssignment,
  type NewHrmsShiftAssignment,
  type Employee,
  type Department,
  type Location,
  type EmployeeWorkSchedule,
} from '../../../../db/schema.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import type {
  ShiftFilterQuery,
  AssignmentFilterQuery,
  ShiftAssignmentScope,
  EnrichedShiftAssignment,
} from '../types/shift.types.js';
import { timeToMinutes } from '../validation/shift.schema.js';
import { parseWeeklyOffConfigFromWorkingDays } from '../utils/weeklyOff.js';
import {
  attendanceSettingsRepository,
  DEFAULT_COMPANY_SHIFTS,
} from '../../attendance/repository/attendanceSettings.repository.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type DbExecutor = Db | Tx;
export type ShiftDbExecutor = DbExecutor;

/** Employment statuses whose working hours no longer change (the employee has left). */
const LEFT_EMPLOYMENT_STATUSES = ['terminated', 'resigned'] as const;

/** An assignment that starts or ends near a date, as the daily schedule sweep needs it. */
export type AssignmentBoundary = Pick<
  HrmsShiftAssignment,
  | 'tenantId'
  | 'companyId'
  | 'assignmentScope'
  | 'employeeId'
  | 'departmentId'
  | 'locationId'
  | 'effectiveStartDate'
  | 'effectiveEndDate'
>;

export class ShiftRepository {
  // ---------------------------------------------------------------------------
  // Shift Definitions
  // ---------------------------------------------------------------------------

  /** Stores the company's default shifts as rows before the first change; see the settings repository. */
  async ensureCompanyShiftsPersisted(
    tenantId: string,
    companyId: string,
  ): Promise<Map<string, string>> {
    return attendanceSettingsRepository.ensureCompanyShiftsPersisted(tenantId, companyId);
  }

  async createShift(
    data: Omit<NewHrmsShift, 'id'> & { id?: string },
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShift> {
    const id = data.id || generateSurrogateId('shift');
    const isOvernight =
      data.isOvernight ?? timeToMinutes(data.endTime) < timeToMinutes(data.startTime);

    await executor.insert(hrmsShifts).values({
      ...data,
      id,
      isOvernight,
    });

    const shift = await this.getShiftById(data.tenantId, data.companyId, id, executor);
    if (!shift) throw new Error('Failed to retrieve newly created shift');
    return shift;
  }

  async getShiftById(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShift | null> {
    const [row] = await executor
      .select()
      .from(hrmsShifts)
      .where(
        and(
          eq(hrmsShifts.id, id),
          eq(hrmsShifts.tenantId, tenantId),
          eq(hrmsShifts.companyId, companyId),
        ),
      )
      .limit(1);
    if (row) return row;

    const defaultShift = DEFAULT_COMPANY_SHIFTS.find((s) => s.id === id);
    if (defaultShift) {
      const now = new Date();
      return {
        id: defaultShift.id,
        tenantId,
        companyId,
        name: defaultShift.name,
        code: defaultShift.code,
        description: defaultShift.description ?? null,
        startTime: defaultShift.startTime,
        endTime: defaultShift.endTime,
        workingDays: defaultShift.workingDays,
        weeklyOffConfig:
          defaultShift.weeklyOffConfig ??
          parseWeeklyOffConfigFromWorkingDays(defaultShift.workingDays),
        breakMinutes: defaultShift.breakMinutes,
        lunchMinutes: defaultShift.lunchMinutes,
        graceMinutes: defaultShift.graceMinutes,
        isOvernight: defaultShift.isOvernight,
        color: defaultShift.color ?? '#2563EB',
        isActive: defaultShift.isActive,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      };
    }

    return null;
  }

  async getShiftByCode(
    tenantId: string,
    companyId: string,
    code: string,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShift | null> {
    const [row] = await executor
      .select()
      .from(hrmsShifts)
      .where(
        and(
          eq(hrmsShifts.code, code.toUpperCase().trim()),
          eq(hrmsShifts.tenantId, tenantId),
          eq(hrmsShifts.companyId, companyId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async listShifts(
    tenantId: string,
    companyId: string,
    query: ShiftFilterQuery = {},
    executor: DbExecutor = getDb(),
  ): Promise<{ items: HrmsShift[]; total: number }> {
    const conditions: SQL[] = [
      eq(hrmsShifts.tenantId, tenantId),
      eq(hrmsShifts.companyId, companyId),
    ];

    if (query.status === 'active') {
      conditions.push(eq(hrmsShifts.isActive, true));
    } else if (query.status === 'inactive') {
      conditions.push(eq(hrmsShifts.isActive, false));
    }

    if (query.search?.trim()) {
      const q = `%${query.search.trim()}%`;
      conditions.push(
        or(like(hrmsShifts.name, q), like(hrmsShifts.code, q), like(hrmsShifts.description, q))!,
      );
    }

    const whereClause = and(...conditions);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));
    const offset = Math.max(0, Number(query.offset) || 0);

    const [totalRow] = await executor
      .select({ total: count() })
      .from(hrmsShifts)
      .where(whereClause);

    const items = await executor
      .select()
      .from(hrmsShifts)
      .where(whereClause)
      .orderBy(asc(hrmsShifts.name))
      .limit(limit)
      .offset(offset);

    // If database table has no shift records yet, provide company default shifts
    if (items.length === 0 && offset === 0 && !query.search && query.status !== 'inactive') {
      const now = new Date();
      const defaultShifts: HrmsShift[] = DEFAULT_COMPANY_SHIFTS.map((s) => ({
        id: s.id,
        tenantId,
        companyId,
        name: s.name,
        code: s.code,
        description: s.description ?? null,
        startTime: s.startTime,
        endTime: s.endTime,
        workingDays: s.workingDays,
        weeklyOffConfig: s.weeklyOffConfig ?? parseWeeklyOffConfigFromWorkingDays(s.workingDays),
        breakMinutes: s.breakMinutes,
        lunchMinutes: s.lunchMinutes,
        graceMinutes: s.graceMinutes,
        isOvernight: s.isOvernight,
        color: s.color ?? '#2563EB',
        isActive: s.isActive,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      }));
      return {
        items: defaultShifts,
        total: defaultShifts.length,
      };
    }

    return {
      items,
      total: totalRow?.total ?? items.length,
    };
  }

  async updateShift(
    tenantId: string,
    companyId: string,
    id: string,
    patch: Partial<NewHrmsShift>,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShift | null> {
    const existing = await this.getShiftById(tenantId, companyId, id, executor);
    if (!existing) return null;

    const startTime = patch.startTime ?? existing.startTime;
    const endTime = patch.endTime ?? existing.endTime;
    const isOvernight = patch.isOvernight ?? timeToMinutes(endTime) < timeToMinutes(startTime);

    await executor
      .update(hrmsShifts)
      .set({
        ...patch,
        isOvernight,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(hrmsShifts.id, id),
          eq(hrmsShifts.tenantId, tenantId),
          eq(hrmsShifts.companyId, companyId),
        ),
      );

    return this.getShiftById(tenantId, companyId, id, executor);
  }

  async deleteShift(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<boolean> {
    const res = await executor
      .delete(hrmsShifts)
      .where(
        and(
          eq(hrmsShifts.id, id),
          eq(hrmsShifts.tenantId, tenantId),
          eq(hrmsShifts.companyId, companyId),
        ),
      );
    return true;
  }

  // ---------------------------------------------------------------------------
  // Shift Assignments
  // ---------------------------------------------------------------------------

  async createAssignment(
    data: Omit<NewHrmsShiftAssignment, 'id'> & { id?: string },
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShiftAssignment> {
    const id = data.id || generateSurrogateId('sasn');
    await executor.insert(hrmsShiftAssignments).values({
      ...data,
      id,
    });

    const [row] = await executor
      .select()
      .from(hrmsShiftAssignments)
      .where(
        and(
          eq(hrmsShiftAssignments.id, id),
          eq(hrmsShiftAssignments.tenantId, data.tenantId),
          eq(hrmsShiftAssignments.companyId, data.companyId),
        ),
      )
      .limit(1);

    if (!row) throw new Error('Failed to retrieve newly created shift assignment');
    return row;
  }

  async getAssignmentById(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShiftAssignment | null> {
    const [row] = await executor
      .select()
      .from(hrmsShiftAssignments)
      .where(
        and(
          eq(hrmsShiftAssignments.id, id),
          eq(hrmsShiftAssignments.tenantId, tenantId),
          eq(hrmsShiftAssignments.companyId, companyId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async findOverlappingAssignments(
    tenantId: string,
    companyId: string,
    scope: ShiftAssignmentScope,
    targetId: string,
    startDate: string,
    endDate: string | null,
    excludeAssignmentId?: string,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShiftAssignment[]> {
    const conditions: SQL[] = [
      eq(hrmsShiftAssignments.tenantId, tenantId),
      eq(hrmsShiftAssignments.companyId, companyId),
      eq(hrmsShiftAssignments.assignmentScope, scope),
      eq(hrmsShiftAssignments.isActive, true),
    ];

    if (scope === 'employee') {
      conditions.push(eq(hrmsShiftAssignments.employeeId, targetId));
    } else if (scope === 'department') {
      conditions.push(eq(hrmsShiftAssignments.departmentId, targetId));
    } else if (scope === 'location') {
      conditions.push(eq(hrmsShiftAssignments.locationId, targetId));
    }

    if (excludeAssignmentId) {
      conditions.push(sql`${hrmsShiftAssignments.id} != ${excludeAssignmentId}`);
    }

    // Overlap condition:
    // Existing assignment [asgn.start, asgn.end] overlaps with [startDate, endDate] if:
    // asgn.effectiveStartDate <= (endDate ?? '9999-12-31') AND (asgn.effectiveEndDate IS NULL OR asgn.effectiveEndDate >= startDate)
    const upperLimit = endDate || '9999-12-31';
    conditions.push(sql`${hrmsShiftAssignments.effectiveStartDate} <= ${upperLimit}`);
    conditions.push(
      sql`(${hrmsShiftAssignments.effectiveEndDate} IS NULL OR ${hrmsShiftAssignments.effectiveEndDate} >= ${startDate})`,
    );

    return executor
      .select()
      .from(hrmsShiftAssignments)
      .where(and(...conditions));
  }

  async listAssignments(
    tenantId: string,
    companyId: string,
    query: AssignmentFilterQuery = {},
    executor: DbExecutor = getDb(),
  ): Promise<{ items: EnrichedShiftAssignment[]; total: number }> {
    const conditions: SQL[] = [
      eq(hrmsShiftAssignments.tenantId, tenantId),
      eq(hrmsShiftAssignments.companyId, companyId),
    ];

    if (query.scope && query.scope !== 'all') {
      conditions.push(eq(hrmsShiftAssignments.assignmentScope, query.scope));
    }

    if (query.shiftId) {
      conditions.push(eq(hrmsShiftAssignments.shiftId, query.shiftId));
    }

    if (query.employeeId) {
      conditions.push(eq(hrmsShiftAssignments.employeeId, query.employeeId));
    }

    if (query.departmentId) {
      conditions.push(eq(hrmsShiftAssignments.departmentId, query.departmentId));
    }

    if (query.locationId) {
      conditions.push(eq(hrmsShiftAssignments.locationId, query.locationId));
    }

    if (query.status === 'active') {
      conditions.push(eq(hrmsShiftAssignments.isActive, true));
    } else if (query.status === 'inactive') {
      conditions.push(eq(hrmsShiftAssignments.isActive, false));
    }

    if (query.effectiveDate) {
      conditions.push(sql`${hrmsShiftAssignments.effectiveStartDate} <= ${query.effectiveDate}`);
      conditions.push(
        sql`(${hrmsShiftAssignments.effectiveEndDate} IS NULL OR ${hrmsShiftAssignments.effectiveEndDate} >= ${query.effectiveDate})`,
      );
    }

    const whereClause = and(...conditions);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));
    const offset = Math.max(0, Number(query.offset) || 0);

    const [totalRow] = await executor
      .select({ total: count() })
      .from(hrmsShiftAssignments)
      .where(whereClause);

    const rows = await executor
      .select({
        assignment: hrmsShiftAssignments,
        shift: hrmsShifts,
        employee: employees,
        department: departments,
        location: locations,
      })
      .from(hrmsShiftAssignments)
      .innerJoin(hrmsShifts, eq(hrmsShiftAssignments.shiftId, hrmsShifts.id))
      .leftJoin(employees, eq(hrmsShiftAssignments.employeeId, employees.id))
      .leftJoin(departments, eq(hrmsShiftAssignments.departmentId, departments.id))
      .leftJoin(locations, eq(hrmsShiftAssignments.locationId, locations.id))
      .where(whereClause)
      .orderBy(desc(hrmsShiftAssignments.effectiveStartDate), desc(hrmsShiftAssignments.createdAt))
      .limit(limit)
      .offset(offset);

    const items: EnrichedShiftAssignment[] = rows.map((r) => {
      let targetName = 'Unknown Target';
      let targetCode: string | undefined;

      if (r.assignment.assignmentScope === 'employee' && r.employee) {
        targetName = `${r.employee.firstName} ${r.employee.lastName || ''}`.trim();
        targetCode = r.employee.employeeNumber;
      } else if (r.assignment.assignmentScope === 'department' && r.department) {
        targetName = r.department.name;
        targetCode = r.department.code ?? undefined;
      } else if (r.assignment.assignmentScope === 'location' && r.location) {
        targetName = r.location.name;
        targetCode = r.location.code ?? undefined;
      }

      return {
        ...r.assignment,
        shiftName: r.shift.name,
        shiftCode: r.shift.code,
        shiftStartTime: r.shift.startTime,
        shiftEndTime: r.shift.endTime,
        shiftIsOvernight: r.shift.isOvernight,
        targetName,
        targetCode,
      };
    });

    return {
      items,
      total: totalRow?.total ?? items.length,
    };
  }

  async updateAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    patch: Partial<NewHrmsShiftAssignment>,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShiftAssignment | null> {
    await executor
      .update(hrmsShiftAssignments)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(hrmsShiftAssignments.id, id),
          eq(hrmsShiftAssignments.tenantId, tenantId),
          eq(hrmsShiftAssignments.companyId, companyId),
        ),
      );

    return this.getAssignmentById(tenantId, companyId, id, executor);
  }

  async endAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    effectiveEndDate: string,
    userId?: string,
    executor: DbExecutor = getDb(),
  ): Promise<HrmsShiftAssignment | null> {
    await executor
      .update(hrmsShiftAssignments)
      .set({
        effectiveEndDate,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(hrmsShiftAssignments.id, id),
          eq(hrmsShiftAssignments.tenantId, tenantId),
          eq(hrmsShiftAssignments.companyId, companyId),
        ),
      );

    return this.getAssignmentById(tenantId, companyId, id, executor);
  }

  async deleteAssignment(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<boolean> {
    await executor
      .delete(hrmsShiftAssignments)
      .where(
        and(
          eq(hrmsShiftAssignments.id, id),
          eq(hrmsShiftAssignments.tenantId, tenantId),
          eq(hrmsShiftAssignments.companyId, companyId),
        ),
      );
    return true;
  }

  // ---------------------------------------------------------------------------
  // Shift Resolution Helpers
  // ---------------------------------------------------------------------------

  async getEmployeeWithOrg(
    tenantId: string,
    companyId: string,
    employeeId: string,
    executor: DbExecutor = getDb(),
  ): Promise<{
    employee: Employee;
    department: Department | null;
    location: Location | null;
  } | null> {
    const [row] = await executor
      .select({
        employee: employees,
        department: departments,
        location: locations,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(locations, eq(employees.locationId, locations.id))
      .where(
        and(
          eq(employees.id, employeeId),
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
        ),
      )
      .limit(1);

    if (!row) return null;
    return {
      employee: row.employee,
      department: row.department ?? null,
      location: row.location ?? null,
    };
  }

  async getActiveAssignmentsForDate(
    tenantId: string,
    companyId: string,
    date: string,
    employeeId: string,
    departmentId?: string | null,
    locationId?: string | null,
    executor: DbExecutor = getDb(),
  ): Promise<Array<HrmsShiftAssignment & { shift: HrmsShift }>> {
    return this.getActiveAssignmentsForRange(
      tenantId,
      companyId,
      date,
      date,
      employeeId,
      departmentId,
      locationId,
      executor,
    );
  }

  /** Active assignments in effect on at least one day of the range, latest start first. */
  async getActiveAssignmentsForRange(
    tenantId: string,
    companyId: string,
    from: string,
    to: string,
    employeeId: string,
    departmentId?: string | null,
    locationId?: string | null,
    executor: DbExecutor = getDb(),
  ): Promise<Array<HrmsShiftAssignment & { shift: HrmsShift }>> {
    const scopeConditions: SQL[] = [
      and(
        eq(hrmsShiftAssignments.assignmentScope, 'employee'),
        eq(hrmsShiftAssignments.employeeId, employeeId),
      )!,
    ];

    if (departmentId) {
      scopeConditions.push(
        and(
          eq(hrmsShiftAssignments.assignmentScope, 'department'),
          eq(hrmsShiftAssignments.departmentId, departmentId),
        )!,
      );
    }

    if (locationId) {
      scopeConditions.push(
        and(
          eq(hrmsShiftAssignments.assignmentScope, 'location'),
          eq(hrmsShiftAssignments.locationId, locationId),
        )!,
      );
    }

    const whereClause = and(
      eq(hrmsShiftAssignments.tenantId, tenantId),
      eq(hrmsShiftAssignments.companyId, companyId),
      eq(hrmsShiftAssignments.isActive, true),
      sql`${hrmsShiftAssignments.effectiveStartDate} <= ${to}`,
      sql`(${hrmsShiftAssignments.effectiveEndDate} IS NULL OR ${hrmsShiftAssignments.effectiveEndDate} >= ${from})`,
      or(...scopeConditions)!,
    );

    const rows = await executor
      .select({
        assignment: hrmsShiftAssignments,
        shift: hrmsShifts,
      })
      .from(hrmsShiftAssignments)
      .innerJoin(hrmsShifts, eq(hrmsShiftAssignments.shiftId, hrmsShifts.id))
      .where(whereClause)
      .orderBy(desc(hrmsShiftAssignments.effectiveStartDate));

    return rows.map((r) => ({
      ...r.assignment,
      shift: r.shift,
    }));
  }

  async getDepartment(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<Department | null> {
    const [row] = await executor
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.id, id),
          eq(departments.tenantId, tenantId),
          eq(departments.companyId, companyId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async getLocation(
    tenantId: string,
    companyId: string,
    id: string,
    executor: DbExecutor = getDb(),
  ): Promise<Location | null> {
    const [row] = await executor
      .select()
      .from(locations)
      .where(
        and(
          eq(locations.id, id),
          eq(locations.tenantId, tenantId),
          eq(locations.companyId, companyId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async getLegacySchedule(
    tenantId: string,
    companyId: string,
    employeeId: string,
    executor: DbExecutor = getDb(),
  ): Promise<EmployeeWorkSchedule | null> {
    const [row] = await executor
      .select()
      .from(employeeWorkSchedules)
      .where(
        and(
          eq(employeeWorkSchedules.tenantId, tenantId),
          eq(employeeWorkSchedules.companyId, companyId),
          eq(employeeWorkSchedules.employeeId, employeeId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  // ---------------------------------------------------------------------------
  // Working hours (employee_work_schedules) kept in step with shift assignments
  // ---------------------------------------------------------------------------

  /** Runs `fn` in one database transaction. */
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return getDb().transaction(fn);
  }

  /** The company's attendance time zone; UTC when none is configured. */
  async getCompanyTimezone(
    tenantId: string,
    companyId: string,
    executor: DbExecutor = getDb(),
  ): Promise<string> {
    const [row] = await executor
      .select({ timezone: attendanceGeneralSettings.timezone })
      .from(attendanceGeneralSettings)
      .where(
        and(
          eq(attendanceGeneralSettings.tenantId, tenantId),
          eq(attendanceGeneralSettings.companyId, companyId),
        ),
      )
      .limit(1);
    return row?.timezone || 'UTC';
  }

  /** Employees of a department or work location who have not left the company. */
  async listEmployeeIdsForScope(
    tenantId: string,
    companyId: string,
    scope: 'department' | 'location',
    targetId: string,
    executor: DbExecutor = getDb(),
  ): Promise<string[]> {
    const column = scope === 'department' ? employees.departmentId : employees.locationId;
    const rows = await executor
      .select({ id: employees.id })
      .from(employees)
      .where(
        and(
          eq(employees.tenantId, tenantId),
          eq(employees.companyId, companyId),
          eq(column, targetId),
          notInArray(employees.employmentStatus, [...LEFT_EMPLOYMENT_STATUSES]),
        ),
      );
    return rows.map((r) => r.id);
  }

  /**
   * Writes a shift's timings into the employee's working hours (one row per employee).
   * The working calendar and time zone are left as recorded.
   */
  async upsertEmployeeWorkSchedule(
    tenantId: string,
    companyId: string,
    employeeId: string,
    shift: HrmsShift,
    executor: DbExecutor = getDb(),
  ): Promise<void> {
    const schedule = {
      shiftId: shift.id,
      workSchedule: shift.name,
      workingDays: shift.workingDays,
      startTime: shift.startTime,
      endTime: shift.endTime,
      breakMinutes: shift.breakMinutes,
      lunchMinutes: shift.lunchMinutes,
    };
    await executor
      .insert(employeeWorkSchedules)
      .values({ employeeId, tenantId, companyId, ...schedule })
      .onDuplicateKeyUpdate({ set: { ...schedule, updatedAt: new Date() } });
  }

  /**
   * After a shift template changes, updates the working hours of every employee on it:
   * rows linked by shift id, and older rows that name the shift (as the Attendance
   * Settings shift catalog matched them). Matched rows are linked to the shift.
   */
  async syncWorkSchedulesForShift(
    tenantId: string,
    companyId: string,
    previous: HrmsShift,
    current: HrmsShift,
    executor: DbExecutor = getDb(),
  ): Promise<void> {
    const legacyNames = [previous.name, previous.code, previous.id];
    if (
      previous.name.toLowerCase() === 'general shift' ||
      previous.code.toLowerCase().startsWith('gen')
    ) {
      legacyNames.push('General', 'general', 'work_schedule');
    }

    await executor
      .update(employeeWorkSchedules)
      .set({
        shiftId: current.id,
        workSchedule: current.name,
        workingDays: current.workingDays,
        startTime: current.startTime,
        endTime: current.endTime,
        breakMinutes: current.breakMinutes,
        lunchMinutes: current.lunchMinutes,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(employeeWorkSchedules.tenantId, tenantId),
          eq(employeeWorkSchedules.companyId, companyId),
          or(
            eq(employeeWorkSchedules.shiftId, current.id),
            and(
              isNull(employeeWorkSchedules.shiftId),
              inArray(employeeWorkSchedules.workSchedule, legacyNames),
            ),
          ),
        ),
      );
  }

  /** Marks the company's unlocked monthly summaries for recalculation. */
  async markMonthlySummariesStale(
    tenantId: string,
    companyId: string,
    executor: DbExecutor = getDb(),
  ): Promise<void> {
    await executor
      .update(attendanceMonthlySummaries)
      .set({ calculationState: 'stale', updatedAt: new Date() })
      .where(
        and(
          eq(attendanceMonthlySummaries.tenantId, tenantId),
          eq(attendanceMonthlySummaries.companyId, companyId),
          eq(attendanceMonthlySummaries.isLocked, false),
        ),
      );
  }

  /**
   * Active assignments, in every company, that start or end between two dates
   * (inclusive). Used by the daily sweep that applies future-dated changes.
   */
  async listAssignmentBoundaries(
    fromDate: string,
    toDate: string,
    executor: DbExecutor = getDb(),
  ): Promise<AssignmentBoundary[]> {
    return executor
      .select({
        tenantId: hrmsShiftAssignments.tenantId,
        companyId: hrmsShiftAssignments.companyId,
        assignmentScope: hrmsShiftAssignments.assignmentScope,
        employeeId: hrmsShiftAssignments.employeeId,
        departmentId: hrmsShiftAssignments.departmentId,
        locationId: hrmsShiftAssignments.locationId,
        effectiveStartDate: hrmsShiftAssignments.effectiveStartDate,
        effectiveEndDate: hrmsShiftAssignments.effectiveEndDate,
      })
      .from(hrmsShiftAssignments)
      .where(
        and(
          eq(hrmsShiftAssignments.isActive, true),
          or(
            and(
              gte(hrmsShiftAssignments.effectiveStartDate, fromDate),
              lte(hrmsShiftAssignments.effectiveStartDate, toDate),
            ),
            and(
              gte(hrmsShiftAssignments.effectiveEndDate, fromDate),
              lte(hrmsShiftAssignments.effectiveEndDate, toDate),
            ),
          ),
        ),
      );
  }
}

export const shiftRepository = new ShiftRepository();
