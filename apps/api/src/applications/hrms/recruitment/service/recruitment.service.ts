import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  RecruitmentRepository,
  recruitmentRepository,
} from '../repository/recruitment.repository.js';
import { AuditService, auditService } from '../../../../platform/audit/service/audit.service.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { getMalwareScanner } from '../../../../platform/data/files/malwareScanner.js';
import { isDuplicateKeyError, normalizeEmail, normalizePhone } from './candidateNormalization.js';
import { resumeStorageService } from './resumeStorage.service.js';
import { resumeParseWorkerService } from './resumeParseWorker.service.js';
import { candidateRetentionService } from './candidateRetention.service.js';
import { recruitmentExtendedService } from './recruitmentExtended.service.js';
import {
  HiringNotificationService,
  hiringNotificationService,
} from './hiringNotifications.service.js';
import {
  NotFoundError,
  ValidationError,
  ConflictError,
  BadRequestError,
} from '../../../../app/errors/AppError.js';
import type {
  CreateJobRequisitionDto,
  UpdateJobRequisitionDto,
  RequisitionFilterQuery,
  CreateJobPostingDto,
  UpdateJobPostingDto,
  CreateCandidateDto,
  UpdateCandidateDto,
  CandidateFilterQuery,
  CreateApplicationDto,
  RejectApplicationDto,
  WithdrawApplicationDto,
  AssignRecruiterDto,
  ApplicationFilterQuery,
  ScheduleInterviewDto,
  RescheduleInterviewDto,
  CancelInterviewDto,
  RecordInterviewFeedbackDto,
  InterviewFilterQuery,
  RecruitmentActorContext,
  PaginatedResult,
  CandidateApplicationDetail,
  RecruitmentInterviewWithPanel,
  AddActivityNoteDto,
  ApplicationStatus,
  EnrichedJobRequisition,
} from '../types/recruitment.types.js';
import {
  candidates as candTable,
  companyAiSettings,
  type JobRequisition,
  type JobPosting,
  type Candidate,
  type CandidateApplication,
  type RecruitmentStage,
  type RecruitmentActivity,
  type RecruitmentInterview,
  type RecruitmentSettingsRow,
} from '../../../../db/schema.js';
import {
  validateCreateJobRequisition,
  validateUpdateJobRequisition,
  validateCreateJobPosting,
  validateCreateCandidate,
  validateUpdateCandidate,
  validateCreateApplication,
  validateChangeApplicationStage,
  validateScheduleInterview,
  validateRescheduleInterview,
  validateCancelInterview,
  validateRecordInterviewFeedback,
  validateRequisitionDecision,
} from '../validation/recruitment.schema.js';

/** Reads a company's hiring settings (the defaults row is created on first use). */
export interface HiringSettingsReader {
  get(tenantId: string, companyId: string): Promise<RecruitmentSettingsRow>;
}

const defaultHiringSettingsReader: HiringSettingsReader = {
  get: (tenantId, companyId) => recruitmentExtendedService.getSettings(tenantId, companyId),
};

/** Statuses in which a requisition is in front of approvers or live. */
const REQUISITION_LIVE_STATUSES = new Set(['pending_approval', 'open', 'on_hold']);
/** A requisition reopening from these was approved before. */
const REQUISITION_APPROVED_BEFORE = new Set(['open', 'on_hold', 'filled']);

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addMinutesToTime(hhmm: string, minutes: number): string | null {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const total = h * 60 + m + minutes;
  if (total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export class RecruitmentService {
  constructor(
    private readonly repo: RecruitmentRepository = recruitmentRepository,
    private readonly audit: AuditService = auditService,
    private readonly settings: HiringSettingsReader = defaultHiringSettingsReader,
    private readonly notifier: HiringNotificationService = hiringNotificationService,
  ) {}

  /**
   * Hiring-settings rules for a requisition entering a status: opening needs approval
   * when the company requires it (unless it was approved before), and a salary band
   * is required before approval or opening when the company requires one.
   */
  private assertRequisitionPolicy(
    settings: RecruitmentSettingsRow,
    next: { status: string; salaryMin: unknown; salaryMax: unknown },
    previousStatus: string | null,
    approving = false,
  ): void {
    if (
      !approving &&
      settings.requisitionApprovalRequired &&
      next.status === 'open' &&
      !(previousStatus && REQUISITION_APPROVED_BEFORE.has(previousStatus))
    ) {
      throw new BadRequestError(
        'Requisitions need approval before they open: submit it for approval and have an approver approve it.',
        'REQUISITION_APPROVAL_REQUIRED',
      );
    }
    const missing = (v: unknown) => v === null || v === undefined || v === '';
    if (
      settings.requireSalaryBandOnRequisition &&
      REQUISITION_LIVE_STATUSES.has(next.status) &&
      (missing(next.salaryMin) || missing(next.salaryMax))
    ) {
      throw new ValidationError(
        'A salary band (minimum and maximum) is required before a requisition goes for approval or opens',
        {
          salaryMin: 'A salary band is required',
          salaryMax: 'A salary band is required',
        },
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Job Requisitions
  // ---------------------------------------------------------------------------

  async createRequisition(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<JobRequisition> {
    const validated = validateCreateJobRequisition(input);

    // Validate foreign references if provided
    if (validated.departmentId) {
      const dept = await this.repo.getDepartment(tenantId, companyId, validated.departmentId);
      if (!dept) {
        throw new NotFoundError(
          `Department with ID '${validated.departmentId}' not found in this company`,
        );
      }
    }
    if (validated.designationId) {
      const desig = await this.repo.getDesignation(tenantId, companyId, validated.designationId);
      if (!desig) {
        throw new NotFoundError(
          `Designation with ID '${validated.designationId}' not found in this company`,
        );
      }
    }
    if (validated.hiringManagerId) {
      const hm = await this.repo.getEmployee(tenantId, companyId, validated.hiringManagerId);
      if (!hm) {
        throw new NotFoundError(
          `Hiring manager with ID '${validated.hiringManagerId}' not found in this company`,
        );
      }
    }
    if (validated.recruiterId) {
      const rec = await this.repo.getEmployee(tenantId, companyId, validated.recruiterId);
      if (!rec) {
        throw new NotFoundError(
          `Recruiter with ID '${validated.recruiterId}' not found in this company`,
        );
      }
    }

    const settings = await this.settings.get(tenantId, companyId);
    this.assertRequisitionPolicy(
      settings,
      {
        status: validated.status ?? 'draft',
        salaryMin: validated.salaryMin,
        salaryMax: validated.salaryMax,
      },
      null,
    );
    const currency = validated.currency ?? settings.defaultCurrency;

    for (let attempt = 0; attempt < 4; attempt++) {
      const id = generateSurrogateId('req');
      const baseNumber = await this.repo.getNextRequisitionNumber(
        tenantId,
        companyId,
        settings.requisitionCodePrefix,
      );
      const requisitionNumber =
        attempt === 0
          ? baseNumber
          : baseNumber.replace(/(\d+)$/, (digits) =>
              String(Number(digits) + attempt).padStart(digits.length, '0'),
            );

      try {
        return await this.repo.transaction(async (tx) => {
          const created = await this.repo.createRequisition(
            {
              id,
              tenantId,
              companyId,
              requisitionNumber,
              jobTitle: validated.jobTitle,
              departmentId: validated.departmentId,
              designationId: validated.designationId,
              locationId: validated.locationId,
              locationName: validated.locationName,
              workplaceType: validated.workplaceType,
              employmentType: validated.employmentType,
              experienceLevel: validated.experienceLevel,
              openings: validated.openings,
              description: validated.description,
              requirements: validated.requirements,
              responsibilities: validated.responsibilities,
              skills: validated.skills,
              experienceMin: validated.experienceMin,
              experienceMax: validated.experienceMax,
              salaryMin: validated.salaryMin !== null ? String(validated.salaryMin) : null,
              salaryMax: validated.salaryMax !== null ? String(validated.salaryMax) : null,
              currency,
              hiringManagerId: validated.hiringManagerId,
              recruiterId: validated.recruiterId,
              priority: validated.priority,
              status: validated.status,
              targetCloseDate: validated.targetCloseDate,
            },
            tx,
          );

          await this.audit.logEvent(
            {
              actorUserId: actor?.userId ?? null,
              actorEmail: actor?.email ?? null,
              action: 'requisition_created',
              targetType: 'job_requisition',
              targetId: id,
              tenantId,
              companyId,
              metadata: {
                requisitionNumber,
                jobTitle: validated.jobTitle,
                status: validated.status,
              },
            },
            tx,
          );

          return created;
        });
      } catch (err) {
        if (isDuplicateKeyError(err) && attempt < 3) continue;
        throw err;
      }
    }

    throw new ConflictError('Failed to allocate unique job requisition number');
  }

  async getRequisitionById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<EnrichedJobRequisition> {
    const req = await this.repo.getRequisitionById(tenantId, companyId, id);
    if (!req) {
      throw new NotFoundError(`Job requisition with ID '${id}' not found`);
    }
    const deptIds = req.departmentId ? [req.departmentId] : [];
    const empIds = [req.hiringManagerId, req.recruiterId].filter((v): v is string => Boolean(v));
    const [deptMap, empMap] = await Promise.all([
      this.repo.getDepartmentNameMap(tenantId, companyId, deptIds),
      this.repo.getEmployeeNameMap(tenantId, companyId, empIds),
    ]);
    return this.enrichRequisition(req, deptMap, empMap);
  }

  async listRequisitions(
    tenantId: string,
    companyId: string,
    query: RequisitionFilterQuery,
  ): Promise<PaginatedResult<EnrichedJobRequisition>> {
    const result = await this.repo.listRequisitions(tenantId, companyId, query);
    if (result.items.length === 0) {
      return { ...result, items: [] };
    }
    const deptIds = [
      ...new Set(result.items.map((r) => r.departmentId).filter((v): v is string => Boolean(v))),
    ];
    const empIds = [
      ...new Set(
        result.items
          .flatMap((r) => [r.hiringManagerId, r.recruiterId])
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const [deptMap, empMap] = await Promise.all([
      this.repo.getDepartmentNameMap(tenantId, companyId, deptIds),
      this.repo.getEmployeeNameMap(tenantId, companyId, empIds),
    ]);
    return {
      ...result,
      items: result.items.map((r) => this.enrichRequisition(r, deptMap, empMap)),
    };
  }

  private enrichRequisition(
    req: JobRequisition,
    deptMap: Map<string, string>,
    empMap: Map<string, string>,
  ): EnrichedJobRequisition {
    return {
      ...req,
      departmentName: req.departmentId ? (deptMap.get(req.departmentId) ?? null) : null,
      hiringManagerName: req.hiringManagerId ? (empMap.get(req.hiringManagerId) ?? null) : null,
      recruiterName: req.recruiterId ? (empMap.get(req.recruiterId) ?? null) : null,
    };
  }

  async updateRequisition(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<JobRequisition> {
    const existing = await this.getRequisitionById(tenantId, companyId, id);
    const validated = validateUpdateJobRequisition(input);

    const updatePayload: Partial<JobRequisition> = {};
    if (validated.jobTitle !== undefined) updatePayload.jobTitle = validated.jobTitle;
    if (validated.departmentId !== undefined) updatePayload.departmentId = validated.departmentId;
    if (validated.designationId !== undefined)
      updatePayload.designationId = validated.designationId;
    if (validated.locationId !== undefined) updatePayload.locationId = validated.locationId;
    if (validated.locationName !== undefined) updatePayload.locationName = validated.locationName;
    if (validated.workplaceType !== undefined)
      updatePayload.workplaceType = validated.workplaceType;
    if (validated.employmentType !== undefined)
      updatePayload.employmentType = validated.employmentType;
    if (validated.experienceLevel !== undefined)
      updatePayload.experienceLevel = validated.experienceLevel;
    if (validated.openings !== undefined) updatePayload.openings = validated.openings;
    if (validated.filledCount !== undefined) updatePayload.filledCount = validated.filledCount;
    if (validated.description !== undefined) updatePayload.description = validated.description;
    if (validated.requirements !== undefined) updatePayload.requirements = validated.requirements;
    if (validated.responsibilities !== undefined)
      updatePayload.responsibilities = validated.responsibilities;
    if (validated.skills !== undefined) updatePayload.skills = validated.skills;
    if (validated.experienceMin !== undefined)
      updatePayload.experienceMin = validated.experienceMin;
    if (validated.experienceMax !== undefined)
      updatePayload.experienceMax = validated.experienceMax;
    if (validated.salaryMin !== undefined)
      updatePayload.salaryMin = validated.salaryMin !== null ? String(validated.salaryMin) : null;
    if (validated.salaryMax !== undefined)
      updatePayload.salaryMax = validated.salaryMax !== null ? String(validated.salaryMax) : null;
    if (validated.currency !== undefined) updatePayload.currency = validated.currency;
    if (validated.hiringManagerId !== undefined)
      updatePayload.hiringManagerId = validated.hiringManagerId;
    if (validated.recruiterId !== undefined) updatePayload.recruiterId = validated.recruiterId;
    if (validated.priority !== undefined) updatePayload.priority = validated.priority;
    if (validated.status !== undefined) {
      updatePayload.status = validated.status;
      if (validated.status === 'closed' || validated.status === 'cancelled') {
        updatePayload.closedAt = new Date();
        updatePayload.closedReason = validated.closedReason || 'Closed by user';
      }
    }
    if (validated.targetCloseDate !== undefined)
      updatePayload.targetCloseDate = validated.targetCloseDate;

    const statusChanged =
      updatePayload.status !== undefined && updatePayload.status !== existing.status;
    const salaryChanged = validated.salaryMin !== undefined || validated.salaryMax !== undefined;
    if (statusChanged || salaryChanged) {
      const settings = await this.settings.get(tenantId, companyId);
      this.assertRequisitionPolicy(
        settings,
        {
          status: updatePayload.status ?? existing.status,
          salaryMin: 'salaryMin' in updatePayload ? updatePayload.salaryMin : existing.salaryMin,
          salaryMax: 'salaryMax' in updatePayload ? updatePayload.salaryMax : existing.salaryMax,
        },
        statusChanged ? existing.status : 'open',
      );
    }

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateRequisition(tenantId, companyId, id, updatePayload, tx);
      if (!updated) {
        throw new NotFoundError(`Job requisition with ID '${id}' not found`);
      }

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'requisition_updated',
          targetType: 'job_requisition',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            requisitionNumber: existing.requisitionNumber,
            previousStatus: existing.status,
            newStatus: updatePayload.status ?? existing.status,
          },
        },
        tx,
      );

      return updated;
    });
  }

  /** An approver's decision on a requisition pending approval: approved opens it, rejected returns it to draft. */
  async decideRequisitionApproval(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<JobRequisition> {
    const { decision, comments } = validateRequisitionDecision(body);
    const existing = await this.getRequisitionById(tenantId, companyId, id);
    if (existing.status !== 'pending_approval') {
      throw new BadRequestError(
        'Only a requisition pending approval can be approved or rejected',
        'REQUISITION_NOT_PENDING_APPROVAL',
      );
    }
    const nextStatus = decision === 'approved' ? 'open' : 'draft';
    if (nextStatus === 'open') {
      const settings = await this.settings.get(tenantId, companyId);
      this.assertRequisitionPolicy(
        settings,
        { status: 'open', salaryMin: existing.salaryMin, salaryMax: existing.salaryMax },
        existing.status,
        true,
      );
    }

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateRequisition(
        tenantId,
        companyId,
        id,
        { status: nextStatus },
        tx,
      );
      if (!updated) {
        throw new NotFoundError(`Job requisition with ID '${id}' not found`);
      }
      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action:
            decision === 'approved' ? 'requisition_approved' : 'requisition_approval_rejected',
          targetType: 'job_requisition',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            requisitionNumber: existing.requisitionNumber,
            decision,
            comments: comments ?? null,
          },
        },
        tx,
      );
      return updated;
    });
  }

  async closeRequisition(
    tenantId: string,
    companyId: string,
    id: string,
    reason?: string,
    actor?: RecruitmentActorContext,
  ): Promise<JobRequisition> {
    return this.updateRequisition(
      tenantId,
      companyId,
      id,
      {
        status: 'closed',
        closedReason: reason || 'Requisition closed',
      },
      actor,
    );
  }

  // ---------------------------------------------------------------------------
  // Job Postings
  // ---------------------------------------------------------------------------

  async createJobPosting(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<JobPosting> {
    const validated = validateCreateJobPosting(input);

    const req = await this.getRequisitionById(tenantId, companyId, validated.requisitionId);
    if (req.status === 'closed' || req.status === 'cancelled') {
      throw new BadRequestError(
        'Cannot create a job posting for a closed or cancelled requisition',
      );
    }

    const id = generateSurrogateId('pst');
    const postingCode =
      validated.postingCode || (await this.repo.getNextPostingCode(tenantId, companyId));

    return this.repo.transaction(async (tx) => {
      const created = await this.repo.createJobPosting(
        {
          id,
          tenantId,
          companyId,
          requisitionId: validated.requisitionId,
          postingCode,
          title: validated.title,
          description: validated.description,
          location: validated.location,
          workplaceType: validated.workplaceType,
          employmentType: validated.employmentType,
          publishedAt: validated.publishedAt ? new Date(validated.publishedAt) : null,
          expiresAt: validated.expiresAt ? new Date(validated.expiresAt) : null,
          status: validated.status,
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'job_posting_created',
          targetType: 'job_posting',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            postingCode,
            title: validated.title,
            requisitionId: validated.requisitionId,
          },
        },
        tx,
      );

      return created;
    });
  }

  async publishJobPosting(
    tenantId: string,
    companyId: string,
    id: string,
    actor?: RecruitmentActorContext,
  ): Promise<JobPosting> {
    const posting = await this.getJobPostingById(tenantId, companyId, id);
    const req = await this.getRequisitionById(tenantId, companyId, posting.requisitionId);

    // Rule 9: "A job posting cannot be published without a valid requisition."
    // Only an open (approved, not yet filled) requisition takes applications.
    if (req.status !== 'open') {
      throw new BadRequestError(
        `Cannot publish a job posting while its requisition is '${req.status}'; the requisition must be open.`,
        'REQUISITION_NOT_OPEN',
      );
    }

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateJobPosting(
        tenantId,
        companyId,
        id,
        {
          status: 'published',
          publishedAt: new Date(),
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'job_posting_published',
          targetType: 'job_posting',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            postingCode: posting.postingCode,
            requisitionId: posting.requisitionId,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async closeJobPosting(
    tenantId: string,
    companyId: string,
    id: string,
    actor?: RecruitmentActorContext,
  ): Promise<JobPosting> {
    const posting = await this.getJobPostingById(tenantId, companyId, id);

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateJobPosting(
        tenantId,
        companyId,
        id,
        {
          status: 'closed',
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'job_posting_closed',
          targetType: 'job_posting',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            postingCode: posting.postingCode,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async getJobPostingById(tenantId: string, companyId: string, id: string): Promise<JobPosting> {
    const posting = await this.repo.getJobPostingById(tenantId, companyId, id);
    if (!posting) {
      throw new NotFoundError(`Job posting with ID '${id}' not found`);
    }
    return posting;
  }

  async listJobPostings(
    tenantId: string,
    companyId: string,
    query: { page?: number; limit?: number; status?: string; requisitionId?: string },
  ): Promise<PaginatedResult<JobPosting>> {
    return this.repo.listJobPostings(tenantId, companyId, query);
  }

  // ---------------------------------------------------------------------------
  // Candidates
  // ---------------------------------------------------------------------------

  async createCandidate(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<Candidate> {
    const validated = validateCreateCandidate(input);

    // Company-scoped duplicate check by email
    const existing =
      (await this.repo.getCandidateByEmail(tenantId, companyId, validated.email)) ??
      (await this.repo.getCandidateByCompanyNormalizedEmail(
        companyId,
        normalizeEmail(validated.email),
      ));
    if (existing) {
      throw new ConflictError(
        `Candidate with email '${validated.email}' already exists in this tenant (Candidate Number: ${existing.candidateNumber})`,
        'DUPLICATE_CANDIDATE',
      );
    }

    const id = generateSurrogateId('cnd');
    const candidateNumber = await this.repo.getNextCandidateNumber(tenantId);

    return this.repo.transaction(async (tx) => {
      const created = await this.repo.createCandidate(
        {
          id,
          tenantId,
          companyId,
          candidateNumber,
          firstName: validated.firstName,
          lastName: validated.lastName,
          email: validated.email,
          normalizedEmail: normalizeEmail(validated.email),
          phone: validated.phone,
          normalizedPhone: normalizePhone(validated.phone),
          location: validated.location,
          currentCompany: validated.currentCompany,
          currentDesignation: validated.currentDesignation,
          totalExperienceYears: String(validated.totalExperienceYears ?? 0),
          relevantExperienceYears: String(validated.relevantExperienceYears ?? 0),
          noticePeriodDays: validated.noticePeriodDays,
          currentCtcLpa:
            validated.currentCtcLpa !== null && validated.currentCtcLpa !== undefined
              ? String(validated.currentCtcLpa)
              : null,
          expectedCtcLpa:
            validated.expectedCtcLpa !== null && validated.expectedCtcLpa !== undefined
              ? String(validated.expectedCtcLpa)
              : null,
          skills: validated.skills,
          tags: validated.tags,
          source: validated.source,
          referredBy: validated.referredBy,
          resumeUrl: validated.resumeUrl,
          resumeFileName: validated.resumeFileName,
          summary: validated.summary,
          status: 'active',
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'candidate_created',
          targetType: 'candidate',
          targetId: id,
          tenantId,
          metadata: {
            candidateNumber,
            firstName: validated.firstName,
            lastName: validated.lastName,
            email: validated.email,
          },
        },
        tx,
      );

      return created;
    });
  }

  async getCandidateById(tenantId: string, companyId: string, id: string): Promise<Candidate> {
    const candidate = await this.repo.getCandidateById(tenantId, companyId, id);
    if (!candidate) {
      throw new NotFoundError(`Candidate with ID '${id}' not found`);
    }
    return candidate;
  }

  async listCandidates(
    tenantId: string,
    companyId: string,
    query: CandidateFilterQuery,
  ): Promise<PaginatedResult<Candidate>> {
    return this.repo.listCandidates(tenantId, companyId, query);
  }

  async getAtsHealth(tenantId: string, companyId: string) {
    const db = getDb();

    const [groupedRows, [aiRow]] = await Promise.all([
      db
        .select({
          scanStatus: candTable.scanStatus,
          parseStatus: candTable.parseStatus,
          needsReview: candTable.needsReview,
          cnt: sql<number>`COUNT(*)`,
        })
        .from(candTable)
        .where(and(eq(candTable.tenantId, tenantId), eq(candTable.companyId, companyId)))
        .groupBy(candTable.scanStatus, candTable.parseStatus, candTable.needsReview),
      db
        .select({
          enabled: companyAiSettings.enabled,
          strictLocalOnly: companyAiSettings.strictLocalOnly,
          model: companyAiSettings.model,
        })
        .from(companyAiSettings)
        .where(
          and(eq(companyAiSettings.tenantId, tenantId), eq(companyAiSettings.companyId, companyId)),
        )
        .limit(1),
    ]);

    const scanCounts = { pending: 0, clean: 0, infected: 0, scan_failed: 0 };
    const parseCounts = {
      pending: 0,
      processing: 0,
      done: 0,
      failed: 0,
      failed_no_text: 0,
      skipped: 0,
    };
    let needsReviewCount = 0;

    for (const r of groupedRows) {
      const countVal = Number(r.cnt ?? 0);
      if (r.scanStatus in scanCounts) {
        scanCounts[r.scanStatus as keyof typeof scanCounts] += countVal;
      }
      if (r.parseStatus in parseCounts) {
        parseCounts[r.parseStatus as keyof typeof parseCounts] += countVal;
      }
      if (r.needsReview) {
        needsReviewCount += countVal;
      }
    }

    let scannerEngine = 'unconfigured';
    try {
      scannerEngine = getMalwareScanner().name;
    } catch {
      scannerEngine = 'unconfigured';
    }

    return {
      scannerEngine,
      scanCounts,
      parseCounts,
      needsReviewCount,
      parseWorker: {
        activeCount: resumeParseWorkerService.getActiveParseCount(),
        maxConcurrency: 2,
      },
      retentionScheduler: candidateRetentionService.getSchedulerStatus(),
      aiMode: {
        enabled: aiRow?.enabled ?? false,
        strictLocalOnly: aiRow?.strictLocalOnly ?? true,
        model: aiRow?.model ?? null,
      },
    };
  }

  async updateCandidate(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<Candidate> {
    const existing = await this.getCandidateById(tenantId, companyId, id);
    const validated = validateUpdateCandidate(input);

    if (validated.email && validated.email !== existing.email) {
      const emailConflict =
        (await this.repo.getCandidateByEmail(tenantId, companyId, validated.email)) ??
        (await this.repo.getCandidateByCompanyNormalizedEmail(
          companyId,
          normalizeEmail(validated.email),
        ));
      if (emailConflict && emailConflict.id !== id) {
        throw new ConflictError(
          `Candidate with email '${validated.email}' already exists in this company`,
          'DUPLICATE_CANDIDATE',
        );
      }
    }

    const updatePayload: Partial<Candidate> = {};
    if (validated.firstName !== undefined) updatePayload.firstName = validated.firstName;
    if (validated.lastName !== undefined) updatePayload.lastName = validated.lastName;
    if (validated.email !== undefined) {
      updatePayload.email = validated.email;
      updatePayload.normalizedEmail = normalizeEmail(validated.email);
    }
    if (validated.phone !== undefined) {
      updatePayload.phone = validated.phone;
      updatePayload.normalizedPhone = normalizePhone(validated.phone);
    }
    if (validated.location !== undefined) updatePayload.location = validated.location;
    if (validated.currentCompany !== undefined)
      updatePayload.currentCompany = validated.currentCompany;
    if (validated.currentDesignation !== undefined)
      updatePayload.currentDesignation = validated.currentDesignation;
    if (validated.totalExperienceYears !== undefined)
      updatePayload.totalExperienceYears = String(validated.totalExperienceYears);
    if (validated.relevantExperienceYears !== undefined)
      updatePayload.relevantExperienceYears = String(validated.relevantExperienceYears);
    if (validated.noticePeriodDays !== undefined)
      updatePayload.noticePeriodDays = validated.noticePeriodDays;
    if (validated.currentCtcLpa !== undefined)
      updatePayload.currentCtcLpa =
        validated.currentCtcLpa !== null ? String(validated.currentCtcLpa) : null;
    if (validated.expectedCtcLpa !== undefined)
      updatePayload.expectedCtcLpa =
        validated.expectedCtcLpa !== null ? String(validated.expectedCtcLpa) : null;
    if (validated.skills !== undefined) updatePayload.skills = validated.skills;
    if (validated.tags !== undefined) updatePayload.tags = validated.tags;
    if (validated.source !== undefined) updatePayload.source = validated.source;
    if (validated.referredBy !== undefined) updatePayload.referredBy = validated.referredBy;
    if (validated.resumeUrl !== undefined) updatePayload.resumeUrl = validated.resumeUrl;
    if (validated.resumeFileName !== undefined)
      updatePayload.resumeFileName = validated.resumeFileName;
    if (validated.summary !== undefined) updatePayload.summary = validated.summary;
    if (validated.status !== undefined) updatePayload.status = validated.status;

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateCandidate(tenantId, companyId, id, updatePayload, tx);
      if (!updated) {
        throw new NotFoundError(`Candidate with ID '${id}' not found`);
      }

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'candidate_updated',
          targetType: 'candidate',
          targetId: id,
          tenantId,
          metadata: {
            candidateNumber: existing.candidateNumber,
          },
        },
        tx,
      );

      return updated;
    });
  }

  // ---------------------------------------------------------------------------
  // Candidate Applications
  // ---------------------------------------------------------------------------

  async createApplication(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<CandidateApplication> {
    const validated = validateCreateApplication(input);

    // Verify candidate exists in this company
    const candidate = await this.getCandidateById(tenantId, companyId, validated.candidateId);

    // Verify requisition exists in this tenant & company
    const req = await this.getRequisitionById(tenantId, companyId, validated.requisitionId);

    // Rule 8: "Closed requisitions must not accept new applications."
    if (req.status === 'closed' || req.status === 'cancelled' || req.status === 'filled') {
      throw new BadRequestError(
        `Cannot apply to a ${req.status} job requisition`,
        'REQUISITION_CLOSED',
      );
    }

    // Verify posting if provided
    if (validated.jobPostingId) {
      const posting = await this.getJobPostingById(tenantId, companyId, validated.jobPostingId);
      if (posting.requisitionId !== req.id) {
        throw new BadRequestError('Job posting does not match the specified requisition');
      }
    }

    // Rule 5: "Duplicate applications for the same active job must be prevented."
    const existingActive = await this.repo.getActiveApplication(
      tenantId,
      companyId,
      candidate.id,
      req.id,
    );
    if (existingActive) {
      throw new ConflictError(
        `Candidate ${candidate.candidateNumber} already has an active application for requisition ${req.requisitionNumber}`,
        'DUPLICATE_ACTIVE_APPLICATION',
      );
    }

    // Resolve stage
    const initialStageCode = validated.initialStage || 'applied';
    const stageRecord = await this.repo.getStageByCode(tenantId, companyId, initialStageCode);

    const applicationId = generateSurrogateId('app');
    const activityId = generateSurrogateId('act');

    return this.repo.transaction(async (tx) => {
      const created = await this.repo.createApplication(
        {
          id: applicationId,
          tenantId,
          companyId,
          candidateId: candidate.id,
          requisitionId: req.id,
          jobPostingId: validated.jobPostingId,
          currentStageId: stageRecord?.id ?? null,
          stage: initialStageCode,
          status: 'active',
          assignedRecruiterId: validated.assignedRecruiterId,
        },
        tx,
      );

      // Record business activity
      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId,
          candidateId: candidate.id,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'status_change',
          title: 'Application Created',
          content: `Applied for ${req.jobTitle} (${req.requisitionNumber}) at stage ${initialStageCode}.`,
          metadata: {
            requisitionNumber: req.requisitionNumber,
            stage: initialStageCode,
          },
        },
        tx,
      );

      // Compliance audit log
      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'application_created',
          targetType: 'candidate_application',
          targetId: applicationId,
          tenantId,
          companyId,
          metadata: {
            candidateNumber: candidate.candidateNumber,
            requisitionNumber: req.requisitionNumber,
            stage: initialStageCode,
          },
        },
        tx,
      );

      return created;
    });
  }

  /**
   * Race-safe candidate + application intake with DB unique-index fallback and
   * reapplicationCooldownDays enforcement.
   * Public-facing callers should return `publicReceipt` only and never reveal
   * whether an email already existed.
   */
  async submitCandidateIntake(
    tenantId: string,
    companyId: string,
    input: {
      firstName: string;
      lastName: string;
      email: string;
      phone?: string | null;
      requisitionId: string;
      jobPostingId?: string | null;
      source?: CreateCandidateDto['source'];
      referredBy?: string | null;
      stagedResumeUploadId?: string | null;
      summary?: string | null;
      consentAcceptedAt?: Date | null;
      consentVersion?: string | null;
      aiConsentAccepted?: boolean;
    },
    actor?: RecruitmentActorContext,
  ): Promise<{
    candidate: Candidate;
    application: CandidateApplication;
    deduplicated: boolean;
    cooldownFlagged: boolean;
    publicReceipt: { received: true; referenceId: string };
  }> {
    const normEmail = normalizeEmail(input.email);
    const normPhone = normalizePhone(input.phone);

    const req = await this.getRequisitionById(tenantId, companyId, input.requisitionId);
    if (req.status === 'closed' || req.status === 'cancelled' || req.status === 'filled') {
      throw new BadRequestError(
        `Cannot apply to a ${req.status} job requisition`,
        'REQUISITION_CLOSED',
      );
    }

    // 1. Race-safe candidate lookup / insert
    let candidate = await this.repo.getCandidateByCompanyNormalizedEmail(companyId, normEmail);
    let deduplicated = Boolean(candidate);

    if (!candidate) {
      const id = generateSurrogateId('cnd');
      const candidateNumber = await this.repo.getNextCandidateNumber(tenantId);
      try {
        candidate = await this.repo.createCandidate({
          id,
          tenantId,
          companyId,
          candidateNumber,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: input.email.trim(),
          normalizedEmail: normEmail,
          phone: input.phone?.trim() ?? null,
          normalizedPhone: normPhone,
          source: input.source ?? 'direct',
          referredBy: input.referredBy ?? null,
          summary: input.summary ?? null,
          status: 'active',
        });
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
        deduplicated = true;
        candidate = await this.repo.getCandidateByCompanyNormalizedEmail(companyId, normEmail);
        if (!candidate) throw err;
      }
    }

    // Attach staged resume if provided
    if (input.stagedResumeUploadId) {
      await resumeStorageService.attachStagedResumeToCandidate(
        tenantId,
        companyId,
        input.stagedResumeUploadId,
        candidate.id,
      );
    }

    // 2. Cooldown check against candidate's latest application in this company
    const cooldownDays = await this.repo.getRecruitmentCooldownDays(tenantId, companyId);
    const latestApp = await this.repo.getLatestApplicationByCandidate(
      tenantId,
      companyId,
      candidate.id,
    );
    let withinCooldown = false;
    let cooldownReason: string | null = null;
    if (latestApp && cooldownDays > 0) {
      const ageMs = Date.now() - new Date(latestApp.appliedAt).getTime();
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      if (ageDays < cooldownDays) {
        withinCooldown = true;
        cooldownReason = `Re-applied within ${cooldownDays}-day cooldown window (${Math.floor(ageDays)}d since last application)`;
      }
    }

    // 3. Race-safe application link on (candidateId, requisitionId)
    let application = await this.repo.getApplicationByCandidateAndRequisition(
      tenantId,
      companyId,
      candidate.id,
      req.id,
    );
    let cooldownFlagged = false;

    if (application) {
      deduplicated = true;
      if (withinCooldown) {
        cooldownFlagged = true;
        await this.repo.flagApplicationCooldown(
          application.id,
          cooldownReason ?? 'Re-applied within cooldown',
        );
        await this.repo.createActivity({
          id: generateSurrogateId('act'),
          tenantId,
          companyId,
          applicationId: application.id,
          candidateId: candidate.id,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'note',
          title: 'Linked & Flagged (Cooldown Window)',
          content:
            cooldownReason ??
            'Duplicate/repeat application linked to existing candidate within cooldown window.',
          metadata: { cooldownDays, flagged: true },
        });
        application = {
          ...application,
          cooldownFlagged: true,
          cooldownFlagReason: cooldownReason,
        };
      }
    } else {
      const stageRecord = await this.repo.getStageByCode(tenantId, companyId, 'applied');
      const applicationId = generateSurrogateId('app');
      try {
        application = await this.repo.createApplication({
          id: applicationId,
          tenantId,
          companyId,
          candidateId: candidate.id,
          requisitionId: req.id,
          jobPostingId: input.jobPostingId ?? null,
          currentStageId: stageRecord?.id ?? null,
          stage: 'applied',
          status: 'active',
          cooldownFlagged: withinCooldown,
          cooldownFlagReason: cooldownReason,
          consentAcceptedAt: input.consentAcceptedAt ?? null,
          consentVersion: input.consentVersion ?? null,
          aiConsentAccepted: input.aiConsentAccepted ?? false,
        });
        cooldownFlagged = withinCooldown;

        await this.repo.createActivity({
          id: generateSurrogateId('act'),
          tenantId,
          companyId,
          applicationId,
          candidateId: candidate.id,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'status_change',
          title: withinCooldown ? 'Application Linked & Flagged (Cooldown)' : 'Application Created',
          content: withinCooldown
            ? `Applied for ${req.jobTitle} (${req.requisitionNumber}) — ${cooldownReason}.`
            : `Applied for ${req.jobTitle} (${req.requisitionNumber}) at stage applied.`,
          metadata: { requisitionNumber: req.requisitionNumber, cooldownFlagged: withinCooldown },
        });
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
        deduplicated = true;
        application = await this.repo.getApplicationByCandidateAndRequisition(
          tenantId,
          companyId,
          candidate.id,
          req.id,
        );
        if (!application) throw err;
      }
    }

    return {
      candidate,
      application,
      deduplicated,
      cooldownFlagged,
      publicReceipt: {
        received: true,
        referenceId: application.id,
      },
    };
  }

  /**
   * Phase 2: Per-file bulk HR upload handler.
   * Reuses submitCandidateIntake when email is known; if no email is available yet,
   * creates the candidate with needsReview = true so no resume is silently dropped.
   */
  async submitBulkResumeItem(
    tenantId: string,
    companyId: string,
    input: {
      stagedResumeUploadId: string;
      requisitionId: string;
      firstName?: string;
      lastName?: string;
      email?: string | null;
      phone?: string | null;
      source?: CreateCandidateDto['source'];
    },
    actor?: RecruitmentActorContext,
  ): Promise<{
    candidate: Candidate;
    application: CandidateApplication;
    deduplicated: boolean;
    needsReview: boolean;
  }> {
    const cleanEmail = input.email?.trim() || null;
    if (cleanEmail) {
      const intake = await this.submitCandidateIntake(
        tenantId,
        companyId,
        {
          firstName: input.firstName?.trim() || 'Candidate',
          lastName: input.lastName?.trim() || 'Pending Review',
          email: cleanEmail,
          phone: input.phone ?? null,
          requisitionId: input.requisitionId,
          source: input.source ?? 'direct',
          stagedResumeUploadId: input.stagedResumeUploadId,
        },
        actor,
      );
      return {
        candidate: intake.candidate,
        application: intake.application,
        deduplicated: intake.deduplicated,
        needsReview: intake.candidate.needsReview ?? false,
      };
    }

    const req = await this.getRequisitionById(tenantId, companyId, input.requisitionId);
    if (req.status === 'closed' || req.status === 'cancelled' || req.status === 'filled') {
      throw new BadRequestError(
        `Cannot apply to a ${req.status} job requisition`,
        'REQUISITION_CLOSED',
      );
    }

    const id = generateSurrogateId('cnd');
    const candidateNumber = await this.repo.getNextCandidateNumber(tenantId);
    const placeholderEmail = `needs-review+${id}@pending.bezent.local`;

    const candidate = await this.repo.createCandidate({
      id,
      tenantId,
      companyId,
      candidateNumber,
      firstName: input.firstName?.trim() || 'Needs',
      lastName: input.lastName?.trim() || 'Review',
      email: placeholderEmail,
      normalizedEmail: null,
      phone: input.phone?.trim() ?? null,
      normalizedPhone: normalizePhone(input.phone),
      source: input.source ?? 'direct',
      needsReview: true,
      status: 'active',
    });

    await resumeStorageService.attachStagedResumeToCandidate(
      tenantId,
      companyId,
      input.stagedResumeUploadId,
      candidate.id,
    );

    const stageRecord = await this.repo.getStageByCode(tenantId, companyId, 'applied');
    const applicationId = generateSurrogateId('app');
    const application = await this.repo.createApplication({
      id: applicationId,
      tenantId,
      companyId,
      candidateId: candidate.id,
      requisitionId: req.id,
      currentStageId: stageRecord?.id ?? null,
      stage: 'applied',
      status: 'active',
    });

    return {
      candidate,
      application,
      deduplicated: false,
      needsReview: true,
    };
  }

  async retryCandidateParse(
    tenantId: string,
    companyId: string,
    candidateId: string,
  ): Promise<{ candidateId: string; parseStatus: string }> {
    const cand = await this.getCandidateById(tenantId, companyId, candidateId);
    if (!cand.resumeStorageKey) {
      throw new NotFoundError('No resume on file for this candidate');
    }
    const { candidates: candTable } = await import('../../../../db/schema.js');
    const { and, eq } = await import('drizzle-orm');
    const { getDb } = await import('../../../../db/connection.js');
    const db = getDb();
    await db
      .update(candTable)
      .set({
        parseStatus: 'pending',
        retryCount: 0,
        lastParseError: null,
      })
      .where(
        and(
          eq(candTable.id, candidateId),
          eq(candTable.tenantId, tenantId),
          eq(candTable.companyId, companyId),
        ),
      );

    const { resumeParseWorkerService } = await import('./resumeParseWorker.service.js');
    const { trackRecruitmentBackgroundJob } = await import('./resumeStorage.service.js');
    void trackRecruitmentBackgroundJob(
      resumeParseWorkerService.processCandidateParse(candidateId).catch(() => {}),
    );
    return { candidateId, parseStatus: 'pending' };
  }

  async getApplicationById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<CandidateApplicationDetail> {
    const app = await this.repo.getApplicationById(tenantId, companyId, id);
    if (!app) {
      throw new NotFoundError(`Candidate application with ID '${id}' not found`);
    }
    return app;
  }

  async listApplications(
    tenantId: string,
    companyId: string,
    query: ApplicationFilterQuery,
  ): Promise<PaginatedResult<CandidateApplicationDetail>> {
    const result = await this.repo.listApplications(tenantId, companyId, query);
    if (result.items.length === 0) {
      return { ...result, items: [] };
    }

    const includeDetails =
      query.includeDetails !== false &&
      String(query.includeDetails ?? 'true').toLowerCase() !== 'false';
    if (!includeDetails) {
      return {
        ...result,
        items: result.items.map((a) => ({
          ...a,
          candidate: null,
          requisition: null,
        })),
      };
    }

    const candidateIds = [...new Set(result.items.map((a) => a.candidateId))];
    const requisitionIds = [...new Set(result.items.map((a) => a.requisitionId))];

    const [candidateRows, requisitionRows] = await Promise.all([
      this.repo.getCandidatesByIds(tenantId, candidateIds),
      this.repo.getRequisitionsByIds(tenantId, companyId, requisitionIds),
    ]);
    const deptIds = [
      ...new Set(requisitionRows.map((r) => r.departmentId).filter((v): v is string => Boolean(v))),
    ];
    const empIds = [
      ...new Set(
        requisitionRows
          .flatMap((r) => [r.hiringManagerId, r.recruiterId])
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const [deptMap, empMap] = await Promise.all([
      this.repo.getDepartmentNameMap(tenantId, companyId, deptIds),
      this.repo.getEmployeeNameMap(tenantId, companyId, empIds),
    ]);
    const candidateMap = new Map(candidateRows.map((c) => [c.id, c]));
    const requisitionMap = new Map(requisitionRows.map((r) => [r.id, r]));

    return {
      ...result,
      items: result.items.map((a) => ({
        ...a,
        candidate: candidateMap.get(a.candidateId) ?? null,
        requisition: requisitionMap.has(a.requisitionId)
          ? this.enrichRequisition(requisitionMap.get(a.requisitionId)!, deptMap, empMap)
          : null,
      })),
    };
  }

  async changeApplicationStage(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<CandidateApplication> {
    const input = validateChangeApplicationStage(body);
    const app = await this.getApplicationById(tenantId, companyId, id);

    // Rule 6: "A rejected or withdrawn application must not silently become active again."
    if (app.status === 'rejected' || app.status === 'withdrawn' || app.status === 'hired') {
      throw new BadRequestError(
        `Cannot change stage of a finalized application (${app.status})`,
        'APPLICATION_FINALIZED',
      );
    }

    const targetStageCode = input.stage;
    const settings = await this.settings.get(tenantId, companyId);

    // The target must be one of this company's pipeline stages (listStages seeds the
    // defaults for a company that has none yet).
    const stageRecord =
      (await this.repo.getStageByCode(tenantId, companyId, targetStageCode)) ??
      (await this.repo.listStages(tenantId, companyId)).find((s) => s.code === targetStageCode) ??
      null;
    if (!stageRecord) {
      throw new BadRequestError(`Unknown pipeline stage '${targetStageCode}'`, 'UNKNOWN_STAGE');
    }

    // Determine new status based on stage
    let newStatus: ApplicationStatus = app.status as ApplicationStatus;
    let hiredAt: Date | null = null;
    let rejectedAt: Date | null = null;
    let withdrawnAt: Date | null = null;
    let rejectionReason: string | undefined;

    if (stageRecord.stageType === 'terminal_success') {
      // An application that has offers is hired by accepting one, never around it.
      const offerStatuses = await this.repo.listOfferStatusesForApplication(
        tenantId,
        companyId,
        id,
      );
      if (offerStatuses.length > 0 && !offerStatuses.includes('accepted')) {
        throw new ConflictError(
          'This application has an offer that has not been accepted; record the acceptance on the offer to hire.',
          'OFFER_NOT_ACCEPTED',
        );
      }
      newStatus = 'hired';
      hiredAt = new Date();
    } else if (stageRecord.stageType === 'terminal_rejection') {
      if (!input.reason && settings.requireRejectionReason) {
        throw new ValidationError('A rejection reason is required', {
          reason: 'A rejection reason is required',
        });
      }
      newStatus = 'rejected';
      rejectedAt = new Date();
      rejectionReason = input.reason;
    } else if (stageRecord.stageType === 'terminal_withdrawal') {
      newStatus = 'withdrawn';
      withdrawnAt = new Date();
    }

    // Moving a candidate on (not out) waits for feedback on interviews already held.
    if (
      settings.requireScorecardBeforeMove &&
      newStatus !== 'rejected' &&
      newStatus !== 'withdrawn'
    ) {
      const awaiting = await this.repo.countInterviewsAwaitingFeedback(
        tenantId,
        companyId,
        id,
        todayIso(),
      );
      if (awaiting > 0) {
        throw new ConflictError(
          `Submit feedback for ${awaiting} completed interview(s) before moving this candidate.`,
          'SCORECARD_REQUIRED',
        );
      }
    }

    const activityId = generateSurrogateId('act');

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateApplication(
        tenantId,
        companyId,
        id,
        {
          stage: targetStageCode,
          currentStageId: stageRecord.id,
          status: newStatus,
          hiredAt: hiredAt ?? undefined,
          rejectedAt: rejectedAt ?? undefined,
          withdrawnAt: withdrawnAt ?? undefined,
          rejectionReason,
        },
        tx,
      );

      // Record business activity
      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: id,
          candidateId: app.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'stage_change',
          title: `Stage Changed to ${stageRecord.name || targetStageCode}`,
          content: input.notes || `Application progressed from ${app.stage} to ${targetStageCode}.`,
          metadata: {
            fromStage: app.stage,
            toStage: targetStageCode,
            status: newStatus,
          },
        },
        tx,
      );

      // Compliance audit log
      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'application_stage_changed',
          targetType: 'candidate_application',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            fromStage: app.stage,
            toStage: targetStageCode,
            status: newStatus,
          },
        },
        tx,
      );

      if (newStatus === 'hired') {
        await this.repo.syncRequisitionFill(
          tenantId,
          companyId,
          app.requisitionId,
          settings.autoCloseFilledRequisition,
          tx,
        );
      }

      return updated!;
    });
  }

  async rejectApplication(
    tenantId: string,
    companyId: string,
    id: string,
    input: RejectApplicationDto,
    actor?: RecruitmentActorContext,
  ): Promise<CandidateApplication> {
    const app = await this.getApplicationById(tenantId, companyId, id);

    if (app.status === 'rejected') {
      throw new BadRequestError('Application is already rejected');
    }
    if (app.status === 'withdrawn' || app.status === 'hired') {
      throw new BadRequestError(`Cannot reject a ${app.status} application`);
    }

    const reason = input.reason?.trim() || null;
    const settings = await this.settings.get(tenantId, companyId);
    if (!reason && settings.requireRejectionReason) {
      throw new ValidationError('Rejection reason is required', {
        reason: 'A rejection reason is required',
      });
    }

    const stageRecord = await this.repo.getStageByCode(tenantId, companyId, 'rejected');
    const activityId = generateSurrogateId('act');

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateApplication(
        tenantId,
        companyId,
        id,
        {
          stage: 'rejected',
          currentStageId: stageRecord?.id ?? null,
          status: 'rejected',
          rejectionReason: reason,
          rejectedAt: new Date(),
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: id,
          candidateId: app.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'rejection',
          title: 'Application Rejected',
          content: reason ?? 'Application rejected',
          metadata: {
            reason,
            notes: input.notes,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'application_rejected',
          targetType: 'candidate_application',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            reason,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async withdrawApplication(
    tenantId: string,
    companyId: string,
    id: string,
    input: WithdrawApplicationDto,
    actor?: RecruitmentActorContext,
  ): Promise<CandidateApplication> {
    const app = await this.getApplicationById(tenantId, companyId, id);

    if (app.status === 'withdrawn') {
      throw new BadRequestError('Application is already withdrawn');
    }
    if (app.status === 'rejected' || app.status === 'hired') {
      throw new BadRequestError(`Cannot withdraw a ${app.status} application`);
    }

    const stageRecord = await this.repo.getStageByCode(tenantId, companyId, 'withdrawn');
    const activityId = generateSurrogateId('act');
    const reason = input.reason?.trim() || 'Withdrawn by candidate';

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateApplication(
        tenantId,
        companyId,
        id,
        {
          stage: 'withdrawn',
          currentStageId: stageRecord?.id ?? null,
          status: 'withdrawn',
          withdrawalReason: reason,
          withdrawnAt: new Date(),
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: id,
          candidateId: app.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'withdrawal',
          title: 'Application Withdrawn',
          content: reason,
          metadata: {
            reason,
            notes: input.notes,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'application_withdrawn',
          targetType: 'candidate_application',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            reason,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async assignRecruiter(
    tenantId: string,
    companyId: string,
    id: string,
    input: AssignRecruiterDto,
    actor?: RecruitmentActorContext,
  ): Promise<CandidateApplication> {
    const app = await this.getApplicationById(tenantId, companyId, id);

    // Verify recruiter employee exists in company
    const recruiter = await this.repo.getEmployee(tenantId, companyId, input.recruiterId);
    if (!recruiter) {
      throw new NotFoundError(
        `Recruiter employee with ID '${input.recruiterId}' not found in this company`,
      );
    }

    const activityId = generateSurrogateId('act');

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateApplication(
        tenantId,
        companyId,
        id,
        {
          assignedRecruiterId: recruiter.id,
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: id,
          candidateId: app.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'recruiter_assigned',
          title: 'Recruiter Assigned',
          content: `Assigned to ${recruiter.firstName} ${recruiter.lastName} (${recruiter.employeeNumber}).`,
          metadata: {
            recruiterId: recruiter.id,
            recruiterName: `${recruiter.firstName} ${recruiter.lastName}`,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'recruiter_assigned',
          targetType: 'candidate_application',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            recruiterId: recruiter.id,
            recruiterName: `${recruiter.firstName} ${recruiter.lastName}`,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  // ---------------------------------------------------------------------------
  // Pipeline Stages
  // ---------------------------------------------------------------------------

  async listStages(tenantId: string, companyId: string): Promise<RecruitmentStage[]> {
    return this.repo.listStages(tenantId, companyId);
  }

  // ---------------------------------------------------------------------------
  // Candidate Notes and Activity History
  // ---------------------------------------------------------------------------

  async addNote(
    tenantId: string,
    companyId: string,
    applicationId: string,
    input: AddActivityNoteDto,
    actor?: RecruitmentActorContext,
  ): Promise<RecruitmentActivity> {
    const app = await this.getApplicationById(tenantId, companyId, applicationId);

    if (!input.content || !input.content.trim()) {
      throw new ValidationError('Note content is required');
    }

    const id = generateSurrogateId('act');

    return this.repo.createActivity({
      id,
      tenantId,
      companyId,
      applicationId,
      candidateId: app.candidateId,
      actorUserId: actor?.userId ?? null,
      actorName: actor?.name ?? 'System User',
      type: 'note',
      title: input.title?.trim() || 'Recruiter Note',
      content: input.content.trim(),
    });
  }

  async listActivities(
    tenantId: string,
    companyId: string,
    applicationId: string,
  ): Promise<RecruitmentActivity[]> {
    await this.getApplicationById(tenantId, companyId, applicationId);
    return this.repo.listActivities(tenantId, companyId, applicationId);
  }

  // ---------------------------------------------------------------------------
  // Interview Scheduling
  // ---------------------------------------------------------------------------

  async scheduleInterview(
    tenantId: string,
    companyId: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<RecruitmentInterviewWithPanel> {
    const validated = validateScheduleInterview(input);

    const app = await this.getApplicationById(tenantId, companyId, validated.applicationId);
    if (app.status !== 'active') {
      throw new BadRequestError(`Cannot schedule interview for a ${app.status} application`);
    }

    // Rule 11: "Interviewers must belong to an authorized tenant/company context."
    for (const panelMember of validated.panel) {
      if (panelMember.employeeId) {
        const emp = await this.repo.getEmployee(tenantId, companyId, panelMember.employeeId);
        if (!emp) {
          throw new ValidationError(
            `Interviewer employee with ID '${panelMember.employeeId}' does not belong to this company`,
          );
        }
      }
    }

    // Calculate duration in minutes from startTime and endTime
    const settings = await this.settings.get(tenantId, companyId);
    const endTime =
      validated.endTime ??
      addMinutesToTime(validated.startTime, settings.defaultInterviewDurationMins);
    if (!endTime) {
      throw new ValidationError('The interview would run past midnight; give an end time', {
        endTime: 'End time is required for this start time',
      });
    }
    const [startH = 0, startM = 0] = validated.startTime.split(':').map(Number);
    const [endH = 0, endM = 0] = endTime.split(':').map(Number);
    const durationMinutes = endH * 60 + endM - (startH * 60 + startM);

    const interviewId = generateSurrogateId('int');
    const activityId = generateSurrogateId('act');

    const scheduled = await this.repo.transaction(async (tx) => {
      const created = await this.repo.createInterview(
        {
          id: interviewId,
          tenantId,
          companyId,
          applicationId: app.id,
          candidateId: app.candidateId,
          roundName: validated.roundName,
          interviewType: validated.interviewType,
          scheduledDate: validated.scheduledDate,
          startTime: validated.startTime,
          endTime,
          durationMinutes: durationMinutes > 0 ? durationMinutes : 60,
          timezone: validated.timezone,
          locationOrLink: validated.locationOrLink,
          status: 'scheduled',
          feedbackStatus: 'pending',
        },
        validated.panel,
        tx,
      );

      // Record business activity
      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: app.id,
          candidateId: app.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'interview_scheduled',
          title: `Interview Scheduled: ${validated.roundName}`,
          content: `${validated.interviewType} interview on ${validated.scheduledDate} from ${validated.startTime} to ${endTime}.`,
          metadata: {
            interviewId,
            roundName: validated.roundName,
            scheduledDate: validated.scheduledDate,
            startTime: validated.startTime,
            endTime,
          },
        },
        tx,
      );

      // Audit event
      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'interview_scheduled',
          targetType: 'interview',
          targetId: interviewId,
          tenantId,
          companyId,
          metadata: {
            applicationId: app.id,
            roundName: validated.roundName,
            scheduledDate: validated.scheduledDate,
          },
        },
        tx,
      );

      return created;
    });

    await this.notifyInterview(tenantId, companyId, scheduled, validated.panel, 'scheduled');
    return scheduled;
  }

  /**
   * Interview notices when the company has them on: in-app to the panel and the
   * requisition's recruiter and hiring manager, email to the candidate and to
   * interviewers with an address. Never throws: the interview change stands.
   */
  private async notifyInterview(
    tenantId: string,
    companyId: string,
    interview: RecruitmentInterview,
    panel: Array<{ employeeId?: string | null; interviewerEmail?: string | null }>,
    kind: 'scheduled' | 'rescheduled' | 'cancelled',
  ): Promise<void> {
    try {
      const settings = await this.settings.get(tenantId, companyId);
      if (!settings.notifyOnInterviewScheduled) return;
      const app = await this.repo.getApplicationById(tenantId, companyId, interview.applicationId);
      const [candidate, requisition] = await Promise.all([
        this.repo.getCandidateById(tenantId, companyId, interview.candidateId),
        app ? this.repo.getRequisitionById(tenantId, companyId, app.requisitionId) : null,
      ]);
      const jobTitle = requisition?.jobTitle ?? 'the role';
      const candidateName = candidate
        ? `${candidate.firstName} ${candidate.lastName ?? ''}`.trim()
        : 'a candidate';
      const when = `${interview.scheduledDate} ${interview.startTime}-${interview.endTime}${
        interview.timezone ? ` (${interview.timezone})` : ''
      }`;
      const where = interview.locationOrLink ? `\nWhere: ${interview.locationOrLink}` : '';
      const cancelled = kind === 'cancelled';

      await this.notifier.notifyEmployees(
        tenantId,
        companyId,
        [...panel.map((p) => p.employeeId), requisition?.recruiterId, requisition?.hiringManagerId],
        {
          title: `Interview ${kind}`,
          message: cancelled
            ? `${interview.roundName} with ${candidateName} for ${jobTitle} on ${interview.scheduledDate} was cancelled.`
            : `${interview.roundName} with ${candidateName} for ${jobTitle}: ${when}.`,
          type: cancelled ? 'warning' : 'info',
        },
      );

      const greeting = `Hello ${candidate?.firstName ?? ''},`.replace(' ,', ',');
      await this.notifier.email(
        candidate?.email,
        `Interview ${kind}: ${jobTitle}`,
        cancelled
          ? `${greeting}\n\nYour ${interview.roundName} interview for ${jobTitle} on ${interview.scheduledDate} has been cancelled. Our recruiting team will contact you about next steps.`
          : `${greeting}\n\nYour ${interview.roundName} interview for ${jobTitle} has been ${kind}.\n\nWhen: ${when}${where}\n\nIf you cannot attend, please let your recruiter know.`,
      );
      for (const member of panel) {
        await this.notifier.email(
          member.interviewerEmail,
          `Interview ${kind}: ${candidateName} - ${jobTitle}`,
          cancelled
            ? `The ${interview.roundName} interview with ${candidateName} for ${jobTitle} on ${interview.scheduledDate} was cancelled.`
            : `${interview.roundName} with ${candidateName} for ${jobTitle}\nWhen: ${when}${where}`,
        );
      }
    } catch (err) {
      const code = (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
      console.warn(`[hiring-notify] interview notice skipped (${code ?? 'unknown'})`);
    }
  }

  async rescheduleInterview(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<RecruitmentInterview> {
    const interview = await this.getInterviewById(tenantId, companyId, id);
    if (interview.status === 'completed' || interview.status === 'cancelled') {
      throw new BadRequestError(`Cannot reschedule a ${interview.status} interview`);
    }

    const validated = validateRescheduleInterview(input);

    const [startH = 0, startM = 0] = validated.startTime.split(':').map(Number);
    const [endH = 0, endM = 0] = validated.endTime.split(':').map(Number);
    const durationMinutes = endH * 60 + endM - (startH * 60 + startM);

    const activityId = generateSurrogateId('act');

    const rescheduled = await this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateInterview(
        tenantId,
        companyId,
        id,
        {
          scheduledDate: validated.scheduledDate,
          startTime: validated.startTime,
          endTime: validated.endTime,
          durationMinutes: durationMinutes > 0 ? durationMinutes : 60,
          timezone: validated.timezone,
          locationOrLink: validated.locationOrLink ?? interview.locationOrLink,
          status: 'rescheduled',
          rescheduleReason: validated.reason,
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: interview.applicationId,
          candidateId: interview.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'interview_rescheduled',
          title: `Interview Rescheduled: ${interview.roundName}`,
          content: `Rescheduled to ${validated.scheduledDate} at ${validated.startTime}. Reason: ${validated.reason}`,
          metadata: {
            interviewId: id,
            previousDate: interview.scheduledDate,
            newDate: validated.scheduledDate,
            reason: validated.reason,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'interview_rescheduled',
          targetType: 'interview',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            previousDate: interview.scheduledDate,
            newDate: validated.scheduledDate,
            reason: validated.reason,
          },
        },
        tx,
      );

      return updated!;
    });

    await this.notifyInterview(
      tenantId,
      companyId,
      rescheduled,
      interview.panel ?? [],
      'rescheduled',
    );
    return rescheduled;
  }

  async cancelInterview(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<RecruitmentInterview> {
    const interview = await this.getInterviewById(tenantId, companyId, id);
    if (interview.status === 'cancelled') {
      throw new BadRequestError('Interview is already cancelled');
    }
    if (interview.status === 'completed') {
      throw new BadRequestError('Cannot cancel a completed interview');
    }

    const validated = validateCancelInterview(input);
    const activityId = generateSurrogateId('act');

    const cancelled = await this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateInterview(
        tenantId,
        companyId,
        id,
        {
          status: 'cancelled',
          cancellationReason: validated.reason,
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: interview.applicationId,
          candidateId: interview.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'interview_cancelled',
          title: `Interview Cancelled: ${interview.roundName}`,
          content: `Cancelled. Reason: ${validated.reason}`,
          metadata: {
            interviewId: id,
            reason: validated.reason,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'interview_cancelled',
          targetType: 'interview',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            reason: validated.reason,
          },
        },
        tx,
      );

      return updated!;
    });

    await this.notifyInterview(tenantId, companyId, cancelled, interview.panel ?? [], 'cancelled');
    return cancelled;
  }

  async recordInterviewFeedback(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: RecruitmentActorContext,
  ): Promise<RecruitmentInterview> {
    const interview = await this.getInterviewById(tenantId, companyId, id);
    if (interview.status === 'cancelled') {
      throw new BadRequestError('Cannot record feedback for a cancelled interview');
    }

    const validated = validateRecordInterviewFeedback(input);
    const activityId = generateSurrogateId('act');

    return this.repo.transaction(async (tx) => {
      const updated = await this.repo.updateInterview(
        tenantId,
        companyId,
        id,
        {
          status: 'completed',
          feedbackStatus: 'submitted',
          feedbackRecommendation: validated.recommendation,
          feedbackScore: validated.score ?? null,
          feedbackNotes: validated.notes,
        },
        tx,
      );

      await this.repo.createActivity(
        {
          id: activityId,
          tenantId,
          companyId,
          applicationId: interview.applicationId,
          candidateId: interview.candidateId,
          actorUserId: actor?.userId ?? null,
          actorName: actor?.name ?? 'System',
          type: 'interview_completed',
          title: `Interview Feedback: ${interview.roundName}`,
          content: `Recommendation: ${validated.recommendation}. Score: ${validated.score ?? 'N/A'}/5.`,
          metadata: {
            interviewId: id,
            recommendation: validated.recommendation,
            score: validated.score,
          },
        },
        tx,
      );

      await this.audit.logEvent(
        {
          actorUserId: actor?.userId ?? null,
          actorEmail: actor?.email ?? null,
          action: 'interview_feedback_recorded',
          targetType: 'interview',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            recommendation: validated.recommendation,
            score: validated.score,
          },
        },
        tx,
      );

      return updated!;
    });
  }

  async getInterviewById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<RecruitmentInterviewWithPanel> {
    const interview = await this.repo.getInterviewById(tenantId, companyId, id);
    if (!interview) {
      throw new NotFoundError(`Interview with ID '${id}' not found`);
    }
    return interview;
  }

  async listInterviews(
    tenantId: string,
    companyId: string,
    query: InterviewFilterQuery,
  ): Promise<PaginatedResult<RecruitmentInterviewWithPanel>> {
    return this.repo.listInterviews(tenantId, companyId, query);
  }
}

export const recruitmentService = new RecruitmentService();
