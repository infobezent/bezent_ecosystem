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
    const allHolidays = balances.holidays.map(({ name, date, dayOfWeek }) => ({
      name,
      date,
      dayOfWeek,
    }));
    const upcomingHolidays = allHolidays.filter((h) => h.date >= todayStr).slice(0, 6);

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
      calendar: attWorkspace.calendar,
    };

    // Action center tasks derived from real assigned tasks
    const openTasks = allTasks.filter((t) => t.status !== 'completed');
    const actionCenterTasks: EssDashboardData['actionCenterTasks'] = openTasks
      .slice(0, 5)
      .map((t) => ({
        id: t.id,
        title: t.title,
        category: 'general' as const,
        subtitle: t.description || 'Assigned task',
        priority:
          t.priority === 'high'
            ? ('urgent' as const)
            : t.priority === 'medium'
              ? ('action_required' as const)
              : ('due_soon' as const),
        link: '/ess/tasks',
        dueDate: t.dueDate
          ? new Date(t.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : undefined,
      }));

    const shiftTiming =
      attWorkspace.today.shift?.isAssigned !== false &&
      attWorkspace.today.shift?.startTime &&
      attWorkspace.today.shift?.endTime
        ? `${attWorkspace.today.shift.startTime}–${attWorkspace.today.shift.endTime}`
        : attWorkspace.today.shift?.name || 'Unassigned';

    const pendingActionsCount = assignedTasksCount + pendingRequestsCount;
    const summaryParts: string[] = [];
    if (assignedTasksCount > 0) {
      summaryParts.push(`${assignedTasksCount} ${assignedTasksCount === 1 ? 'task' : 'tasks'}`);
    }
    if (pendingRequestsCount > 0) {
      summaryParts.push(
        `${pendingRequestsCount} pending ${pendingRequestsCount === 1 ? 'request' : 'requests'}`,
      );
    }

    const dailyBriefing = {
      pendingActionsCount,
      actionsSummary:
        summaryParts.length > 0
          ? `You have ${summaryParts.join(' and ')} awaiting attention.`
          : 'You are all caught up — no pending tasks or requests.',
      todayShift: shiftTiming,
      workLocation: attWorkspace.today.workLocation || summary.locationName || 'Office',
      upcomingEventTitle: upcomingHolidays[0]?.name,
    };

    // Published milestone achievement posters & real employee celebration feeds
    const [publishedFeed, celebrationCandidates] = await Promise.all([
      milestoneRepository.getCompanyFeedPosts(ctx.tenantId, ctx.companyId, 10).catch(() => []),
      this.repo.getCompanyCelebrationCandidates?.(ctx.tenantId, ctx.companyId).catch(() => []) ??
        Promise.resolve([]),
    ]);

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

    const todayMmDd = todayStr.slice(5, 10);
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

    const birthdayPosts: EssFeedPost[] = [];
    const anniversaryPosts: EssFeedPost[] = [];
    const newJoinerPosts: EssFeedPost[] = [];

    for (const emp of celebrationCandidates) {
      const fullName = `${emp.firstName}${emp.lastName ? ` ${emp.lastName}` : ''}`.trim();
      const deptSuffix = emp.departmentName ? ` • ${emp.departmentName}` : '';

      if (
        emp.dateOfBirth &&
        emp.dateOfBirth.length >= 10 &&
        emp.dateOfBirth.slice(5, 10) === todayMmDd
      ) {
        birthdayPosts.push({
          id: `bday-${emp.id}-${todayStr}`,
          type: 'birthday',
          title: `Happy Birthday, ${fullName}!`,
          subtitle: `Birthday${deptSuffix || ' • Today'}`,
          message: `Wishing ${emp.firstName} a wonderful birthday and a great year ahead!`,
          date: 'Today',
          badge: 'Birthday',
          likesCount: 0,
          commentsCount: 0,
          hasLiked: false,
        });
      }

      if (emp.joiningDate && emp.joiningDate.length >= 10) {
        const joinYear = Number(emp.joiningDate.slice(0, 4));
        if (emp.joiningDate.slice(5, 10) === todayMmDd && joinYear > 0 && joinYear < currentYear) {
          const years = currentYear - joinYear;
          anniversaryPosts.push({
            id: `anniv-${emp.id}-${todayStr}`,
            type: 'anniversary',
            title: `Happy ${years}-Year Work Anniversary, ${fullName}!`,
            subtitle: `Work Anniversary${deptSuffix || ' • Today'}`,
            message: `Celebrating ${years} ${years === 1 ? 'year' : 'years'} of ${emp.firstName} with the team!`,
            date: 'Today',
            badge: 'Anniversary',
            likesCount: 0,
            commentsCount: 0,
            hasLiked: false,
          });
        } else if (emp.joiningDate >= sevenDaysAgoStr && emp.joiningDate <= todayStr) {
          const [jy, jm, jd] = emp.joiningDate.split('-').map(Number);
          const joinDateLabel =
            emp.joiningDate === todayStr
              ? 'Today'
              : jy && jm && jd
                ? new Date(Date.UTC(jy, jm - 1, jd)).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'UTC',
                  })
                : emp.joiningDate;
          newJoinerPosts.push({
            id: `joiner-${emp.id}`,
            type: 'new_joiner',
            title: `Welcome, ${fullName}!`,
            subtitle: `New Joiner${deptSuffix}`,
            message: `${emp.firstName} joined the team${emp.departmentName ? ` in ${emp.departmentName}` : ''}. Welcome aboard!`,
            date: joinDateLabel,
            badge: 'New Joiner',
            likesCount: 0,
            commentsCount: 0,
            hasLiked: false,
          });
        }
      }
    }

    const companyFeed: EssFeedPost[] = [
      ...milestoneFeedPosts,
      ...birthdayPosts,
      ...anniversaryPosts,
      ...newJoinerPosts,
    ];

    // Upcoming calendar events derived from real upcoming company holidays
    const upcomingEvents = upcomingHolidays.slice(0, 5).map((h) => {
      const [, hm, hd] = h.date.split('-').map(Number);
      const monthDate = hm ? new Date(Date.UTC(currentYear, hm - 1, hd || 1)) : new Date();
      return {
        id: `hol-${h.date}`,
        title: h.name,
        dateStr: h.date,
        dayNumber: hd || 1,
        monthShort: monthDate
          .toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
          .toUpperCase(),
        category: 'Holiday',
        teamOrVenue: h.dayOfWeek,
      };
    });

    const growth = {
      learningProgressPercent: 0,
      activeCoursesCount: 0,
      activeGoalsCount: 0,
      pendingReviewsCount: 0,
    };

    const myTeam = summary.reportingManagerName
      ? {
          reportingManagerName: summary.reportingManagerName,
          reportingManagerDesignation: summary.reportingManagerDesignation || 'Reporting Manager',
          teamMembers: [],
        }
      : undefined;

    const profileFields = [
      summary.firstName,
      summary.lastName,
      summary.email,
      summary.workPhone,
      summary.departmentName,
      summary.designationTitle,
      summary.locationName,
      summary.reportingManagerName,
    ];
    const profileCompleteness = Math.round(
      (profileFields.filter((v) => Boolean(v && String(v).trim())).length / profileFields.length) *
        100,
    );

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
      latestPayslip: undefined,
      profileCompleteness,
      recentNotifications: notifications.slice(0, 5),
      upcomingHolidays,
      holidays: allHolidays,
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
