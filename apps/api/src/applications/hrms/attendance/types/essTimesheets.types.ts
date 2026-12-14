/** Employee Self-Service timesheet inputs (served under /api/v1/ess/timesheets). */

export interface LogTimesheetInput {
  date: string;
  projectName: string;
  taskDescription: string;
  hours: number;
}

export interface UpdateTimesheetInput {
  date?: string;
  projectName?: string;
  taskDescription?: string;
  hours?: number;
}
