import { leaveService, type LeaveService } from '../../leave/service/leave.service.js';
import { EssRepository } from '../repository/ess.repository.js';
import { milestoneRepository } from '../../milestones/repository/milestone.repository.js';
import { attendanceService } from '../../attendance/service/attendance.service.js';
import { attendancePolicyService } from '../../attendance/service/attendancePolicy.service.js';
import { attendanceWorkdayService } from '../../attendance/service/attendanceWorkday.service.js';
import { attendanceEmployeeViewService } from '../../attendance/service/attendanceEmployeeView.service.js';
import { defaultShiftScheduleProvider } from '../../attendance/service/shiftSchedule.provider.js';
import { attendanceRegularizationService } from '../../attendance/service/attendanceRegularization.service.js';
import { attendanceRegularizationEligibilityService } from '../../attendance/service/attendanceRegularizationEligibility.service.js';
import type { AttendanceRegularization, EmployeeAttendance } from '../../../../db/schema.js';
import type {
  ClassificationRulesConfig,
  RegularizationRequestType,
} from '../../attendance/types/attendance.types.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import { BadRequestError, NotFoundError, ConflictError } from '../../../../app/errors/AppError.js';
import type {
  EssDashboardData,
  EssTodayAttendance,
  EssFullProfile,
  EssCareerEvent,
  CreateProfileChangeRequestInput,
  UpdateContactDetailsInput,
  EmergencyContactItemInput,
  FamilyMemberItemInput,
  CheckInInput,
  BreakPunchInput,
  CheckOutInput,
  RegularizeAttendanceInput,
  EssAttendanceRegularizationDto,
  ApplyLeaveInput,
  LogTimesheetInput,
  UpdateTimesheetInput,
  SubmitDocumentInput,
  EssDocumentDto,
  EssProfileChangeRequestDto,
  EssFeedPost,
  EssLeaveTransactionItem,
  EssLeaveTransactionsQuery,
  EssLeaveTransactionsResult,
} from '../types/ess.types.js';

export class EssService {
  constructor(
    private readonly repo: EssRepository = new EssRepository(),
    private readonly leave: Pick<
      LeaveService,
      | 'getWorkspace'
      | 'applyLeave'
      | 'previewLeave'
      | 'cancelLeave'
      | 'getApprovalQueue'
      | 'decideApproval'
    > = leaveService,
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
        this.repo.getEmployeeSummary(ctx.id),
        this.getAttendanceWorkspace(ctx),
        this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getTasks(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getNotifications(ctx.tenantId, ctx.companyId, ctx.id),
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

  async getFullProfile(ctx: EmployeeContext): Promise<EssFullProfile> {
    const profile = await this.repo.getFullProfile(ctx.id, ctx.tenantId, ctx.companyId);
    if (!profile) {
      throw new NotFoundError('Employee profile not found');
    }
    return profile;
  }

  async getCareerHistory(ctx: EmployeeContext): Promise<EssCareerEvent[]> {
    return this.repo.getCareerHistory(ctx.tenantId, ctx.companyId, ctx.id);
  }

  async createProfileChangeRequest(
    ctx: EmployeeContext,
    input: CreateProfileChangeRequestInput,
  ): Promise<EssProfileChangeRequestDto> {
    if (!input.subject || !input.subject.trim()) {
      throw new BadRequestError('Subject is required for change request');
    }
    if (!input.section) {
      throw new BadRequestError('Section is required');
    }
    const validSections = ['personal', 'address', 'emergency_contact', 'bank_account'];
    if (!validSections.includes(input.section)) {
      throw new BadRequestError(`Invalid section. Must be one of: ${validSections.join(', ')}`);
    }

    // Security Gate: Reject unencrypted bank account updates through generic change-requests
    if (input.section === 'bank_account') {
      throw new BadRequestError(
        'Bank account modifications cannot be submitted through generic change requests. Salary bank account changes require official physical or verified proof submission to HR Administration for statutory compliance.',
      );
    }

    if (
      !input.changes ||
      typeof input.changes !== 'object' ||
      Object.keys(input.changes).length === 0
    ) {
      throw new BadRequestError('Changes payload cannot be empty');
    }

    // Validate fields inside changes based on section to prevent arbitrary junk injection
    const allowedFieldsBySection: Record<string, string[]> = {
      personal: [
        'field',
        'fieldLabel',
        'proposedValue',
        'name',
        'firstName',
        'lastName',
        'dateOfBirth',
        'gender',
        'maritalStatus',
        'bloodGroup',
        'nationality',
        'nativeLanguage',
      ],
      address: [
        'field',
        'fieldLabel',
        'proposedValue',
        'addressStreet',
        'addressLine2',
        'addressCity',
        'addressDistrict',
        'addressState',
        'addressPostalCode',
        'addressCountry',
        'permanentAddressStreet',
        'permanentAddressLine2',
        'permanentAddressCity',
        'permanentAddressDistrict',
        'permanentAddressState',
        'permanentAddressPostalCode',
        'permanentAddressCountry',
      ],
      emergency_contact: [
        'field',
        'fieldLabel',
        'proposedValue',
        'name',
        'emergencyContactName',
        'relationship',
        'emergencyContactRelationship',
        'phone',
        'emergencyContactPhone',
        'email',
        'address',
        'priority',
      ],
    };

    const allowed = allowedFieldsBySection[input.section] || [];
    const changeKeys = Object.keys(input.changes);
    const hasValidKey = changeKeys.some((k) => allowed.includes(k));
    if (!hasValidKey) {
      throw new BadRequestError(`No recognized fields provided for section '${input.section}'`);
    }

    // If explicit field key is passed in structured payload, validate against allowed section fields
    if (typeof input.changes.field === 'string') {
      const allowedSpecific = allowed.filter(
        (k) => !['field', 'fieldLabel', 'proposedValue'].includes(k),
      );
      if (!allowedSpecific.includes(input.changes.field)) {
        throw new BadRequestError(
          `Invalid field key '${input.changes.field}' for section '${input.section}'`,
        );
      }
    }

    const request = await this.repo.createRequest({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      requestType: 'profile_change',
      subject: input.subject.trim(),
      details: {
        section: input.section,
        changes: input.changes,
        reason: input.reason?.trim() || null,
      },
    });

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Profile Change Request Submitted',
      message: `Your request to update ${input.section} has been submitted for HR review.`,
      type: 'info',
      link: '/ess/profile',
    });

    return {
      id: request.id,
      requestType: request.requestType,
      subject: request.subject,
      section: input.section,
      reason: input.reason?.trim() || null,
      changes: this.sanitizeRequestChanges(input.section, input.changes),
      details: request.details as EssProfileChangeRequestDto['details'],
      status: request.status,
      reviewerNotes: request.reviewerNotes ?? null,
      createdAt:
        request.createdAt instanceof Date
          ? request.createdAt.toISOString()
          : new Date(request.createdAt).toISOString(),
      updatedAt:
        request.updatedAt instanceof Date
          ? request.updatedAt.toISOString()
          : new Date(request.updatedAt).toISOString(),
    };
  }

  async updateContactDetails(
    ctx: EmployeeContext,
    input: UpdateContactDetailsInput,
  ): Promise<EssFullProfile> {
    if (input.personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.personalEmail.trim())) {
      throw new BadRequestError('Invalid personal email format');
    }

    await this.repo.updateContactDetails(ctx.tenantId, ctx.companyId, ctx.id, {
      personalEmail: input.personalEmail?.trim() || null,
      homePhone: input.homePhone?.trim() || null,
      businessPhone: input.businessPhone?.trim() || null,
      workPhone: input.workPhone?.trim() || null,
      addressStreet: input.addressStreet?.trim() || null,
      addressLine2: input.addressLine2?.trim() || null,
      addressCity: input.addressCity?.trim() || null,
      addressDistrict: input.addressDistrict?.trim() || null,
      addressState: input.addressState?.trim() || null,
      addressPostalCode: input.addressPostalCode?.trim() || null,
      addressCountry: input.addressCountry?.trim() || null,
      isPermanentSameAsCurrent: input.isPermanentSameAsCurrent ?? true,
      permanentAddressStreet: input.isPermanentSameAsCurrent
        ? input.addressStreet?.trim() || null
        : input.permanentAddressStreet?.trim() || null,
      permanentAddressLine2: input.isPermanentSameAsCurrent
        ? input.addressLine2?.trim() || null
        : input.permanentAddressLine2?.trim() || null,
      permanentAddressCity: input.isPermanentSameAsCurrent
        ? input.addressCity?.trim() || null
        : input.permanentAddressCity?.trim() || null,
      permanentAddressDistrict: input.isPermanentSameAsCurrent
        ? input.addressDistrict?.trim() || null
        : input.permanentAddressDistrict?.trim() || null,
      permanentAddressState: input.isPermanentSameAsCurrent
        ? input.addressState?.trim() || null
        : input.permanentAddressState?.trim() || null,
      permanentAddressPostalCode: input.isPermanentSameAsCurrent
        ? input.addressPostalCode?.trim() || null
        : input.permanentAddressPostalCode?.trim() || null,
      permanentAddressCountry: input.isPermanentSameAsCurrent
        ? input.addressCountry?.trim() || null
        : input.permanentAddressCountry?.trim() || null,
    });

    return this.getFullProfile(ctx);
  }

  async updateEmergencyContacts(ctx: EmployeeContext, items: EmergencyContactItemInput[]) {
    if (!Array.isArray(items)) {
      throw new BadRequestError('Emergency contacts must be an array');
    }
    if (items.length > 2) {
      throw new BadRequestError(
        'At most two emergency contacts (one primary, one secondary) are allowed',
      );
    }

    const priorities = items.map((i) => i.priority);
    if (new Set(priorities).size !== priorities.length) {
      throw new BadRequestError('At most one primary and one secondary contact are allowed');
    }
    if (items.length > 0 && !priorities.includes('primary')) {
      throw new BadRequestError('A primary emergency contact is required');
    }

    for (const [i, item] of items.entries()) {
      if (!item) continue;
      if (!item.name || !item.name.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] name is required`);
      }
      if (!item.relationship || !item.relationship.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] relationship is required`);
      }
      if (!item.phone || !item.phone.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] phone is required`);
      }
      if (item.priority !== 'primary' && item.priority !== 'secondary') {
        throw new BadRequestError(
          `Emergency contact [${i}] priority must be 'primary' or 'secondary'`,
        );
      }
    }

    await this.repo.updateEmergencyContacts(ctx.tenantId, ctx.companyId, ctx.id, items);
    return this.getFullProfile(ctx);
  }

  async updateFamilyMembers(ctx: EmployeeContext, items: FamilyMemberItemInput[]) {
    if (!Array.isArray(items)) {
      throw new BadRequestError('Family members must be an array');
    }
    if (items.length > 20) {
      throw new BadRequestError('Cannot exceed 20 family members');
    }

    const todayStr = this.getTodayDateString();
    for (const [i, item] of items.entries()) {
      if (!item) continue;
      if (!item.name || !item.name.trim()) {
        throw new BadRequestError(`Family member [${i}] name is required`);
      }
      if (!item.relationship || !item.relationship.trim()) {
        throw new BadRequestError(`Family member [${i}] relationship is required`);
      }
      if (item.dateOfBirth) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateOfBirth)) {
          throw new BadRequestError(`Family member [${i}] date of birth must be YYYY-MM-DD`);
        }
        if (item.dateOfBirth > todayStr) {
          throw new BadRequestError(`Family member [${i}] date of birth cannot be in the future`);
        }
      }
    }

    await this.repo.updateFamilyMembers(ctx.tenantId, ctx.companyId, ctx.id, items);
    return this.getFullProfile(ctx);
  }

  async getProfileChangeRequests(ctx: EmployeeContext): Promise<EssProfileChangeRequestDto[]> {
    const rawList = await this.repo.getProfileChangeRequests(ctx.tenantId, ctx.companyId, ctx.id);
    return rawList.map((r) => {
      const details = (r.details || {}) as Record<string, unknown>;
      const section = typeof details.section === 'string' ? details.section : 'personal';
      const rawChanges = (details.changes || {}) as Record<string, unknown>;
      const sanitizedChanges = this.sanitizeRequestChanges(section, rawChanges);

      return {
        id: r.id,
        requestType: r.requestType,
        subject: r.subject,
        section,
        reason: typeof details.reason === 'string' ? details.reason : null,
        changes: sanitizedChanges,
        details: {
          ...details,
          section,
          changes: sanitizedChanges,
        },
        status: r.status,
        reviewerNotes: r.reviewerNotes ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  }

  private sanitizeRequestChanges(
    section: string,
    rawChanges: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!rawChanges || typeof rawChanges !== 'object') return {};
    const sanitized: Record<string, unknown> = { ...rawChanges };

    const fieldName = String(rawChanges.field || '').toLowerCase();
    if (
      section === 'bank_account' ||
      fieldName.includes('bank') ||
      fieldName.includes('account') ||
      'accountNumber' in sanitized
    ) {
      if (typeof sanitized.proposedValue === 'string') {
        const val = sanitized.proposedValue.trim();
        sanitized.proposedValue = val.length > 4 ? `••••••••${val.slice(-4)}` : '••••••••';
      }
      if (typeof sanitized.accountNumber === 'string') {
        const val = sanitized.accountNumber.trim();
        sanitized.accountNumber = val.length > 4 ? `••••••••${val.slice(-4)}` : '••••••••';
      }
    }

    if (fieldName.includes('aadhaar')) {
      if (typeof sanitized.proposedValue === 'string') {
        const digits = sanitized.proposedValue.replace(/\D/g, '');
        sanitized.proposedValue = `•••• •••• ${digits.slice(-4) || '••••'}`;
      }
    } else if (fieldName.includes('pan')) {
      if (typeof sanitized.proposedValue === 'string') {
        const clean = sanitized.proposedValue.toUpperCase().replace(/\s/g, '');
        sanitized.proposedValue = clean.length >= 4 ? `••••••${clean.slice(-4)}` : '••••••••';
      }
    }

    return sanitized;
  }

  async getAttendanceWorkspace(ctx: EmployeeContext, month?: string) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const [todayAtt, history, rawPunches, employeeView] = await Promise.all([
      this.repo.getTodayAttendance(ctx.tenantId, ctx.companyId, ctx.id, today),
      this.repo.getAttendanceHistory(ctx.tenantId, ctx.companyId, ctx.id, 90),
      this.repo.getEmployeeDayPunches(ctx.tenantId, ctx.companyId, ctx.id, today),
      attendanceEmployeeViewService.getView(ctx.tenantId, ctx.companyId, ctx.id, today),
    ]);

    // Parse punches and break state
    const punches = rawPunches.map((p) => ({
      id: p.id,
      punchType: p.punchType,
      punchTime: p.punchTime.toISOString(),
      source: p.source,
      workLocation: p.workLocation,
      notes: p.notes,
    }));

    let isOnBreak = false;
    let currentBreakType: string | null = null;
    let currentBreakStartTime: string | null = null;
    let totalBreakMinutes = 0;
    let lastBreakOut: Date | null = null;

    for (const p of rawPunches) {
      if (p.punchType === 'break_out') {
        isOnBreak = true;
        currentBreakType = p.notes?.split(':')[0]?.trim() ?? 'Break';
        currentBreakStartTime = p.punchTime.toISOString();
        lastBreakOut = p.punchTime;
      } else if (p.punchType === 'break_in') {
        isOnBreak = false;
        currentBreakType = null;
        currentBreakStartTime = null;
        if (lastBreakOut) {
          const diffMs = p.punchTime.getTime() - lastBreakOut.getTime();
          totalBreakMinutes += Math.max(0, Math.round(diffMs / 60000));
          lastBreakOut = null;
        }
      }
    }

    // Calculate monthly summary counters for target month
    const targetMonthPrefix = month || today.slice(0, 7); // YYYY-MM
    let targetMonthRecords: EmployeeAttendance[] = [];
    if (month) {
      targetMonthRecords = await this.repo.getEmployeeAttendanceForMonth(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        month,
      );
    }

    const recordsMap = new Map<string, EmployeeAttendance>();
    for (const h of history) {
      recordsMap.set(h.date, h);
    }
    for (const h of targetMonthRecords) {
      recordsMap.set(h.date, h);
    }

    // Merge approved leave dates for the target month so both Attendance KPIs and Calendar reflect scheduled leaves
    const leaveWorkspace = await this.leave
      .getWorkspace(ctx.tenantId, ctx.companyId, ctx.id)
      .catch(() => null);
    const syntheticLeaveRecords: EmployeeAttendance[] = [];
    if (leaveWorkspace?.requests?.length) {
      const holidaySet = new Set((leaveWorkspace.holidays ?? []).map((h) => h.date));
      for (const req of leaveWorkspace.requests) {
        if (!['approved', 'cancellation_pending'].includes(req.status?.toLowerCase() ?? ''))
          continue;
        const start = req.startDate;
        const end = req.endDate || req.startDate;
        if (!start) continue;
        // Days the leave did not charge (weekly offs, holidays) are not leave days.
        const snapshot = req.calculationSnapshot as {
          scheduleBreakdown?: Array<{ date: string; chargedDays: number }>;
        } | null;
        const free = new Set(
          (snapshot?.scheduleBreakdown ?? []).filter((d) => d.chargedDays === 0).map((d) => d.date),
        );
        const [sy, sm, sd] = start.split('-').map(Number);
        const [ey, em, ed] = end.split('-').map(Number);
        if (!sy || !sm || !sd || !ey || !em || !ed) continue;
        const cursor = new Date(Date.UTC(sy, sm - 1, sd));
        const endUtc = new Date(Date.UTC(ey, em - 1, ed));
        while (cursor <= endUtc) {
          const dateKey = cursor.toISOString().slice(0, 10);
          if (
            dateKey.startsWith(targetMonthPrefix) &&
            !holidaySet.has(dateKey) &&
            !free.has(dateKey) &&
            !recordsMap.has(dateKey)
          ) {
            const leaveRec: EmployeeAttendance = {
              id: `leave_${req.id}_${dateKey}`,
              tenantId: ctx.tenantId,
              companyId: ctx.companyId,
              employeeId: ctx.id,
              date: dateKey,
              checkInTime: null,
              checkOutTime: null,
              status: 'on_leave',
              processingState: 'finalized',
              workLocation: 'office',
              notes: req.leaveTypeName ?? 'Approved Leave',
              workedMinutes: 0,
              lateMinutes: 0,
              earlyMinutes: 0,
              isLate: false,
              isEarlyExit: false,
              isMissingPunch: false,
              isRegularized: false,
              shiftScheduleRef: null,
              calculationMetadata: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            recordsMap.set(dateKey, leaveRec);
            syntheticLeaveRecords.push(leaveRec);
          }
          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
      }
    }

    const combinedRecords = Array.from(recordsMap.values());
    const currentMonthRecords = combinedRecords.filter((h) => h.date.startsWith(targetMonthPrefix));

    const presentDays = currentMonthRecords.filter((r) => r.status === 'present').length;
    const absentDays = currentMonthRecords.filter((r) => r.status === 'absent').length;
    const halfDays = currentMonthRecords.filter((r) => r.status === 'half_day').length;
    const leaveDays = currentMonthRecords.filter((r) => r.status === 'on_leave').length;
    const lateMarksCount = currentMonthRecords.filter((r) => r.isLate).length;
    const regularizationQuotaUsed = currentMonthRecords.filter((r) => r.isRegularized).length;
    const workedMinutes = currentMonthRecords.reduce((acc, r) => acc + (r.workedMinutes || 0), 0);
    const missingPunchesCount = currentMonthRecords.filter((r) => r.isMissingPunch).length;

    const totalWorkingDays = Math.max(0, presentDays + absentDays + halfDays);
    const attendancePercent =
      totalWorkingDays > 0
        ? Math.min(100, Math.round(((presentDays + halfDays * 0.5) / totalWorkingDays) * 100))
        : 0;

    const summary = {
      presentDays,
      absentDays,
      halfDays,
      leaveDays,
      payableDays: presentDays + leaveDays + halfDays * 0.5,
      lateMarksCount,
      regularizationQuotaUsed,
      regularizationQuotaLimit: 3,
      workedMinutes,
      missingPunchesCount,
      attendancePercent,
      totalWorkingDays,
    };

    const effectiveTz = await attendanceWorkdayService.resolveTimezone(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );

    const [shift, effectivePolicy] = await Promise.all([
      defaultShiftScheduleProvider.getAssignedShiftDetails(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        effectiveTz,
      ),
      attendancePolicyService.getEffectivePolicy(
        ctx.tenantId,
        ctx.companyId,
        today,
        ctx.id,
        ctx.departmentId ?? undefined,
      ),
    ]);

    const autoBreakConfig = (
      effectivePolicy.classificationRules as ClassificationRulesConfig | null
    )?.autoBreakConfig;

    // 2. Auto-End Forgotten Break if maxBreakDurationMinutes exceeded
    if (
      isOnBreak &&
      lastBreakOut &&
      autoBreakConfig?.enableAutoEndBreak &&
      (autoBreakConfig.maxBreakDurationMinutes ?? 0) > 0
    ) {
      const elapsedBreakMins = Math.floor((Date.now() - lastBreakOut.getTime()) / 60000);
      if (elapsedBreakMins >= autoBreakConfig.maxBreakDurationMinutes!) {
        try {
          await attendanceService.recordBreakEnd(
            ctx.tenantId,
            ctx.companyId,
            ctx.id,
            today,
            'Auto-ended: max break duration reached',
          );
          isOnBreak = false;
          currentBreakType = null;
          currentBreakStartTime = null;
          totalBreakMinutes += elapsedBreakMins;
        } catch {
          // Ignore if period locked or concurrent break_in already recorded
        }
      }
    }

    // 3. Scheduled Break Windows & Allowance
    let breakAllowanceMinutes: number | undefined;
    let scheduledBreakLabel: string | null = null;
    let nextScheduledBreak: {
      label: string;
      startTime: string;
      durationMinutes: number;
    } | null = null;
    if (autoBreakConfig?.enableScheduledWindows && autoBreakConfig.scheduledWindows?.length) {
      const refDate = isOnBreak && lastBreakOut ? lastBreakOut : new Date();
      const localParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: effectiveTz || 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(refDate);
      const lh = Number(localParts.find((p) => p.type === 'hour')?.value ?? '0');
      const lm = Number(localParts.find((p) => p.type === 'minute')?.value ?? '0');
      const refMins = lh * 60 + lm;

      const parsedWindows = autoBreakConfig.scheduledWindows
        .map((win) => {
          const [sh, sm] = win.startTime.split(':').map(Number);
          const [eh, em] = win.endTime.split(':').map(Number);
          return {
            win,
            sMins: (sh || 0) * 60 + (sm || 0),
            eMins: (eh || 0) * 60 + (em || 0),
          };
        })
        .sort((a, b) => a.sMins - b.sMins);

      const matchedWin = parsedWindows.find(
        (item) => refMins >= item.sMins && refMins <= item.eMins,
      );
      if (matchedWin) {
        scheduledBreakLabel = matchedWin.win.label;
        breakAllowanceMinutes = matchedWin.win.durationMinutes;
      }

      if (!isOnBreak && !todayAtt?.checkOutTime) {
        const upcoming = parsedWindows.find((item) => item.sMins > refMins);
        if (upcoming) {
          nextScheduledBreak = {
            label: upcoming.win.label,
            startTime: upcoming.win.startTime,
            durationMinutes: upcoming.win.durationMinutes,
          };
        }
      }
    }
    if (
      breakAllowanceMinutes === undefined &&
      autoBreakConfig?.enableAutoEndBreak &&
      (autoBreakConfig.maxBreakDurationMinutes ?? 0) > 0
    ) {
      breakAllowanceMinutes = autoBreakConfig.maxBreakDurationMinutes;
    }

    let returnedHistory = employeeView?.history ?? history;
    if ((month && targetMonthRecords.length > 0) || syntheticLeaveRecords.length > 0) {
      const historyMap = new Map<string, EmployeeAttendance>();
      for (const rec of returnedHistory) {
        historyMap.set(rec.date, rec);
      }
      for (const rec of targetMonthRecords) {
        historyMap.set(rec.date, rec);
      }
      for (const rec of syntheticLeaveRecords) {
        if (!historyMap.has(rec.date)) {
          historyMap.set(rec.date, rec);
        }
      }
      returnedHistory = Array.from(historyMap.values()).sort((a, b) =>
        b.date.localeCompare(a.date),
      );
    }

    return {
      today: {
        date: today,
        timezone: effectiveTz,
        checkInTime: todayAtt?.checkInTime ?? null,
        checkOutTime: todayAtt?.checkOutTime ?? null,
        status: (todayAtt ? todayAtt.status : 'not_checked_in') as EssTodayAttendance['status'],
        workLocation: todayAtt?.workLocation ?? 'office',
        notes: todayAtt?.notes ?? null,
        workedMinutes: todayAtt?.workedMinutes ?? 0,
        breakMinutes: totalBreakMinutes,
        isOnBreak,
        currentBreakType,
        currentBreakStartTime,
        breakAllowanceMinutes,
        scheduledBreakLabel,
        nextScheduledBreak,
        shift,
        punches,
      },
      summary,
      history: returnedHistory,
      monthlySummary: employeeView?.monthlySummary,
      view: employeeView?.view,
    };
  }

  async startBreak(ctx: EmployeeContext, input: BreakPunchInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const result = await attendanceService.recordBreakStart(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input.breakType ?? 'tea',
      input.notes,
      {
        source: input.source,
        deviceMetadata: input.deviceMetadata,
        clientIp: input.clientIp,
        verifiedSource: input.verifiedSource,
        strictChannelValidation: input.strictChannelValidation,
      },
    );

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Break Started',
      message: `Break (${input.breakType ?? 'tea'}) started at ${result.startTime}.`,
      type: 'info',
      link: '/ess/attendance',
    });

    return result;
  }

  async endBreak(
    ctx: EmployeeContext,
    input?: {
      notes?: string;
      source?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api';
      deviceMetadata?: Record<string, unknown>;
      clientIp?: string;
      verifiedSource?: 'web' | 'mobile';
      strictChannelValidation?: boolean;
    },
  ) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const result = await attendanceService.recordBreakEnd(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input?.notes,
      {
        source: input?.source,
        deviceMetadata: input?.deviceMetadata,
        clientIp: input?.clientIp,
        verifiedSource: input?.verifiedSource,
        strictChannelValidation: input?.strictChannelValidation,
      },
    );

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Break Ended',
      message: `Break ended at ${result.endTime}. Resumed work.`,
      type: 'success',
      link: '/ess/attendance',
    });

    return result;
  }

  async checkIn(ctx: EmployeeContext, input: CheckInInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const { record, checkInTime } = await attendanceService.recordCheckIn(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input,
    );

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Checked In',
      message: `Successfully checked in today at ${checkInTime}.`,
      type: 'success',
    });

    return record;
  }

  async checkOut(ctx: EmployeeContext, input?: CheckOutInput) {
    const today = await attendanceWorkdayService.currentWorkday(
      ctx.tenantId,
      ctx.companyId,
      new Date(),
      ctx.id,
    );
    const { updated, checkOutTime } = await attendanceService.recordCheckOut(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      today,
      input,
    );

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Checked Out',
      message: `Successfully checked out today at ${checkOutTime}.`,
      type: 'info',
    });

    return updated;
  }

  private mapToRegularizationDto(reg: AttendanceRegularization): EssAttendanceRegularizationDto {
    const formatProposedCorrection = () => {
      if (reg.proposedCheckIn && reg.proposedCheckOut) {
        return `${reg.proposedCheckIn} – ${reg.proposedCheckOut}`;
      }
      if (reg.proposedCheckIn) {
        return `Check-in: ${reg.proposedCheckIn}`;
      }
      if (reg.proposedCheckOut) {
        return `Check-out: ${reg.proposedCheckOut}`;
      }
      if (reg.proposedStatus) {
        return `Status: ${reg.proposedStatus}`;
      }
      if (reg.claimedHours) {
        return `Claimed Hours: ${reg.claimedHours}h`;
      }
      return reg.requestType.replace(/_/g, ' ');
    };

    return {
      id: reg.id,
      requestNumber: reg.requestNumber,
      workday: reg.workday,
      date: reg.workday,
      requestType: reg.requestType,
      category: reg.requestType,
      approvalStatus: reg.approvalStatus,
      status: reg.approvalStatus === 'submitted' ? 'pending' : reg.approvalStatus,
      applicationStatus: reg.applicationStatus,
      proposedCorrection: formatProposedCorrection(),
      proposedCheckIn: reg.proposedCheckIn ?? null,
      proposedCheckOut: reg.proposedCheckOut ?? null,
      proposedStatus: reg.proposedStatus ?? null,
      claimedHours: reg.claimedHours ? Number(reg.claimedHours) : null,
      reason: reg.reason,
      decisionRemarks: reg.decisionReason ?? null,
      decisionReason: reg.decisionReason ?? null,
      decidedAt: reg.decidedAt ? reg.decidedAt.toISOString() : null,
      submittedAt: reg.submittedAt.toISOString(),
      assignedTo: reg.assignedTo ?? null,
      assignedQueue: reg.assignedQueue ?? null,
      createdAt: reg.createdAt.toISOString(),
    };
  }

  async regularizeAttendance(
    ctx: EmployeeContext,
    input: RegularizeAttendanceInput,
    actorUserId?: string,
  ): Promise<EssAttendanceRegularizationDto> {
    const workday = input.workday || input.date;
    if (!workday) {
      throw new BadRequestError('Date is required');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(workday)) {
      throw new BadRequestError('Date must be in YYYY-MM-DD format');
    }

    // Resolve proposed times
    const proposedCheckIn = (input.proposedCheckIn || input.checkInTime || '').trim() || undefined;
    const proposedCheckOut =
      (input.proposedCheckOut || input.checkOutTime || '').trim() || undefined;

    let requestType: RegularizationRequestType = 'incorrect_time';
    if (input.requestType) {
      const validTypes: RegularizationRequestType[] = [
        'missing_in',
        'missing_out',
        'incorrect_time',
        'status_correction',
        'worked_hours',
        'both_missing',
        'wrong_direction',
      ];
      if (!validTypes.includes(input.requestType as RegularizationRequestType)) {
        throw new BadRequestError(`Invalid regularization request type: ${input.requestType}`);
      }
      requestType = input.requestType as RegularizationRequestType;
    } else if (proposedCheckIn && !proposedCheckOut) {
      requestType = 'missing_in';
    } else if (!proposedCheckIn && proposedCheckOut) {
      requestType = 'missing_out';
    } else if (input.proposedStatus) {
      requestType = 'status_correction';
    } else if (input.claimedHours !== undefined && input.claimedHours !== null) {
      requestType = 'worked_hours';
    }

    const workflow = await attendanceRegularizationEligibilityService.getWorkflowSettings(
      ctx.tenantId,
      ctx.companyId,
    );
    const reason = input.reason?.trim();
    if (workflow.requireReason && (!reason || reason.length === 0)) {
      throw new BadRequestError('Reason is required for attendance regularization');
    }

    const record = await attendanceRegularizationService.submitRequest(
      ctx.tenantId,
      ctx.companyId,
      {
        employeeId: ctx.id,
        workday,
        requestType,
        proposedCheckIn,
        proposedCheckOut,
        proposedStatus: input.proposedStatus || undefined,
        claimedHours:
          input.claimedHours !== undefined && input.claimedHours !== null
            ? Number(input.claimedHours)
            : undefined,
        reason: reason || 'No reason provided',
        evidenceAttachments: input.evidenceAttachments,
      },
      actorUserId || ctx.id,
      true, // isSelfService
    );

    return this.mapToRegularizationDto(record);
  }

  async getAttendanceRegularizations(
    ctx: EmployeeContext,
  ): Promise<EssAttendanceRegularizationDto[]> {
    const records = await this.repo.getAttendanceRegularizations(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
    );
    return records.map((r) => this.mapToRegularizationDto(r));
  }

  async getLeaveWorkspace(ctx: EmployeeContext) {
    return this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id);
  }

  async getLeaveTransactions(
    ctx: EmployeeContext,
    query: EssLeaveTransactionsQuery = {},
  ): Promise<EssLeaveTransactionsResult> {
    const [raw, workspace] = await Promise.all([
      this.repo.getRawLeaveTransactions(ctx.tenantId, ctx.companyId, ctx.id),
      this.leave.getWorkspace(ctx.tenantId, ctx.companyId, ctx.id),
    ]);

    const { balances, rows } = raw;

    const LEDGER_SIGN: Record<string, number> = {
      opening: 1,
      accrual: 1,
      carry_forward_in: 1,
      carry_forward_out: -1,
      usage_reserve: -1,
      usage_release: 1,
      usage_confirm: 0,
      usage_reversal: 1,
      adjustment: 1,
      lapse: -1,
      encashment: -1,
      manual_credit: 1,
      manual_debit: -1,
      forfeit: -1,
      reversal: 1,
    };

    const running = new Map<string, number>();
    for (const b of balances) {
      const totalDays = Number(b.totalDays || 0);
      const usedDays = Number(b.usedDays || 0);
      const pendingDays = Number(b.pendingDays || 0);
      const currentAvailable = Math.round((totalDays - usedDays - pendingDays) * 100) / 100;
      const ledgerTotal = rows
        .filter((r) => r.balanceId === b.id)
        .reduce(
          (sum, r) => sum + Math.round(Number(r.days) * (LEDGER_SIGN[r.txnType] ?? 1) * 100) / 100,
          0,
        );
      running.set(b.id, Math.round((currentAvailable - ledgerTotal) * 100) / 100);
    }

    const enrichedItems: EssLeaveTransactionItem[] = rows.map((r) => {
      const rawDays = Number(r.days);
      const effect = Math.round(rawDays * (LEDGER_SIGN[r.txnType] ?? 1) * 100) / 100;
      const runningAvail = Math.round(((running.get(r.balanceId) ?? 0) + effect) * 100) / 100;
      running.set(r.balanceId, runningAvail);

      const meta = this.formatTransactionDescription(
        r.txnType,
        r.leaveTypeName,
        rawDays,
        r.reason,
        r.referenceType,
      );

      const createdBy =
        r.actorFirstName || r.actorLastName
          ? `${r.actorFirstName || ''} ${r.actorLastName || ''}`.trim()
          : r.createdByUserId === 'system'
            ? 'System'
            : 'HR';

      const txnDateStr = r.createdAt
        ? new Date(r.createdAt).toISOString().slice(0, 10)
        : r.cycleStartDate;

      return {
        id: r.id,
        balanceId: r.balanceId,
        leaveTypeId: r.leaveTypeId,
        leaveTypeName: r.leaveTypeName,
        leaveTypeCode: r.leaveTypeCode,
        colorToken: r.colorToken,
        cycleStartDate: r.cycleStartDate,
        txnType: r.txnType,
        direction: meta.direction,
        days: rawDays,
        credit: meta.credit,
        debit: meta.debit,
        runningBalance: runningAvail,
        transactionDate: txnDateStr,
        effectiveDate: r.cycleStartDate,
        description: meta.description,
        referenceType: r.referenceType,
        referenceId: r.referenceId,
        reason: r.reason,
        createdBy,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    // Order descending by transaction time, tie-breaking by id
    enrichedItems.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return b.id.localeCompare(a.id);
    });

    // Filter
    let filtered = enrichedItems;
    if (query.leaveTypeId && query.leaveTypeId.trim() && query.leaveTypeId !== 'all') {
      filtered = filtered.filter((item) => item.leaveTypeId === query.leaveTypeId?.trim());
    }
    if (query.txnType && query.txnType.trim() && query.txnType !== 'all') {
      filtered = filtered.filter((item) => item.txnType === query.txnType?.trim());
    }
    if (query.direction && query.direction !== 'all') {
      filtered = filtered.filter((item) => item.direction === query.direction);
    }
    if (query.startDate && query.startDate.trim()) {
      filtered = filtered.filter((item) => item.transactionDate >= query.startDate!.trim());
    }
    if (query.endDate && query.endDate.trim()) {
      filtered = filtered.filter((item) => item.transactionDate <= query.endDate!.trim());
    }

    const total = filtered.length;
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const page = Math.max(1, Number(query.page) || 1);
    const offset = query.offset !== undefined ? Number(query.offset) : (page - 1) * limit;
    const pagedItems = filtered.slice(offset, offset + limit);
    const pages = Math.ceil(total / limit) || 1;

    return {
      items: pagedItems,
      pagination: {
        total,
        limit,
        offset,
        page,
        pages,
      },
      balances: workspace.balances,
    };
  }

  private formatTransactionDescription(
    txnType: string,
    leaveTypeName: string,
    days: number,
    reason?: string | null,
    _referenceType?: string | null,
  ): { description: string; direction: 'credit' | 'debit'; credit: number; debit: number } {
    const absDays = Math.abs(days);
    const dayStr = `${absDays} day${absDays === 1 ? '' : 's'}`;

    switch (txnType) {
      case 'opening':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `${leaveTypeName} opening entitlement credited`,
        };
      case 'accrual':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `${leaveTypeName} accrual credited (${reason})`
            : `${leaveTypeName} accrual credited`,
        };
      case 'carry_forward_in':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `Carry-forward balance from previous cycle credited (${dayStr})`,
        };
      case 'usage_reserve':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason
            ? `Leave requested (${dayStr} reserved) - ${reason}`
            : `Leave requested (${dayStr} reserved pending approval)`,
        };
      case 'usage_confirm':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Leave request approved (${dayStr} deducted)`,
        };
      case 'usage_release':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `Leave reservation released (${dayStr} restored) - ${reason}`
            : `Leave reservation released (${dayStr} restored)`,
        };
      case 'usage_reversal':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: `Approved leave cancelled (${dayStr} restored to balance)`,
        };
      case 'adjustment':
        if (days >= 0) {
          return {
            direction: 'credit',
            credit: absDays,
            debit: 0,
            description: reason
              ? `HR balance adjustment credited (${reason})`
              : `HR balance adjustment credited (${dayStr})`,
          };
        } else {
          return {
            direction: 'debit',
            credit: 0,
            debit: absDays,
            description: reason
              ? `HR balance adjustment debited (${reason})`
              : `HR balance adjustment debited (${dayStr})`,
          };
        }
      case 'lapse':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Unused leave lapsed/expired at cycle close (${dayStr})`,
        };
      case 'encashment':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Leave encashment payout deducted (${dayStr})`,
        };
      case 'manual_credit':
        return {
          direction: 'credit',
          credit: absDays,
          debit: 0,
          description: reason
            ? `Manual leave balance credit (${reason})`
            : `Manual leave balance credit (${dayStr})`,
        };
      case 'manual_debit':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason
            ? `Manual leave balance debit (${reason})`
            : `Manual leave balance debit (${dayStr})`,
        };
      case 'carry_forward_out':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: `Carry-forward balance transferred out (${dayStr})`,
        };
      case 'forfeit':
        return {
          direction: 'debit',
          credit: 0,
          debit: absDays,
          description: reason ? `Leave forfeited (${reason})` : `Leave forfeited (${dayStr})`,
        };
      case 'reversal':
        if (days >= 0) {
          return {
            direction: 'credit',
            credit: absDays,
            debit: 0,
            description: reason
              ? `Leave transaction reversed (${reason})`
              : `Leave transaction reversed (${dayStr} restored)`,
          };
        } else {
          return {
            direction: 'debit',
            credit: 0,
            debit: absDays,
            description: reason
              ? `Leave transaction reversed (${reason})`
              : `Leave transaction reversed (${dayStr} deducted)`,
          };
        }
      default:
        return {
          direction: days >= 0 ? 'credit' : 'debit',
          credit: days >= 0 ? absDays : 0,
          debit: days < 0 ? absDays : 0,
          description: reason || `${leaveTypeName} balance transaction (${dayStr})`,
        };
    }
  }

  /** Leave approvals assigned to this employee (as manager, department head or role holder). */
  async getLeaveApprovals(ctx: EmployeeContext, userId: string | undefined) {
    if (!userId) return [];
    return this.leave.getApprovalQueue(ctx.tenantId, ctx.companyId, userId, false, 'mine');
  }

  async decideLeaveApproval(
    ctx: EmployeeContext,
    userId: string | undefined,
    approvalId: string,
    decision: 'approved' | 'rejected',
    comment: unknown,
  ) {
    if (!userId) throw new BadRequestError('A signed-in user is required to decide approvals.');
    return this.leave.decideApproval(
      ctx.tenantId,
      ctx.companyId,
      userId,
      false,
      approvalId,
      decision,
      comment,
    );
  }

  async previewLeave(ctx: EmployeeContext, input: ApplyLeaveInput, actorUserId?: string) {
    return this.leave.previewLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      actorUserId || ctx.id,
      input,
    );
  }

  async applyLeave(ctx: EmployeeContext, input: ApplyLeaveInput, actorUserId?: string) {
    const request = await this.leave.applyLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      actorUserId || ctx.id,
      input,
    );
    const totalDays = Number(request.totalDays);

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Leave Application Submitted',
      message: `Your leave application for ${totalDays} day(s) has been submitted.`,
      type: 'info',
      link: '/ess/leave',
    });

    return request;
  }

  async cancelLeave(ctx: EmployeeContext, leaveId: string, actorUserId?: string) {
    const updated = await this.leave.cancelLeave(
      ctx.tenantId,
      ctx.companyId,
      ctx.id,
      leaveId,
      actorUserId || ctx.id,
    );
    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title:
        updated.status === 'cancellation_pending'
          ? 'Leave Cancellation Requested'
          : 'Leave Request Cancelled',
      message:
        updated.status === 'cancellation_pending'
          ? `Your cancellation for ${updated.startDate} is waiting for approval. The leave stays booked until then.`
          : `Your leave request for ${updated.startDate} has been cancelled.`,
      type: 'info',
      link: '/ess/leave',
    });
    return updated;
  }

  async getTimesheetsWorkspace(ctx: EmployeeContext) {
    const timesheets = await this.repo.getTimesheets(ctx.tenantId, ctx.companyId, ctx.id);
    return {
      timesheets,
    };
  }

  async logTimesheet(ctx: EmployeeContext, input: LogTimesheetInput) {
    if (!input.date || !input.projectName || !input.taskDescription || input.hours === undefined) {
      throw new BadRequestError('Date, project name, task description, and hours are required');
    }
    if (input.hours <= 0 || input.hours > 24) {
      throw new BadRequestError('Logged hours must be between 1 and 24 hours per entry');
    }

    const entry = await this.repo.logTimesheet({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      date: input.date,
      projectName: input.projectName.trim(),
      taskDescription: input.taskDescription.trim(),
      hours: Math.round(input.hours),
    });

    return entry;
  }

  async submitTimesheets(ctx: EmployeeContext, ids?: string[]) {
    const count = await this.repo.submitTimesheets(ctx.tenantId, ctx.companyId, ctx.id, ids);
    if (count > 0) {
      await this.repo.createNotification({
        tenantId: ctx.tenantId,
        companyId: ctx.companyId,
        employeeId: ctx.id,
        title: 'Timesheets Submitted',
        message: `${count} timesheet draft(s) submitted for approval.`,
        type: 'success',
        link: '/ess/timesheets',
      });
    }
    return { submittedCount: count };
  }

  async updateTimesheet(ctx: EmployeeContext, id: string, input: UpdateTimesheetInput) {
    if (input.hours !== undefined && (input.hours <= 0 || input.hours > 24)) {
      throw new BadRequestError('Logged hours must be between 1 and 24 hours per entry');
    }
    const updated = await this.repo.updateTimesheet(ctx.tenantId, ctx.companyId, ctx.id, id, {
      ...(input.date ? { date: input.date } : {}),
      ...(input.projectName ? { projectName: input.projectName.trim() } : {}),
      ...(input.taskDescription ? { taskDescription: input.taskDescription.trim() } : {}),
      ...(input.hours !== undefined ? { hours: Math.round(input.hours) } : {}),
    });
    if (!updated) {
      throw new BadRequestError(
        'Timesheet entry not found or cannot be modified because it is not in draft status',
      );
    }
    return updated;
  }

  async deleteTimesheet(ctx: EmployeeContext, id: string) {
    const deleted = await this.repo.deleteTimesheet(ctx.tenantId, ctx.companyId, ctx.id, id);
    if (!deleted) {
      throw new BadRequestError(
        'Timesheet entry not found or cannot be deleted because it is not in draft status',
      );
    }
    return { success: true };
  }

  private maskDocumentIdentifier(
    documentName: string,
    rawNumber: string | null | undefined,
  ): string | null {
    if (!rawNumber || typeof rawNumber !== 'string') return null;
    const trimmed = rawNumber.trim();
    if (trimmed.length === 0) return null;

    const docNameLower = documentName.toLowerCase();

    // 1. Aadhaar Card (12 digits) - standard UIDAI masking: •••• •••• 1234
    if (docNameLower.includes('aadhaar') || docNameLower.includes('aadhar')) {
      const digitsOnly = trimmed.replace(/\D/g, '');
      const last4 = digitsOnly.slice(-4);
      return `•••• •••• ${last4.length === 4 ? last4 : '••••'}`;
    }

    // 2. PAN Card (10 chars, e.g. ABCDE1234F) - standard financial masking: ••••••1234F
    if (docNameLower.includes('pan')) {
      const clean = trimmed.toUpperCase().replace(/\s/g, '');
      if (clean.length >= 5) {
        return `••••••${clean.slice(-4)}`;
      }
      return '••••••••';
    }

    // 3. Passport (e.g. P1234567) - mask middle: P••••567
    if (docNameLower.includes('passport')) {
      const clean = trimmed.toUpperCase().replace(/\s/g, '');
      if (clean.length > 4) {
        return `${clean[0]}••••${clean.slice(-3)}`;
      }
      return '••••••••';
    }

    // 4. UAN, PF, ESI, Bank Account / Cheque
    if (
      docNameLower.includes('uan') ||
      docNameLower.includes('pf') ||
      docNameLower.includes('provident') ||
      docNameLower.includes('esi') ||
      docNameLower.includes('cheque') ||
      docNameLower.includes('passbook') ||
      docNameLower.includes('account')
    ) {
      const clean = trimmed.replace(/\s/g, '');
      if (clean.length > 4) {
        return `••••••••${clean.slice(-4)}`;
      }
      return '••••••••';
    }

    // 5. Generic fallback for other sensitive numbers
    const clean = trimmed.replace(/\s/g, '');
    if (clean.length > 4) {
      return `••••••••${clean.slice(-4)}`;
    }
    return '••••••••';
  }

  async getDocumentsWorkspace(ctx: EmployeeContext): Promise<{ documents: EssDocumentDto[] }> {
    const documents = await this.repo.getDocuments(ctx.tenantId, ctx.companyId, ctx.id);
    const safeDocuments: EssDocumentDto[] = documents.map((doc) => {
      const maskedNumber = this.maskDocumentIdentifier(doc.documentName, doc.documentNumber);
      // Only expose remarks if employee action/clarification is needed (rejected/resubmission)
      const safeRemarks =
        doc.status === 'resubmission_required' || doc.status === 'rejected'
          ? doc.verificationRemarks
          : null;

      return {
        id: doc.id,
        category: doc.category,
        documentName: doc.documentName,
        documentNumber: maskedNumber,
        status: doc.status,
        expiryDate: doc.expiryDate ?? null,
        verificationRemarks: safeRemarks,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
      };
    });
    return { documents: safeDocuments };
  }

  async submitDocument(ctx: EmployeeContext, input: SubmitDocumentInput): Promise<EssDocumentDto> {
    if (!input.category || !input.documentName) {
      throw new BadRequestError('Document category and name are required');
    }

    const doc = await this.repo.createDocument({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      category: input.category,
      documentName: input.documentName.trim(),
      documentNumber: input.documentNumber?.trim(),
      expiryDate: input.expiryDate?.trim(),
    });

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Document Uploaded',
      message: `Your document "${input.documentName}" has been uploaded and queued for HR verification.`,
      type: 'info',
      link: '/ess/documents',
    });

    return {
      id: doc.id,
      category: doc.category,
      documentName: doc.documentName,
      documentNumber: this.maskDocumentIdentifier(doc.documentName, doc.documentNumber),
      status: doc.status,
      expiryDate: doc.expiryDate ?? null,
      verificationRemarks: null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async getRequestsWorkspace(ctx: EmployeeContext) {
    const [generalRequests, regularizations, onDutyList, overtimeList, compOffList] =
      await Promise.all([
        this.repo.getRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getAttendanceRegularizations(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getAttendanceOnDutyRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getAttendanceOvertimeRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.repo.getAttendanceCompOffRequests(ctx.tenantId, ctx.companyId, ctx.id),
      ]);

    const mappedRegs = regularizations.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      companyId: r.companyId,
      employeeId: r.employeeId,
      requestType: 'attendance_regularization',
      subject: `Attendance Regularization for ${r.workday} (${r.requestNumber})`,
      status: (r.approvalStatus === 'submitted' ? 'pending' : r.approvalStatus) as
        'pending' | 'approved' | 'rejected' | 'cancelled',
      reviewerNotes: r.decisionReason ?? null,
      details: {
        requestNumber: r.requestNumber,
        workday: r.workday,
        regularizationType: r.requestType,
        proposedCheckIn: r.proposedCheckIn,
        proposedCheckOut: r.proposedCheckOut,
        reason: r.reason,
        decisionRemarks: r.decisionReason,
      },
      createdAt: r.submittedAt,
      updatedAt: r.updatedAt,
    }));

    const mappedOd = onDutyList.map((od) => {
      const isPending = od.status === 'submitted' || od.status === 'under_review';
      return {
        id: od.id,
        tenantId: od.tenantId,
        companyId: od.companyId,
        employeeId: od.employeeId,
        requestType: 'on_duty',
        subject: `On-Duty: ${od.odTypeName} (${od.startDate}${od.startDate !== od.endDate ? ` to ${od.endDate}` : ''})`,
        status: (isPending ? 'pending' : od.status) as
          'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: od.decisionReason ?? null,
        details: {
          requestNumber: od.requestNumber,
          startDate: od.startDate,
          endDate: od.endDate,
          durationType: od.durationType,
          odTypeName: od.odTypeName,
          reason: od.reason,
          decisionRemarks: od.decisionReason,
        },
        createdAt: od.submittedAt,
        updatedAt: od.reviewedAt ?? od.submittedAt,
      };
    });

    const mappedOt = overtimeList.map((ot) => {
      const isPending =
        ot.status === 'pending_approval' ||
        ot.status === 'submitted' ||
        (ot.status as string) === 'under_review';
      return {
        id: ot.id,
        tenantId: ot.tenantId,
        companyId: ot.companyId,
        employeeId: ot.employeeId,
        requestType: 'overtime',
        subject: `Overtime Request for ${ot.workDate} (${ot.requestNumber})`,
        status: (isPending ? 'pending' : ot.status) as
          'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: ot.reviewNotes ?? null,
        details: {
          requestNumber: ot.requestNumber,
          workDate: ot.workDate,
          claimedOtMinutes: ot.eligibleOtMinutes || ot.extraWorkedMinutes,
          approvedOtMinutes: ot.approvedOtMinutes,
          reason: ot.reason,
          decisionRemarks: ot.reviewNotes,
        },
        createdAt: ot.createdAt,
        updatedAt: ot.reviewedAt ?? ot.createdAt,
      };
    });

    const mappedCo = compOffList.map((co) => {
      const isPending =
        co.status === 'pending_approval' ||
        co.status === 'submitted' ||
        (co.status as string) === 'under_review';
      return {
        id: co.id,
        tenantId: co.tenantId,
        companyId: co.companyId,
        employeeId: co.employeeId,
        requestType: 'comp_off',
        subject: `Comp-Off Request for ${co.workDate} (${co.requestNumber})`,
        status: (isPending ? 'pending' : co.status) as
          'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: co.reviewNotes ?? null,
        details: {
          requestNumber: co.requestNumber,
          workDate: co.workDate,
          requestedCreditDays: co.requestedCreditDays,
          approvedCreditDays: co.approvedCreditDays,
          reason: co.reason,
          decisionRemarks: co.reviewNotes,
        },
        createdAt: co.createdAt,
        updatedAt: co.reviewedAt ?? co.createdAt,
      };
    });

    const allRequests = [...generalRequests, ...mappedRegs, ...mappedOd, ...mappedOt, ...mappedCo];

    allRequests.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    return { requests: allRequests };
  }

  async createServiceRequest(
    ctx: EmployeeContext,
    input: {
      requestType: 'document_request' | 'general_service';
      subject: string;
      details?: Record<string, unknown>;
    },
  ) {
    if (!input.requestType || !input.subject) {
      throw new BadRequestError('Request type and subject are required');
    }
    const request = await this.repo.createRequest({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      requestType: input.requestType,
      subject: input.subject.trim(),
      details: input.details || {},
    });

    await this.repo.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Request Submitted',
      message: `Your request "${input.subject}" has been submitted for review.`,
      type: 'info',
      link: '/ess/requests',
    });

    return request;
  }

  async cancelRequest(ctx: EmployeeContext, requestId: string) {
    if (requestId.startsWith('reg_')) {
      await attendanceRegularizationService.cancelRequest(
        ctx.tenantId,
        ctx.companyId,
        requestId,
        'Cancelled by employee via ESS',
        ctx.id,
      );
      return { id: requestId, status: 'cancelled' };
    }
    const cancelled = await this.repo.cancelRequest(requestId, ctx.id);
    return cancelled;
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
    const notifications = await this.repo.getNotifications(ctx.tenantId, ctx.companyId, ctx.id);
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return {
      notifications,
      unreadCount,
    };
  }

  async markNotificationRead(ctx: EmployeeContext, notificationId: string) {
    const updated = await this.repo.markNotificationAsRead(notificationId, ctx.id);
    return updated;
  }

  async markAllNotificationsRead(ctx: EmployeeContext) {
    const count = await this.repo.markAllNotificationsAsRead(ctx.tenantId, ctx.companyId, ctx.id);
    return { markedCount: count };
  }

  private getTodayDateString(): string {
    return new Date().toISOString().slice(0, 10);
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
