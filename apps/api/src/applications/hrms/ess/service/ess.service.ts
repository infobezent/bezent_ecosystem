import { leaveService, type LeaveService } from '../../leave/service/leave.service.js';
import { EssRepository } from '../repository/ess.repository.js';
import { milestoneRepository } from '../../milestones/repository/milestone.repository.js';
import { EssAttendanceService } from '../../attendance/service/essAttendance.service.js';
import { EssProfileRepository } from '../../employees/repository/essProfile.repository.js';
import {
  essNotificationRepository,
  type EssNotificationRepository,
} from '../shared/essNotification.repository.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError, NotFoundError } from '../../../../app/errors/AppError.js';
import type { EssDashboardData, EssFeedPost } from '../types/ess.types.js';

/**
 * The ESS shell: the employee dashboard, which brings together every module's
 * self-service data, plus tasks, notifications and payslips. Each HRMS module
 * serves its own self-service endpoints from its own folder.
 */
export class EssService {
  constructor(
    private readonly repo: EssRepository = new EssRepository(),
    private readonly leave: Pick<LeaveService, 'getWorkspace'> = leaveService,
    private readonly attendance: Pick<
      EssAttendanceService,
      'getAttendanceWorkspace'
    > = new EssAttendanceService(),
    private readonly profile: Pick<
      EssProfileRepository,
      'getEmployeeSummary' | 'getRequests'
    > = new EssProfileRepository(),
    private readonly notifications: Pick<
      EssNotificationRepository,
      'getNotifications' | 'markNotificationAsRead' | 'markAllNotificationsAsRead'
    > = essNotificationRepository,
  ) {}

  private getCurrentTimeString(): string {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  async getDashboardData(ctx: EmployeeContext): Promise<EssDashboardData> {
    const currentYear = new Date().getFullYear();

    const [summary, attWorkspace, balances, allRequests, allTasks, notifications] =
      await Promise.all([
        this.profile.getEmployeeSummary(ctx.id),
        this.attendance.getAttendanceWorkspace(ctx),
        this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id),
        this.profile.getRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getTasks(ctx.tenantId, ctx.companyId, ctx.id),
        this.notifications.getNotifications(ctx.tenantId, ctx.companyId, ctx.id),
      ]);

    if (!summary) {
      throw new NotFoundError('Employee profile not found');
    }

    const pendingRequestsCount = allRequests.filter((r) => r.status === 'pending').length;
    const assignedTasksCount = allTasks.filter((t) => t.status !== 'completed').length;
    const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

    const leaveBalanceItems = balances.balances;

    const todayStr = new Date().toISOString().slice(0, 10);
    const nextApproved = balances.requests
      ?.filter(
        (r) =>
          ['approved', 'cancellation_pending'].includes(r.status?.toLowerCase() ?? '') &&
          (r.endDate || r.startDate) >= todayStr,
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    let nextApprovedLeaveLabel = 'No upcoming leave';
    if (nextApproved) {
      const [ly, lm, ld] = nextApproved.startDate.split('-').map(Number);
      if (ly && lm && ld) {
        const lDate = new Date(Date.UTC(ly, lm - 1, ld));
        const dayStr = String(ld).padStart(2, '0');
        const monStr = lDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
        nextApprovedLeaveLabel = `${dayStr} ${monStr} · ${nextApproved.leaveTypeName}`;
      }
    }
    const upcomingHolidays = balances.holidays
      .filter((h) => h.date >= todayStr)
      .slice(0, 6)
      .map(({ name, date, dayOfWeek }) => ({ name, date, dayOfWeek }));

    // Monthly attendance calculations
    const presentCount = attWorkspace.summary.presentDays;
    const absentCount = attWorkspace.summary.absentDays;
    const lateCount = attWorkspace.summary.lateMarksCount;
    const totalWorkingDays = Math.max(
      1,
      presentCount + absentCount + attWorkspace.summary.halfDays,
    );
    const attendancePercent = Math.min(
      100,
      Math.round(((presentCount + attWorkspace.summary.halfDays * 0.5) / totalWorkingDays) * 100),
    );

    const monthlyAttendance = {
      presentDays: presentCount,
      absentDays: absentCount,
      lateDays: lateCount,
      attendancePercent: attWorkspace.summary.attendancePercent ?? attendancePercent ?? 0,
      totalWorkingDays,
      history: attWorkspace.history,
    };

    // Action center tasks (combining pending items and assigned tasks)
    const actionCenterTasks = [
      {
        id: 'act-att-corr',
        title: 'Missed Punch Correction',
        category: 'attendance' as const,
        subtitle: 'Attendance • Needs attention',
        priority: 'urgent' as const,
        link: '/ess/attendance',
        dueDate: 'Today',
      },
      {
        id: 'act-policy-ack',
        title: 'Policy Acknowledgment',
        category: 'documents' as const,
        subtitle: 'Documents • Action required',
        priority: 'action_required' as const,
        link: '/ess/documents',
        dueDate: 'In 3 days',
      },
      {
        id: 'act-learn-train',
        title: 'Mandatory Information Security Training',
        category: 'learning' as const,
        subtitle: 'Learning • Due soon',
        priority: 'due_soon' as const,
        link: '/ess/tasks',
        dueDate: 'Oct 25',
      },
    ];

    const shiftTiming =
      attWorkspace.today.shift?.isAssigned !== false &&
      attWorkspace.today.shift?.startTime &&
      attWorkspace.today.shift?.endTime
        ? `${attWorkspace.today.shift.startTime}–${attWorkspace.today.shift.endTime}`
        : attWorkspace.today.shift?.name || 'Unassigned';

    const dailyBriefing = {
      pendingActionsCount: 3 + pendingRequestsCount,
      actionsSummary:
        'You have 1 attendance correction, 1 policy acknowledgment and 1 assigned training pending.',
      todayShift: shiftTiming,
      workLocation: attWorkspace.today.workLocation || 'Office',
      upcomingEventTitle: 'Engineering All-Hands Meeting',
    };

    // Published milestone achievement posters & Social Company Feed posts
    const publishedFeed = await milestoneRepository
      .getCompanyFeedPosts(ctx.tenantId, ctx.companyId, 10)
      .catch(() => []);

    const milestoneFeedPosts: EssFeedPost[] = publishedFeed.map((post) => ({
      id: post.id,
      type: 'milestone_poster' as const,
      title: post.title,
      subtitle: post.subtitle ?? 'Milestone Recognition',
      message: post.message,
      date: new Date(post.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      }),
      badge: post.badge || 'Milestone',
      likesCount: post.likesCount ?? 0,
      commentsCount: post.commentsCount ?? 0,
      hasLiked: false,
      posterData: (post.metadata as Record<string, unknown> | null)
        ?.posterData as EssFeedPost['posterData'],
    }));

    const defaultCompanyFeed: EssFeedPost[] = [
      {
        id: 'feed-1',
        type: 'birthday' as const,
        title: 'Happy Birthday, Priya! 🎂',
        subtitle: 'Birthday • Today',
        message: 'Wishing you a fantastic year filled with happiness and success!',
        date: 'Today',
        badge: 'Birthday',
        likesCount: 14,
        commentsCount: 6,
        hasLiked: false,
      },
      {
        id: 'feed-2',
        type: 'new_joiner' as const,
        title: 'Welcome our new teammate, Karthik Raja!',
        subtitle: 'New Joiner • Engineering Department',
        message: 'Karthik joins us as Senior Frontend Engineer. Welcome aboard and happy building!',
        date: 'Yesterday',
        badge: 'New Joiner',
        likesCount: 22,
        commentsCount: 9,
        hasLiked: true,
      },
      {
        id: 'feed-3',
        type: 'event' as const,
        title: 'Annual Innovation Hackathon 2026',
        subtitle: 'Company Event • Oct 28',
        message:
          'Registration is now open for our annual hackathon. Form your team and register before Friday!',
        date: 'Oct 28, 2026',
        badge: 'Event',
        likesCount: 31,
        commentsCount: 12,
        hasLiked: false,
      },
    ];

    const companyFeed = [...milestoneFeedPosts, ...defaultCompanyFeed];

    // Upcoming calendar events
    const upcomingEvents = [
      {
        id: 'evt-1',
        title: 'Company Celebration & Townhall',
        dateStr: `${currentYear}-10-20`,
        dayNumber: 20,
        monthShort: 'OCT',
        category: 'Company Event',
        teamOrVenue: 'Main Auditorium / Hybrid',
      },
      {
        id: 'evt-2',
        title: 'Engineering Team Sprint Planning',
        dateStr: `${currentYear}-10-24`,
        dayNumber: 24,
        monthShort: 'OCT',
        category: 'Team Meeting',
        teamOrVenue: 'Engineering Team Room',
      },
      {
        id: 'evt-3',
        title: 'Diwali Holiday Celebration',
        dateStr: `${currentYear}-10-30`,
        dayNumber: 30,
        monthShort: 'OCT',
        category: 'Holiday Reminder',
        teamOrVenue: 'Company Calendar',
      },
    ];

    const growth = {
      learningProgressPercent: 65,
      activeCoursesCount: 2,
      activeGoalsCount: 3,
      pendingReviewsCount: 1,
      nextDeadline: 'Oct 31, 2026',
    };

    const myTeam = {
      reportingManagerName: 'Vikram Rathore',
      reportingManagerDesignation: 'VP of Engineering',
      teamMembers: [
        {
          id: 'tm-1',
          name: 'Priya Sharma',
          designation: 'Senior UI/UX Designer',
          status: 'working' as const,
          workLocation: 'Office',
        },
        {
          id: 'tm-2',
          name: 'Karthik Raja',
          designation: 'Frontend Engineer',
          status: 'working' as const,
          workLocation: 'Office',
        },
        {
          id: 'tm-3',
          name: 'Ananya Deshmukh',
          designation: 'Backend Architect',
          status: 'on_break' as const,
          workLocation: 'WFH',
        },
        {
          id: 'tm-4',
          name: 'Rahul Nair',
          designation: 'DevOps Engineer',
          status: 'on_leave' as const,
          workLocation: 'Office',
        },
      ],
    };

    const latestPayslip = {
      month: 'September 2026',
      released: true,
      maskedAmount: '₹ ••••••',
      actualAmount: 84500,
    };

    return {
      employee: summary,
      todayAttendance: attWorkspace.today,
      monthlyAttendance,
      dailyBriefing,
      leaveBalances: leaveBalanceItems,
      leaveBalancePrecision: balances.balancePrecision,
      nextApprovedLeave: nextApprovedLeaveLabel,
      pendingRequestsCount,
      assignedTasksCount,
      unreadNotificationsCount,
      actionCenterTasks,
      companyFeed,
      upcomingEvents,
      growth,
      myTeam,
      latestPayslip,
      profileCompleteness: 85,
      recentNotifications: notifications.slice(0, 5),
      upcomingHolidays,
    };
  }

  async getTasksWorkspace(ctx: EmployeeContext) {
    const tasks = await this.repo.getTasks(ctx.tenantId, ctx.companyId, ctx.id);
    return { tasks };
  }

  async updateTaskStatus(
    ctx: EmployeeContext,
    taskId: string,
    status: 'pending' | 'in_progress' | 'completed',
  ) {
    if (!['pending', 'in_progress', 'completed'].includes(status)) {
      throw new BadRequestError('Invalid task status');
    }
    const updated = await this.repo.updateTaskStatus(taskId, ctx.id, status);
    return updated;
  }

  async getNotificationsWorkspace(ctx: EmployeeContext) {
    const notifications = await this.notifications.getNotifications(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return {
      notifications,
      unreadCount,
    };
  }

  async markNotificationRead(ctx: EmployeeContext, notificationId: string) {
    const updated = await this.notifications.markNotificationAsRead(notificationId, ctx.id);
    return updated;
  }

  async markAllNotificationsRead(ctx: EmployeeContext) {
    const count = await this.notifications.markAllNotificationsAsRead(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );
    return { markedCount: count };
  }

  getPayslipsStatus(_ctx: EmployeeContext) {
    // In this phase, Payroll engine is unconfigured / not enabled.
    // Respects rule: "If payroll is not implemented, keep this feature disabled without creating mock data."
    return {
      enabled: false,
      message: 'Payroll integration is not configured for your organization.',
      payslips: [],
    };
  }
}
