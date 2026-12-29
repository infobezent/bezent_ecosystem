import type { BalancePrecision } from '../../settings/leave/types/settings.types';
import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';
import type {
  EssAttendanceMonthCalendar,
  EssAttendanceRecord,
  EssTodayAttendance,
} from './essAttendanceApi';
import type { EssLeaveBalanceItem } from './essLeaveApi';
import type { EssEmployeeSummary } from './essProfileApi';

/*
 * ESS shell client: the dashboard, tasks, notifications and payslips, plus the
 * HTTP helper every ESS client shares. Each HRMS module has its own client in
 * this folder: essAttendanceApi, essTimesheetsApi, essLeaveApi, essProfileApi.
 */

const API_BASE = `${appConfig.apiBaseUrl}/ess`;

export const ACTIVE_COMPANY_KEY = 'bezent_active_company_id';

/* ── Domain Types ─────────────────────────────────────────────────── */

export interface EssNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'action_required';
  isRead: boolean;
  link?: string | null;
  createdAt: string;
}

export interface EssMonthlyAttendanceSnapshot {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  attendancePercent: number;
  totalWorkingDays: number;
  history?: EssAttendanceRecord[];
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
  leaveBalancePrecision?: BalancePrecision;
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
  recentNotifications: EssNotification[];
  upcomingHolidays: Array<{ name: string; date: string; dayOfWeek: string }>;
  holidays?: Array<{ name: string; date: string; dayOfWeek: string }>;
}

export interface EssTask {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  createdAt: string;
}

/* ── HTTP client ──────────────────────────────────────────────────── */

// Authentication travels via the HttpOnly session cookie (ADR-018), carried
// automatically by authorizedFetch's credentials: 'include'.
function getHeaders(): Record<string, string> {
  const companyId =
    typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_COMPANY_KEY) : null;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (companyId) headers['X-Company-Id'] = companyId;
  return headers;
}

/** Calls the ESS API (/api/v1/ess) for the active company. Shared by every ESS client. */
export async function essRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const resp = await authorizedFetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...getHeaders(), ...(options.headers as Record<string, string> | undefined) },
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      body?.error?.message ??
      (typeof body?.error === 'string' ? body.error : undefined) ??
      `Request failed with status ${resp.status}`;
    throw Object.assign(new Error(msg), { code: body?.error?.code as string | undefined });
  }
  return (body?.data !== undefined ? body.data : body) as T;
}

/* ── API methods ─────────────────────────────────────────────────── */

export const essApi = {
  // Dashboard
  getDashboard: () => essRequest<EssDashboardData>('/dashboard'),

  // Tasks
  getTasks: () => essRequest<{ tasks: EssTask[] }>('/tasks'),
  updateTaskStatus: (id: string, status: EssTask['status']) =>
    essRequest<EssTask>(`/tasks/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Notifications
  getNotifications: () =>
    essRequest<{ notifications: EssNotification[]; unreadCount: number }>('/notifications'),
  markNotificationRead: (id: string) =>
    essRequest<EssNotification>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () =>
    essRequest<{ markedCount: number }>('/notifications/read-all', { method: 'POST' }),

  // Payslips
  getPayslips: () =>
    essRequest<{ enabled: boolean; message: string; payslips: unknown[] }>('/payslips'),
};
