import { eq } from 'drizzle-orm';
import { getDb } from '../../../../../db/connection.js';
import {
  tenants,
  companies,
  users,
  memberships,
  employees,
  employeeAttendance,
  employeeLeaveRequests,
  employeeLeaveBalances,
  holidayCalendars,
  departments,
  designations,
  employeeActions,
} from '../../../../../db/schema.js';
import { hashPassword } from '../../../../../platform/auth/security.js';
import { signInForTest } from '../../../../../platform/__tests__/support/testSession.js';

/**
 * Shared fixture of the ESS HTTP suites (ESS shell, Workforce, Attendance,
 * Timesheets and Leave self-service): one tenant and company, an eligible
 * employee with a reporting manager, career actions, default holiday
 * calendars, and a user with no employee record. Idempotent, so every suite
 * seeds it in its own beforeAll.
 */
export const essFixture = {
  tenantId: 'tent_ess_test_01',
  companyId: 'comp_ess_test_01',
  employeeId: 'emp_ess_test_01',
} as const;

export interface EssFixtureTokens {
  employeeToken: string;
  nonEmployeeToken: string;
}

export async function seedEssApiFixture(): Promise<EssFixtureTokens> {
  const { tenantId, companyId, employeeId } = essFixture;
  const db = getDb();

  // 1. Tenant & Company
  await db
    .insert(tenants)
    .values({
      id: tenantId,
      name: 'ESS Test Tenant',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  await db
    .insert(companies)
    .values({
      id: companyId,
      tenantId,
      name: 'ESS Test Company',
      code: 'ESSTEST',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  // 2. Employee User
  const empPass = hashPassword('BezentEmployee2026!');
  await db
    .insert(users)
    .values({
      id: 'usr_ess_emp_01',
      email: 'ess_emp@test.example',
      passwordHash: empPass.hash,
      salt: empPass.salt,
      firstName: 'Rahul',
      lastName: 'Dravid',
      status: 'active',
      isSuperAdmin: false,
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  // 3a. Test Department & Designations
  await db
    .insert(departments)
    .values({
      id: 'dept_ess_test_01',
      tenantId,
      companyId,
      name: 'Engineering',
      code: 'ENG',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { name: 'Engineering', code: 'ENG' } });

  await db
    .insert(designations)
    .values({
      id: 'desig_ess_test_01',
      tenantId,
      companyId,
      name: 'Senior Frontend Engineer',
      code: 'SFE',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { name: 'Senior Frontend Engineer', code: 'SFE' } });

  await db
    .insert(designations)
    .values({
      id: 'desig_ess_mgr_01',
      tenantId,
      companyId,
      name: 'Engineering Director',
      code: 'ED',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { name: 'Engineering Director', code: 'ED' } });

  // 3b. Manager Employee Record
  await db
    .insert(employees)
    .values({
      id: 'emp_ess_mgr_01',
      tenantId,
      companyId,
      employeeNumber: 'EMP-MGR-01',
      firstName: 'Anil',
      lastName: 'Kumble',
      email: 'mgr_ess@test.example',
      departmentId: 'dept_ess_test_01',
      designationId: 'desig_ess_mgr_01',
      joiningDate: '2023-01-01',
      employmentStatus: 'active',
      employmentType: 'full_time',
    })
    .onDuplicateKeyUpdate({ set: { employmentStatus: 'active' } });

  // 3c. Employee Record with Enriched Fields
  await db
    .insert(employees)
    .values({
      id: employeeId,
      tenantId,
      companyId,
      userId: 'usr_ess_emp_01',
      employeeNumber: 'EMP-ESS-01',
      firstName: 'Rahul',
      lastName: 'Dravid',
      email: 'ess_emp@test.example',
      phone: '+91 9988776655',
      departmentId: 'dept_ess_test_01',
      designationId: 'desig_ess_test_01',
      reportingManagerId: 'emp_ess_mgr_01',
      joiningDate: '2024-01-01',
      probationEndDate: '2024-06-30',
      confirmationDate: '2024-07-01',
      confirmedJoiningDate: '2024-01-01',
      noticePeriodDays: 60,
      employmentStatus: 'active',
      employmentType: 'full_time',
    })
    .onDuplicateKeyUpdate({
      set: {
        phone: '+91 9988776655',
        departmentId: 'dept_ess_test_01',
        designationId: 'desig_ess_test_01',
        reportingManagerId: 'emp_ess_mgr_01',
        probationEndDate: '2024-06-30',
        confirmationDate: '2024-07-01',
        confirmedJoiningDate: '2024-01-01',
        noticePeriodDays: 60,
        employmentStatus: 'active',
      },
    });

  // 4. Employee Membership
  await db
    .insert(memberships)
    .values({
      id: 'mem_ess_emp_01',
      tenantId,
      companyId,
      userId: 'usr_ess_emp_01',
      role: 'employee',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  // 5. Non-Employee User (pure user without employee record)
  const nonEmpPass = hashPassword('BezentAdmin2026!');
  await db
    .insert(users)
    .values({
      id: 'usr_ess_non_emp',
      email: 'non_emp@test.example',
      passwordHash: nonEmpPass.hash,
      salt: nonEmpPass.salt,
      firstName: 'External',
      lastName: 'Contractor',
      status: 'active',
      isSuperAdmin: false,
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  await db
    .insert(memberships)
    .values({
      id: 'mem_ess_non_emp',
      tenantId,
      companyId,
      userId: 'usr_ess_non_emp',
      role: 'user',
      status: 'active',
    })
    .onDuplicateKeyUpdate({ set: { status: 'active' } });

  // Clean any prior test attendance/leaves/actions
  await db.delete(employeeAttendance).where(eq(employeeAttendance.employeeId, employeeId));
  await db.delete(employeeLeaveRequests).where(eq(employeeLeaveRequests.employeeId, employeeId));
  await db.delete(employeeLeaveBalances).where(eq(employeeLeaveBalances.employeeId, employeeId));

  // A published default holiday calendar (Leave Tab 6) is required for working-day leave counting.
  for (const year of [new Date().getUTCFullYear(), new Date().getUTCFullYear() + 1]) {
    await db
      .insert(holidayCalendars)
      .values({
        id: `hcal_ess_test_${year}`,
        tenantId,
        companyId,
        name: 'ESS Test Holidays',
        year,
        status: 'published',
        isDefault: true,
        createdByUserId: 'system',
      })
      .onDuplicateKeyUpdate({ set: { status: 'published', isDefault: true } });
  }
  await db.delete(employeeActions).where(eq(employeeActions.tenantId, tenantId));

  // 6. Test Career Actions
  // 6a. Finalized designation change
  await db.insert(employeeActions).values({
    id: 'act_test_desig_01',
    tenantId,
    companyId,
    employeeId,
    actionType: 'designation_change',
    status: 'applied',
    effectiveDate: '2024-06-01',
    reason: 'Confidential performance rating and promotion rationale',
    changeData: {
      changes: [
        {
          field: 'designationId',
          from: 'desig_old_01',
          fromLabel: 'Junior Frontend Engineer',
          to: 'desig_ess_test_01',
          toLabel: 'Senior Frontend Engineer',
        },
      ],
    },
    requestedBy: 'usr_admin_confidential',
    appliedAt: new Date('2024-06-01T09:00:00Z'),
  });

  // 6b. Finalized department transfer
  await db.insert(employeeActions).values({
    id: 'act_test_dept_01',
    tenantId,
    companyId,
    employeeId,
    actionType: 'department_change',
    status: 'applied',
    effectiveDate: '2024-03-01',
    reason: 'Internal mobility policy approval',
    changeData: {
      changes: [
        {
          field: 'departmentId',
          from: 'dept_old_01',
          fromLabel: 'Quality Assurance',
          to: 'dept_ess_test_01',
          toLabel: 'Engineering',
        },
      ],
    },
    requestedBy: 'usr_admin_confidential',
    appliedAt: new Date('2024-03-01T09:00:00Z'),
  });

  // 6c. Pending action (must NOT appear in career history)
  await db.insert(employeeActions).values({
    id: 'act_test_pending_01',
    tenantId,
    companyId,
    employeeId,
    actionType: 'designation_change',
    status: 'pending',
    effectiveDate: '2024-12-01',
    reason: 'Pending HR review',
    changeData: {
      changes: [
        {
          field: 'designationId',
          from: 'desig_ess_test_01',
          fromLabel: 'Senior Frontend Engineer',
          to: 'desig_lead_01',
          toLabel: 'Lead Frontend Engineer',
        },
      ],
    },
  });

  // 6d. Cancelled action (must NOT appear in career history)
  await db.insert(employeeActions).values({
    id: 'act_test_cancelled_01',
    tenantId,
    companyId,
    employeeId,
    actionType: 'location_transfer',
    status: 'cancelled',
    effectiveDate: '2024-05-01',
    reason: 'Cancelled due to employee request',
    changeData: {
      changes: [
        {
          field: 'locationId',
          from: 'loc_blr',
          fromLabel: 'Bengaluru',
          to: 'loc_mum',
          toLabel: 'Mumbai',
        },
      ],
    },
  });

  // 6e. Termination action (must NOT appear in career history allowlist)
  await db.insert(employeeActions).values({
    id: 'act_test_term_01',
    tenantId,
    companyId,
    employeeId,
    actionType: 'termination',
    status: 'applied',
    effectiveDate: '2024-09-01',
    reason: 'Internal confidential HR exit notes',
    changeData: {
      changes: [
        {
          field: 'employmentStatus',
          from: 'active',
          fromLabel: 'Active',
          to: 'terminated',
          toLabel: 'Terminated',
        },
      ],
    },
  });

  // 6f. Another employee's applied action (must NOT appear for employeeId)
  await db.insert(employeeActions).values({
    id: 'act_test_other_emp_01',
    tenantId,
    companyId,
    employeeId: 'emp_ess_mgr_01',
    actionType: 'designation_change',
    status: 'applied',
    effectiveDate: '2024-01-01',
    reason: 'Manager promotion',
    changeData: {
      changes: [
        {
          field: 'designationId',
          from: 'desig_lead_01',
          fromLabel: 'Lead',
          to: 'desig_ess_mgr_01',
          toLabel: 'Engineering Director',
        },
      ],
    },
  });

  // Obtain tokens
  const empLogin = await signInForTest('ess_emp@test.example');
  const nonEmpLogin = await signInForTest('non_emp@test.example');
  return { employeeToken: empLogin.token, nonEmployeeToken: nonEmpLogin.token };
}
