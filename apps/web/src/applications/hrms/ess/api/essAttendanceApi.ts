import { essRequest } from './essApi';

/**
 * ESS client of the Attendance module: the employee's attendance workspace,
 * punches and regularizations (/api/v1/ess/attendance*).
 */

export interface EssPunchEvent {
  id: string;
  punchType: 'in' | 'out' | 'break_in' | 'break_out' | 'auto' | 'unknown';
  punchTime: string;
  source: string;
  workLocation: string;
  notes?: string | null;
}

export interface EssShiftDetails {
  name: string | null;
  startTime: string | null;
  endTime: string | null;
  requiredHours: number;
  graceMinutes: number;
  breakAllowanceMinutes: number;
  isAssigned?: boolean;
  timeZone?: string | null;
  effectiveTimezone?: string | null;
  workingDays?: (string | number)[];
}

export interface EssAttendanceSummaryCounters {
  presentDays: number;
  absentDays: number;
  halfDays: number;
  leaveDays: number;
  payableDays: number;
  lateMarksCount: number;
  regularizationQuotaUsed: number;
  regularizationQuotaLimit: number;
  workedMinutes?: number;
  missingPunchesCount?: number;
}

export interface EssTodayAttendance {
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status:
    | 'present'
    | 'absent'
    | 'half_day'
    | 'on_leave'
    | 'holiday'
    | 'incomplete'
    | 'not_checked_in'
    | 'working'
    | 'on_break'
    | 'checked_out';
  workLocation: string;
  notes?: string | null;
  workedMinutes?: number;
  breakMinutes?: number;
  isOnBreak?: boolean;
  currentBreakType?: string | null;
  currentBreakStartTime?: string | null;
  breakAllowanceMinutes?: number;
  scheduledBreakLabel?: string | null;
  nextScheduledBreak?: {
    label: string;
    startTime: string;
    durationMinutes: number;
  } | null;
  shift?: EssShiftDetails;
  punches?: EssPunchEvent[];
  timezone?: string;
}

export interface EssAttendanceRecord {
  id: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: 'present' | 'absent' | 'half_day' | 'on_leave' | 'holiday' | 'incomplete';
  workLocation: string;
  notes?: string | null;
  workedMinutes?: number;
  breakMinutes?: number;
  lateMinutes?: number;
  earlyMinutes?: number;
  isLate?: boolean;
  isEarlyExit?: boolean;
  isMissingPunch?: boolean;
  isRegularized?: boolean;
  shiftScheduleRef?: string | null;
}

export interface EssMonthlyAttendanceSummary {
  month: string;
  present: number;
  halfDay: number;
  absent: number;
  onLeave: number;
  holiday: number;
  lateDays: number;
  workedMinutes: number;
}

/** The non-working days of one month (YYYY-MM), past or future. */
export interface EssAttendanceMonthCalendar {
  month: string;
  holidays: Array<{ date: string; name: string; type: string }>;
  weeklyOffs: string[];
}

/** How the company's attendance settings shape the employee's own history view. */
export interface EssAttendanceView {
  visibility: string;
  historyDays: number;
}

export interface EssAttendanceRegularizationDto {
  id: string;
  requestNumber: string;
  workday: string;
  date: string;
  requestType: string;
  category?: string;
  approvalStatus:
    | 'draft'
    | 'submitted'
    | 'under_review'
    | 'awaiting_info'
    | 'approved'
    | 'rejected'
    | 'cancelled';
  status: string;
  applicationStatus: 'not_applicable' | 'pending_application' | 'applied' | 'failed' | 'blocked';
  proposedCorrection: string;
  proposedCheckIn?: string | null;
  proposedCheckOut?: string | null;
  proposedStatus?: string | null;
  claimedHours?: number | null;
  reason: string;
  decisionRemarks?: string | null;
  decisionReason?: string | null;
  decidedAt?: string | null;
  submittedAt: string;
  createdAt: string;
}

/** The server asks for the employee's location before it will accept a punch. */
export function isLocationRequiredError(err: unknown): boolean {
  if (!err) return false;
  const code = (err as { code?: string })?.code;
  if (code === 'LOCATION_REQUIRED') return true;
  const message = (err as { message?: string })?.message;
  if (
    typeof message === 'string' &&
    (message.includes('LOCATION_REQUIRED') ||
      message.toLowerCase().includes('location is required'))
  ) {
    return true;
  }
  return false;
}

export interface PunchDeviceMetadata {
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  capturedAt?: number;
  source?: 'web' | 'mobile' | 'kiosk' | string;
  clientType?: string;
  platform?: string;
  selfieUrl?: string;
  mockLocation?: boolean;
  [key: string]: unknown;
}

/** A comp-off claim as the portal shows it, for the employee and for their manager. */
export interface EssCompOffClaim {
  id: string;
  requestNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  workDate: string;
  requestedCreditDays: number;
  approvedCreditDays: number;
  reason: string;
  status: string;
}

export interface EssCompOffEligibility {
  isEligible: boolean;
  eligibleCreditDays: number;
  reason: string | null;
}

export const essAttendanceApi = {
  // Attendance
  getAttendance: (params?: { month?: string }) =>
    essRequest<{
      today: EssTodayAttendance & { notes?: string | null };
      summary?: EssAttendanceSummaryCounters & {
        attendancePercent?: number;
        totalWorkingDays?: number;
      };
      calendar?: EssAttendanceMonthCalendar;
      history: EssAttendanceRecord[];
      monthlySummary?: EssMonthlyAttendanceSummary[];
      view?: EssAttendanceView;
    }>(params?.month ? `/attendance?month=${encodeURIComponent(params.month)}` : '/attendance'),
  checkIn: (payload: {
    workLocation?: 'office' | 'wfh' | 'on_duty' | 'field' | string;
    notes?: string;
    deviceMetadata?: PunchDeviceMetadata;
  }) =>
    essRequest<EssAttendanceRecord>('/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkOut: (payload?: { deviceMetadata?: PunchDeviceMetadata }) =>
    essRequest<EssAttendanceRecord>('/attendance/check-out', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
  startBreak: (payload: {
    breakType?: 'tea' | 'lunch' | 'personal';
    notes?: string;
    deviceMetadata?: PunchDeviceMetadata;
  }) =>
    essRequest<{ message: string; punch: EssPunchEvent }>('/attendance/break-start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  endBreak: (payload?: { notes?: string; deviceMetadata?: PunchDeviceMetadata }) =>
    essRequest<{ message: string; punch: EssPunchEvent }>('/attendance/break-end', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  getAttendanceRegularizations: () =>
    essRequest<EssAttendanceRegularizationDto[]>('/attendance/regularizations'),
  regularizeAttendance: (payload: {
    date: string;
    workday?: string;
    checkInTime?: string;
    checkOutTime?: string;
    proposedCheckIn?: string;
    proposedCheckOut?: string;
    proposedStatus?: string;
    claimedHours?: number;
    requestType?: string;
    reason: string;
  }) =>
    essRequest<EssAttendanceRegularizationDto>('/attendance/regularize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCompOffEligibility: (workDate: string) =>
    essRequest<EssCompOffEligibility>(
      `/attendance/comp-off/eligibility?workDate=${encodeURIComponent(workDate)}`,
    ),
  submitCompOff: (payload: { workDate: string; requestedCreditDays: number; reason: string }) =>
    essRequest<EssCompOffClaim>('/attendance/comp-off', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCompOffApprovals: () => essRequest<EssCompOffClaim[]>('/attendance/comp-off/approvals'),
  decideCompOff: (
    id: string,
    payload: { decision: 'approved' | 'rejected'; reviewNotes?: string },
  ) =>
    essRequest<EssCompOffClaim>(`/attendance/comp-off/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOnDutyTypes: () =>
    essRequest<Array<{ id: string; name: string }>>('/attendance/on-duty/types'),
  submitOnDuty: (payload: {
    startDate: string;
    endDate: string;
    durationType: 'full_day' | 'half_day';
    odTypeId?: string;
    odTypeName?: string;
    locationOrSite?: string;
    reason: string;
  }) =>
    essRequest<Record<string, unknown>>('/attendance/on-duty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
