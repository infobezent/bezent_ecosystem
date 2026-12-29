import type { EmployeeAttendance } from '../../attendance/types/attendance.types.js';
import type {
  EssAttendanceMonthCalendar,
  EssTodayAttendance,
} from '../../attendance/types/essAttendance.types.js';
import type { EssLeaveBalanceItem } from '../../leave/types/essLeave.types.js';
import type { EssEmployeeSummary } from '../../employees/types/essProfile.types.js';

/**
 * Types of the ESS shell: the employee dashboard. Each HRMS module keeps its
 * own self-service types (attendance/types/essAttendance.types.ts,
 * leave/types/essLeave.types.ts, employees/types/essProfile.types.ts).
 */

export interface EssMonthlyAttendanceSnapshot {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  attendancePercent: number;
  totalWorkingDays: number;
  history?: EmployeeAttendance[];
  calendar?: EssAttendanceMonthCalendar;
}

export interface EssActionCenterItem {
  id: string;
  title: string;
  category: 'attendance' | 'documents' | 'learning' | 'onboarding' | 'performance' | 'general';
  subtitle: string;
  priority: 'urgent' | 'action_required' | 'due_soon';
  link: string;
  dueDate?: string;
}

export interface EssFeedPost {
  id: string;
  type:
    | 'birthday'
    | 'new_joiner'
    | 'anniversary'
    | 'holiday'
    | 'event'
    | 'announcement'
    | 'milestone_poster';
  title: string;
  subtitle: string;
  message: string;
  date: string;
  badge: string;
  likesCount: number;
  commentsCount: number;
  hasLiked?: boolean;
  posterData?: {
    employeeName: string;
    milestoneKey: string;
    milestoneTitle: string;
    hours: number;
    headline: string;
    quote: string;
    posterUrl?: string;
    avatarUrl?: string;
    issuedAt?: string;
  };
}

export interface EssUpcomingEventItem {
  id: string;
  title: string;
  dateStr: string;
  dayNumber: number;
  monthShort: string;
  category: string;
  teamOrVenue: string;
}

export interface EssGrowthSnapshot {
  learningProgressPercent: number;
  activeCoursesCount: number;
  activeGoalsCount: number;
  pendingReviewsCount: number;
  nextDeadline?: string;
}

export interface EssTeamMember {
  id: string;
  name: string;
  designation: string;
  status: 'working' | 'on_break' | 'on_leave' | 'off_duty';
  workLocation: string;
}

export interface EssTeamSnapshot {
  reportingManagerName: string;
  reportingManagerDesignation: string;
  teamMembers: EssTeamMember[];
}

export interface EssDailyBriefing {
  pendingActionsCount: number;
  actionsSummary: string;
  todayShift: string;
  workLocation: string;
  upcomingEventTitle?: string;
}

export interface EssLatestPayslipSnapshot {
  month: string;
  released: boolean;
  maskedAmount: string;
  actualAmount: number;
}

export interface EssDashboardData {
  employee: EssEmployeeSummary;
  todayAttendance: EssTodayAttendance;
  monthlyAttendance: EssMonthlyAttendanceSnapshot;
  dailyBriefing: EssDailyBriefing;
  leaveBalances: EssLeaveBalanceItem[];
  leaveBalancePrecision: 'whole_numbers' | 'half' | 'two_decimals';
  nextApprovedLeave?: string | null;
  pendingRequestsCount: number;
  assignedTasksCount: number;
  unreadNotificationsCount: number;
  actionCenterTasks: EssActionCenterItem[];
  companyFeed: EssFeedPost[];
  upcomingEvents: EssUpcomingEventItem[];
  growth: EssGrowthSnapshot;
  myTeam?: EssTeamSnapshot;
  latestPayslip?: EssLatestPayslipSnapshot;
  profileCompleteness: number;
  recentNotifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    isRead: boolean;
    link?: string | null;
    createdAt: Date | string;
  }>;
  upcomingHolidays: Array<{
    name: string;
    date: string;
    dayOfWeek: string;
  }>;
  holidays?: Array<{
    name: string;
    date: string;
    dayOfWeek: string;
  }>;
}
