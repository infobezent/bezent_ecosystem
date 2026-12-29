/** Employee Self-Service types of the Attendance module (served under /api/v1/ess/attendance). */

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

/** The non-working days of one month (YYYY-MM), past or future, for the employee's calendar. */
export interface EssAttendanceMonthCalendar {
  month: string;
  holidays: Array<{ date: string; name: string; type: string }>;
  weeklyOffs: string[];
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

export interface CheckInInput {
  workLocation?: string;
  notes?: string;
  source?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api';
  /** Client-reported location/device details (latitude, longitude, accuracy, ...). */
  deviceMetadata?: Record<string, unknown>;
  /** Set by the server from the request, never from the client body. */
  clientIp?: string;
  deviceToken?: string;
  userAgent?: string;
  onDeviceRegistered?: (token: string) => void;
  verifiedSource?: 'web' | 'mobile';
  strictChannelValidation?: boolean;
}

export interface CheckOutInput {
  notes?: string;
  source?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api';
  deviceMetadata?: Record<string, unknown>;
  clientIp?: string;
  deviceToken?: string;
  userAgent?: string;
  onDeviceRegistered?: (token: string) => void;
  verifiedSource?: 'web' | 'mobile';
  strictChannelValidation?: boolean;
}

export interface BreakPunchInput {
  breakType?: 'tea' | 'lunch' | 'personal';
  notes?: string;
  source?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api';
  deviceMetadata?: Record<string, unknown>;
  clientIp?: string;
  deviceToken?: string;
  userAgent?: string;
  onDeviceRegistered?: (token: string) => void;
  verifiedSource?: 'web' | 'mobile';
  strictChannelValidation?: boolean;
}

export interface RegularizeAttendanceInput {
  date?: string;
  workday?: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  proposedCheckIn?: string | null;
  proposedCheckOut?: string | null;
  proposedStatus?: string | null;
  claimedHours?: number | null;
  requestType?: string;
  reason: string;
  evidenceAttachments?: Array<{ name: string; size: string; url?: string }>;
}

export interface EssAttendanceRegularizationDto {
  id: string;
  requestNumber: string;
  workday: string;
  date: string;
  requestType: string;
  category?: string;
  approvalStatus: string;
  status: string;
  applicationStatus: string;
  proposedCorrection: string;
  proposedCheckIn?: string | null;
  proposedCheckOut?: string | null;
  proposedStatus?: string | null;
  claimedHours?: number | null;
  reason: string;
  decisionRemarks: string | null;
  decisionReason: string | null;
  decidedAt?: string | null;
  submittedAt: string;
  assignedTo?: string | null;
  assignedQueue?: string | null;
  createdAt: string;
}
