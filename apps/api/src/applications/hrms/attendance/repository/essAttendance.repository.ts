import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  attendanceRegularizations,
  attendanceOnDutyRequests,
  attendanceOvertimeRequests,
  attendanceCompOffRequests,
  type EmployeeAttendance,
  type AttendanceRegularization,
  type AttendanceOnDutyRequest,
  type AttendanceOvertimeRequest,
  type AttendanceCompOffRequest,
} from '../../../../db/schema.js';
import { attendanceRepository, AttendanceRepository } from './attendance.repository.js';

/**
 * Data access for the Attendance module's Employee Self-Service endpoints: the
 * signed-in employee's own attendance, punches and attendance requests.
 */
export class EssAttendanceRepository {
  constructor(private readonly attendanceRepo: AttendanceRepository = attendanceRepository) {}

  async getTodayAttendance(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
  ): Promise<EmployeeAttendance | null> {
    return this.attendanceRepo.getTodayAttendance(tenantId, companyId, employeeId, date);
  }

  async checkIn(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
    checkInTime: string,
    workLocation: string = 'office',
    notes?: string,
  ): Promise<EmployeeAttendance> {
    return this.attendanceRepo.checkIn(
      tenantId,
      companyId,
      employeeId,
      date,
      checkInTime,
      workLocation,
      notes,
    );
  }

  async checkOut(id: string, checkOutTime: string): Promise<EmployeeAttendance> {
    return this.attendanceRepo.checkOut(id, checkOutTime);
  }

  async getAttendanceHistory(
    tenantId: string,
    companyId: string,
    employeeId: string,
    limit: number = 30,
  ): Promise<EmployeeAttendance[]> {
    return this.attendanceRepo.getAttendanceHistory(tenantId, companyId, employeeId, limit);
  }

  async getEmployeeAttendanceForMonth(
    tenantId: string,
    companyId: string,
    employeeId: string,
    yearMonth: string,
  ): Promise<EmployeeAttendance[]> {
    return this.attendanceRepo.getEmployeeAttendanceForMonth(
      tenantId,
      companyId,
      employeeId,
      yearMonth,
    );
  }

  async getEmployeeDayPunches(
    tenantId: string,
    companyId: string,
    employeeId: string,
    date: string,
  ) {
    return this.attendanceRepo.getEmployeeDayPunches(tenantId, companyId, employeeId, date);
  }

  // Attendance Regularization
  async getAttendanceRegularizations(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<AttendanceRegularization[]> {
    const db = getDb();
    return db
      .select()
      .from(attendanceRegularizations)
      .where(
        and(
          eq(attendanceRegularizations.tenantId, tenantId),
          eq(attendanceRegularizations.companyId, companyId),
          eq(attendanceRegularizations.employeeId, employeeId),
        ),
      )
      .orderBy(desc(attendanceRegularizations.submittedAt));
  }

  // Attendance On-Duty Requests
  async getAttendanceOnDutyRequests(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<AttendanceOnDutyRequest[]> {
    const db = getDb();
    return db
      .select()
      .from(attendanceOnDutyRequests)
      .where(
        and(
          eq(attendanceOnDutyRequests.tenantId, tenantId),
          eq(attendanceOnDutyRequests.companyId, companyId),
          eq(attendanceOnDutyRequests.employeeId, employeeId),
        ),
      )
      .orderBy(desc(attendanceOnDutyRequests.submittedAt));
  }

  // Attendance Overtime Requests
  async getAttendanceOvertimeRequests(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<AttendanceOvertimeRequest[]> {
    const db = getDb();
    return db
      .select()
      .from(attendanceOvertimeRequests)
      .where(
        and(
          eq(attendanceOvertimeRequests.tenantId, tenantId),
          eq(attendanceOvertimeRequests.companyId, companyId),
          eq(attendanceOvertimeRequests.employeeId, employeeId),
        ),
      )
      .orderBy(desc(attendanceOvertimeRequests.createdAt));
  }

  // Attendance Comp-Off Requests
  async getAttendanceCompOffRequests(
    tenantId: string,
    companyId: string,
    employeeId: string,
  ): Promise<AttendanceCompOffRequest[]> {
    const db = getDb();
    return db
      .select()
      .from(attendanceCompOffRequests)
      .where(
        and(
          eq(attendanceCompOffRequests.tenantId, tenantId),
          eq(attendanceCompOffRequests.companyId, companyId),
          eq(attendanceCompOffRequests.employeeId, employeeId),
        ),
      )
      .orderBy(desc(attendanceCompOffRequests.createdAt));
  }
}
