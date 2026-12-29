import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { ShiftService } from '../service/shift.service.js';
import {
  ShiftResolutionService,
  selectEffectiveAssignment,
} from '../service/shiftResolution.service.js';
import { ShiftScheduleSweepService } from '../service/shiftScheduleSweep.service.js';
import type { AssignmentBoundary, ShiftRepository } from '../repository/shift.repository.js';
import { AuditService } from '../../../../platform/audit/service/audit.service.js';
import type { AuditRepository } from '../../../../platform/audit/repository/audit.repository.js';
import {
  BadRequestError,
  ConflictError,
  ValidationError,
} from '../../../../app/errors/AppError.js';
import { shiftRouter } from '../routes/shift.routes.js';
import { errorHandler } from '../../../../app/errors/errorHandler.js';
import type { HrmsShift, HrmsShiftAssignment } from '../../../../db/schema.js';
import { localDateInTimeZone } from '../utils/shiftDates.js';

/**
 * Shift assignments and employee working hours (employee_work_schedules) stay in step:
 * every assignment write updates the working hours in the same transaction, a template
 * edit reaches the employees on it, and a daily sweep applies future-dated changes.
 */

const tenantId = 'tenant_sync';
const companyId = 'comp_sync';
const tx = { mockTransaction: true };
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function makeShift(overrides: Partial<HrmsShift>): HrmsShift {
  return {
    id: 'shf_day',
    tenantId,
    companyId,
    name: 'Day Shift',
    code: 'DAY',
    description: null,
    startTime: '09:00',
    endTime: '18:00',
    breakMinutes: 60,
    lunchMinutes: 30,
    workingDays: WEEKDAYS,
    weeklyOffConfig: null,
    graceMinutes: 15,
    isOvernight: false,
    color: '#2563EB',
    isActive: true,
    createdBy: 'usr_hr',
    updatedBy: 'usr_hr',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeAssignment(overrides: Partial<HrmsShiftAssignment>): HrmsShiftAssignment {
  return {
    id: 'sasn_current',
    tenantId,
    companyId,
    shiftId: 'shf_day',
    assignmentScope: 'employee',
    employeeId: 'emp_1',
    departmentId: null,
    locationId: null,
    effectiveStartDate: '2026-12-01',
    effectiveEndDate: null,
    isActive: true,
    notes: null,
    createdBy: 'usr_hr',
    updatedBy: 'usr_hr',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

const DAY = makeShift({});
const NIGHT = makeShift({
  id: 'shf_night',
  name: 'Night Shift',
  code: 'NIGHT',
  startTime: '22:00',
  endTime: '06:00',
  isOvernight: true,
});
const RETIRED = makeShift({
  id: 'shf_retired',
  name: 'Retired Shift',
  code: 'OLD',
  isActive: false,
});

type Active = HrmsShiftAssignment & { shift: HrmsShift };
const active = (shift: HrmsShift, overrides: Partial<HrmsShiftAssignment>): Active => ({
  ...makeAssignment({ shiftId: shift.id, ...overrides }),
  shift,
});

interface FakeState {
  existing?: HrmsShiftAssignment;
  /** Assignments active today, per employee. */
  activeByEmployee?: Record<string, Active[]>;
  members?: string[];
  overlaps?: HrmsShiftAssignment[];
  boundaries?: AssignmentBoundary[];
  timeZone?: string;
}

function makeRepo(state: FakeState) {
  const shifts = [DAY, NIGHT, RETIRED];
  return {
    transaction: vi.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    getShiftById: vi.fn(async (_t: string, _c: string, id: string) => {
      const found = shifts.find((s) => s.id === id);
      return found ? { ...found } : null;
    }),
    ensureCompanyShiftsPersisted: vi.fn(async () => new Map<string, string>()),
    getShiftByCode: vi.fn(async () => null),
    updateShift: vi.fn(
      async (_t: string, _c: string, id: string, patch: Partial<HrmsShift>) =>
        ({ ...shifts.find((s) => s.id === id)!, ...patch }) as HrmsShift,
    ),
    getEmployeeWithOrg: vi.fn(async (_t: string, _c: string, id: string) => ({
      employee: { id, departmentId: 'dept_ops', locationId: 'loc_hq' },
      department: null,
      location: null,
    })),
    getDepartment: vi.fn(async (_t: string, _c: string, id: string) => ({ id })),
    getLocation: vi.fn(async (_t: string, _c: string, id: string) => ({ id })),
    findOverlappingAssignments: vi.fn(async () => state.overlaps ?? []),
    getAssignmentById: vi.fn(async (_t: string, _c: string, id: string) =>
      state.existing && state.existing.id === id ? { ...state.existing } : null,
    ),
    createAssignment: vi.fn(async (data: Partial<HrmsShiftAssignment>) =>
      makeAssignment({ ...data, id: 'sasn_new' }),
    ),
    updateAssignment: vi.fn(
      async (_t: string, _c: string, _id: string, patch: Partial<HrmsShiftAssignment>) => ({
        ...state.existing!,
        ...patch,
      }),
    ),
    endAssignment: vi.fn(async (_t: string, _c: string, _id: string, end: string) => ({
      ...state.existing!,
      effectiveEndDate: end,
    })),
    deleteAssignment: vi.fn(async () => true),
    getActiveAssignmentsForDate: vi.fn(
      async (_t: string, _c: string, _date: string, employeeId: string) =>
        state.activeByEmployee?.[employeeId] ?? [],
    ),
    getCompanyTimezone: vi.fn(async () => state.timeZone ?? 'UTC'),
    listEmployeeIdsForScope: vi.fn(async () => state.members ?? []),
    upsertEmployeeWorkSchedule: vi.fn(async () => undefined),
    syncWorkSchedulesForShift: vi.fn(async () => undefined),
    markMonthlySummariesStale: vi.fn(async () => undefined),
    listAssignmentBoundaries: vi.fn(async () => state.boundaries ?? []),
  };
}

let auditRecord: ReturnType<typeof vi.fn>;

function makeService(repo: ReturnType<typeof makeRepo>) {
  const typedRepo = repo as unknown as ShiftRepository;
  auditRecord = vi.fn(async (event: object) => ({ id: 'aud_1', ...event }));
  const audit = new AuditService({ record: auditRecord } as unknown as AuditRepository);
  return new ShiftService(typedRepo, new ShiftResolutionService(typedRepo), audit);
}

const today = () => localDateInTimeZone(new Date(), 'UTC');

describe('selectEffectiveAssignment', () => {
  const own = active(DAY, { assignmentScope: 'employee', employeeId: 'emp_1' });
  const dept = active(NIGHT, {
    id: 'sasn_dept',
    assignmentScope: 'department',
    employeeId: null,
    departmentId: 'dept_ops',
  });
  const loc = active(DAY, {
    id: 'sasn_loc',
    assignmentScope: 'location',
    employeeId: null,
    locationId: 'loc_hq',
  });

  it("prefers the employee's own assignment, then the department's, then the location's", () => {
    expect(selectEffectiveAssignment([loc, dept, own], 'dept_ops', 'loc_hq')).toEqual({
      assignment: own,
      source: 'employee',
    });
    expect(selectEffectiveAssignment([loc, dept], 'dept_ops', 'loc_hq')?.source).toBe('department');
    expect(selectEffectiveAssignment([loc], 'dept_ops', 'loc_hq')?.source).toBe('location');
  });

  it('passes over an assignment whose shift is inactive', () => {
    const retired = active(RETIRED, { assignmentScope: 'employee', employeeId: 'emp_1' });
    expect(selectEffectiveAssignment([retired, dept], 'dept_ops', 'loc_hq')?.assignment).toBe(dept);
  });

  it("ignores assignments for another department or location than the employee's", () => {
    expect(selectEffectiveAssignment([dept, loc], 'dept_sales', 'loc_branch')).toBeNull();
  });
});

describe('Assignment writes keep working hours in step', () => {
  it('writes the new shift into the working hours when it applies today', async () => {
    const repo = makeRepo({
      activeByEmployee: { emp_1: [active(NIGHT, { id: 'sasn_new' })] },
    });
    const service = makeService(repo);

    await service.createAssignment(tenantId, companyId, {
      shiftId: NIGHT.id,
      assignmentScope: 'employee',
      targetId: 'emp_1',
      effectiveStartDate: today(),
    });

    expect(repo.createAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ shiftId: NIGHT.id, employeeId: 'emp_1' }),
      tx,
    );
    expect(repo.getActiveAssignmentsForDate).toHaveBeenCalledWith(
      tenantId,
      companyId,
      today(),
      'emp_1',
      'dept_ops',
      'loc_hq',
      tx,
    );
    expect(repo.upsertEmployeeWorkSchedule).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'emp_1',
      NIGHT,
      tx,
    );
  });

  it('leaves the working hours alone for an assignment that starts later', async () => {
    const repo = makeRepo({ activeByEmployee: {} });
    const service = makeService(repo);

    await service.createAssignment(tenantId, companyId, {
      shiftId: NIGHT.id,
      assignmentScope: 'employee',
      targetId: 'emp_1',
      effectiveStartDate: '2099-01-01',
    });

    expect(repo.createAssignment).toHaveBeenCalled();
    expect(repo.upsertEmployeeWorkSchedule).not.toHaveBeenCalled();
  });

  it('gives each department member the shift that applies to them', async () => {
    const deptAssignment = active(NIGHT, {
      id: 'sasn_new',
      assignmentScope: 'department',
      employeeId: null,
      departmentId: 'dept_ops',
    });
    const repo = makeRepo({
      members: ['emp_a', 'emp_b'],
      activeByEmployee: {
        emp_a: [deptAssignment],
        // emp_b has an assignment of their own, which comes first.
        emp_b: [active(DAY, { employeeId: 'emp_b' }), deptAssignment],
      },
    });
    const service = makeService(repo);

    await service.createAssignment(tenantId, companyId, {
      shiftId: NIGHT.id,
      assignmentScope: 'department',
      targetId: 'dept_ops',
      effectiveStartDate: today(),
    });

    expect(repo.listEmployeeIdsForScope).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'department',
      'dept_ops',
      tx,
    );
    expect(repo.upsertEmployeeWorkSchedule).toHaveBeenCalledTimes(2);
    expect(repo.upsertEmployeeWorkSchedule).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'emp_a',
      NIGHT,
      tx,
    );
    expect(repo.upsertEmployeeWorkSchedule).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'emp_b',
      DAY,
      tx,
    );
  });

  it('writes nothing when the new assignment overlaps another', async () => {
    const repo = makeRepo({ overlaps: [makeAssignment({})] });
    const service = makeService(repo);

    await expect(
      service.createAssignment(tenantId, companyId, {
        shiftId: NIGHT.id,
        assignmentScope: 'employee',
        targetId: 'emp_1',
        effectiveStartDate: today(),
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.createAssignment).not.toHaveBeenCalled();
    expect(repo.upsertEmployeeWorkSchedule).not.toHaveBeenCalled();
  });

  it('after an assignment ends, the shift that applies next is written', async () => {
    const existing = makeAssignment({ shiftId: DAY.id });
    const repo = makeRepo({
      existing,
      activeByEmployee: {
        emp_1: [
          active(NIGHT, {
            id: 'sasn_dept',
            assignmentScope: 'department',
            employeeId: null,
            departmentId: 'dept_ops',
          }),
        ],
      },
    });
    const service = makeService(repo);

    await service.endAssignment(tenantId, companyId, existing.id, {
      effectiveEndDate: '2026-12-10',
    });

    expect(repo.upsertEmployeeWorkSchedule).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'emp_1',
      NIGHT,
      tx,
    );
  });

  it('rejects moving an assignment to an inactive shift', async () => {
    const repo = makeRepo({ existing: makeAssignment({}) });
    const service = makeService(repo);

    await expect(
      service.updateAssignment(tenantId, companyId, 'sasn_current', { shiftId: RETIRED.id }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.updateAssignment).not.toHaveBeenCalled();
  });
});

describe('Reassigning a shift', () => {
  const existing = makeAssignment({ shiftId: DAY.id, effectiveStartDate: '2026-12-01' });

  let repo: ReturnType<typeof makeRepo>;
  let service: ShiftService;

  beforeEach(() => {
    repo = makeRepo({ existing });
    service = makeService(repo);
  });

  it('ends the current assignment the day before and starts the new shift', async () => {
    const result = await service.reassignAssignment(
      tenantId,
      companyId,
      existing.id,
      { shiftId: NIGHT.id, effectiveStartDate: '2027-01-05', notes: 'Night roster' },
      'usr_hr',
    );

    expect(repo.endAssignment).toHaveBeenCalledWith(
      tenantId,
      companyId,
      existing.id,
      '2027-01-04',
      'usr_hr',
      tx,
    );
    expect(repo.createAssignment).toHaveBeenCalledWith(
      expect.objectContaining({
        shiftId: NIGHT.id,
        assignmentScope: 'employee',
        employeeId: 'emp_1',
        effectiveStartDate: '2027-01-05',
        effectiveEndDate: null,
        notes: 'Night roster',
      }),
      tx,
    );
    expect(result.previous.effectiveEndDate).toBe('2027-01-04');
    expect(result.assignment.shiftId).toBe(NIGHT.id);
    expect(repo.getActiveAssignmentsForDate).toHaveBeenCalled();
    expect(auditRecord.mock.calls[0]?.[0]).toMatchObject({
      action: 'shift_assignment.reassigned',
      metadata: { previousAssignmentId: existing.id, shiftId: NIGHT.id },
    });
  });

  it('changes the assignment in place when the new shift starts on its first day', async () => {
    const result = await service.reassignAssignment(tenantId, companyId, existing.id, {
      shiftId: NIGHT.id,
      effectiveStartDate: existing.effectiveStartDate,
      effectiveEndDate: '2027-03-31',
    });

    expect(repo.updateAssignment).toHaveBeenCalledWith(
      tenantId,
      companyId,
      existing.id,
      expect.objectContaining({ shiftId: NIGHT.id, effectiveEndDate: '2027-03-31' }),
      tx,
    );
    expect(repo.endAssignment).not.toHaveBeenCalled();
    expect(repo.createAssignment).not.toHaveBeenCalled();
    expect(result.assignment.shiftId).toBe(NIGHT.id);
  });

  it.each([
    ['a date before the assignment starts', { effectiveStartDate: '2026-11-30' }, ValidationError],
    ['the shift it is already on', { shiftId: DAY.id }, ValidationError],
    ['an inactive shift', { shiftId: RETIRED.id }, BadRequestError],
    ['an end date before the start date', { effectiveEndDate: '2027-01-01' }, ValidationError],
  ])('rejects %s and changes nothing', async (_label, override, errorType) => {
    await expect(
      service.reassignAssignment(tenantId, companyId, existing.id, {
        shiftId: NIGHT.id,
        effectiveStartDate: '2027-01-05',
        ...override,
      }),
    ).rejects.toBeInstanceOf(errorType);
    expect(repo.endAssignment).not.toHaveBeenCalled();
    expect(repo.createAssignment).not.toHaveBeenCalled();
    expect(repo.updateAssignment).not.toHaveBeenCalled();
  });

  it('rejects a date after the assignment has ended', async () => {
    repo = makeRepo({ existing: { ...existing, effectiveEndDate: '2026-12-31' } });
    service = makeService(repo);

    await expect(
      service.reassignAssignment(tenantId, companyId, existing.id, {
        shiftId: NIGHT.id,
        effectiveStartDate: '2027-01-05',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(repo.endAssignment).not.toHaveBeenCalled();
  });

  it('rejects the move when another assignment covers the new period', async () => {
    repo = makeRepo({ existing, overlaps: [makeAssignment({ id: 'sasn_future' })] });
    service = makeService(repo);

    await expect(
      service.reassignAssignment(tenantId, companyId, existing.id, {
        shiftId: NIGHT.id,
        effectiveStartDate: '2027-01-05',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.findOverlappingAssignments).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'employee',
      'emp_1',
      '2027-01-05',
      null,
      existing.id,
      tx,
    );
    expect(repo.endAssignment).not.toHaveBeenCalled();
    expect(repo.createAssignment).not.toHaveBeenCalled();
  });
});

describe('Editing a shift template', () => {
  it('sends new timings to the working hours of employees on it and marks summaries stale', async () => {
    const repo = makeRepo({});
    const service = makeService(repo);

    const updated = await service.updateShift(tenantId, companyId, DAY.id, {
      startTime: '08:00',
      endTime: '17:00',
    });

    expect(repo.syncWorkSchedulesForShift).toHaveBeenCalledWith(
      tenantId,
      companyId,
      DAY,
      updated,
      tx,
    );
    expect(repo.markMonthlySummariesStale).toHaveBeenCalledWith(tenantId, companyId, tx);
  });

  it('a rename updates the working hours label without recalculating summaries', async () => {
    const repo = makeRepo({});
    const service = makeService(repo);

    await service.updateShift(tenantId, companyId, DAY.id, { name: 'General Day Shift' });

    expect(repo.syncWorkSchedulesForShift).toHaveBeenCalled();
    expect(repo.markMonthlySummariesStale).not.toHaveBeenCalled();
  });

  it('a description change touches neither', async () => {
    const repo = makeRepo({});
    const service = makeService(repo);

    await service.updateShift(tenantId, companyId, DAY.id, { description: 'Front office' });

    expect(repo.syncWorkSchedulesForShift).not.toHaveBeenCalled();
    expect(repo.markMonthlySummariesStale).not.toHaveBeenCalled();
  });
});

describe('Daily working hours sweep', () => {
  const boundary = (overrides: Partial<AssignmentBoundary>): AssignmentBoundary => ({
    tenantId,
    companyId,
    assignmentScope: 'employee',
    employeeId: 'emp_1',
    departmentId: null,
    locationId: null,
    effectiveStartDate: '2026-12-01',
    effectiveEndDate: null,
    ...overrides,
  });

  it('applies assignments that start today and the next shift after one ended', async () => {
    const now = new Date('2026-12-19T09:00:00Z');
    const repo = makeRepo({
      boundaries: [
        boundary({ employeeId: 'emp_starts_today', effectiveStartDate: '2026-12-19' }),
        boundary({ employeeId: 'emp_starts_today', effectiveStartDate: '2026-12-19' }),
        boundary({ employeeId: 'emp_starts_tomorrow', effectiveStartDate: '2026-12-20' }),
        boundary({
          assignmentScope: 'department',
          employeeId: null,
          departmentId: 'dept_ended',
          effectiveEndDate: '2026-12-18',
        }),
        // Ends today: it still applies, nothing to change yet.
        boundary({ employeeId: 'emp_ends_today', effectiveEndDate: '2026-12-19' }),
        boundary({
          companyId: 'comp_other',
          employeeId: 'emp_other_company',
          effectiveStartDate: '2026-12-19',
        }),
      ],
    });
    const sync = vi.fn(async () => 1);
    const sweep = new ShiftScheduleSweepService(
      repo as unknown as ShiftRepository,
      {
        syncWorkSchedulesForTarget: sync,
      } as unknown as ShiftService,
    );

    const updated = await sweep.runSweep({ now, companyId });

    expect(sync.mock.calls).toEqual([
      [tenantId, companyId, 'employee', 'emp_starts_today', { date: '2026-12-19' }],
      [tenantId, companyId, 'department', 'dept_ended', { date: '2026-12-19' }],
    ]);
    expect(updated).toBe(2);
  });

  it("uses the company's own date", async () => {
    // 20:00 UTC on 18 December is already 19 December in India.
    const now = new Date('2026-12-18T20:00:00Z');
    const repo = makeRepo({
      timeZone: 'Asia/Kolkata',
      boundaries: [boundary({ effectiveStartDate: '2026-12-19' })],
    });
    const sync = vi.fn(async () => 1);
    const sweep = new ShiftScheduleSweepService(
      repo as unknown as ShiftRepository,
      {
        syncWorkSchedulesForTarget: sync,
      } as unknown as ShiftService,
    );

    await sweep.runSweep({ now });

    expect(sync).toHaveBeenCalledWith(tenantId, companyId, 'employee', 'emp_1', {
      date: '2026-12-19',
    });
  });
});

describe('POST /api/v1/hrms/shift-assignments/:id/reassign', () => {
  function appWith(permissions: string[]) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: 'usr_hr', email: 'hr@example.com' } as never;
      req.companyContext = { tenantId, companyId } as never;
      req.access = { tenantId, companyId, roles: ['hr_manager'], permissions } as never;
      next();
    });
    app.use('/api/v1', shiftRouter);
    app.use(errorHandler);
    return app;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('reassigns for a user who can manage shift assignments', async () => {
    const spy = vi.spyOn(ShiftService.prototype, 'reassignAssignment').mockResolvedValue({
      previous: makeAssignment({ effectiveEndDate: '2027-01-04' }),
      assignment: makeAssignment({ id: 'sasn_new', shiftId: NIGHT.id }),
    });

    const res = await request(appWith(['hrms.shift_assignments.manage']))
      .post('/api/v1/hrms/shift-assignments/sasn_current/reassign')
      .send({ shiftId: NIGHT.id, effectiveStartDate: '2027-01-05' });

    expect(res.status).toBe(200);
    expect(res.body.data.assignment.id).toBe('sasn_new');
    expect(spy).toHaveBeenCalledWith(
      tenantId,
      companyId,
      'sasn_current',
      { shiftId: NIGHT.id, effectiveStartDate: '2027-01-05' },
      'usr_hr',
    );
  });

  it('is refused for a user who can only view shift assignments', async () => {
    const spy = vi.spyOn(ShiftService.prototype, 'reassignAssignment');

    const res = await request(appWith(['hrms.shift_assignments.view']))
      .post('/api/v1/hrms/shift-assignments/sasn_current/reassign')
      .send({ shiftId: NIGHT.id, effectiveStartDate: '2027-01-05' });

    expect(res.status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('listWeeklyOffs', () => {
  const january = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `2027-01-${String(from + i).padStart(2, '0')}`);
  const weeklyOffs = (assignments: Active[], legacyDays?: string[], dates = january(1, 17)) => {
    const repo = {
      getEmployeeWithOrg: async () => ({
        employee: { departmentId: 'dept_ops', locationId: 'loc_hq' },
      }),
      getActiveAssignmentsForRange: async () => assignments,
      getLegacySchedule: async () => (legacyDays ? { workingDays: legacyDays } : null),
    } as unknown as ShiftRepository;
    return new ShiftResolutionService(repo).listWeeklyOffs(tenantId, companyId, 'emp_1', dates);
  };
  const sixDays = makeShift({
    id: 'shf_six',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  });
  const fiveDays = makeShift({
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  });

  it('judges each day by the shift in effect on that day', async () => {
    const result = await weeklyOffs([
      active(sixDays, { id: 'b', effectiveStartDate: '2027-01-11' }),
      active(fiveDays, { id: 'a', effectiveEndDate: '2027-01-10' }),
    ]);
    // Saturdays 2 and 9 are off; Saturday 16 is worked on the six-day shift
    expect(result).toEqual(['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-17']);
  });

  it('uses the registration schedule, then Saturday and Sunday, without an assignment', async () => {
    const gulfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
    expect(await weeklyOffs([], gulfWeek, january(1, 7))).toEqual(['2027-01-01', '2027-01-02']);
    expect(await weeklyOffs([], undefined, january(1, 7))).toEqual(['2027-01-02', '2027-01-03']);
  });
});
