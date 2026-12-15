import { getDb } from '../../../../db/connection.js';
import { AppError, ConflictError, NotFoundError } from '../../../../app/errors/AppError.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { recruitmentRepository } from '../repository/recruitment.repository.js';
import {
  recruitmentExtendedRepository,
  type OfferWithCandidate,
  type AssessmentWithCandidate,
} from '../repository/recruitmentExtended.repository.js';
import {
  validateCreateOffer,
  validateApproveOffer,
  validateDeclineOffer,
  validateCreateAssessment,
  validateSubmitAssessment,
  validateGradeAssessment,
  validateCreateTalentPool,
  validateReEngageTalent,
  validateAddTouchpoint,
  validateUpdateConsent,
  validateUpdateRecruitmentSettings,
  validateUpdateStage,
} from '../validation/recruitmentExtended.schema.js';
import type { RecruitmentActorContext } from '../types/recruitment.types.js';
import type {
  RecruitmentTalentPoolRecord,
  RecruitmentSettingsRow,
  RecruitmentStage,
} from '../../../../db/schema.js';

export class RecruitmentExtendedService {
  // ---------------------------------------------------------------------------
  // Offers
  // ---------------------------------------------------------------------------

  async listOffers(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown>,
  ): Promise<OfferWithCandidate[]> {
    return recruitmentExtendedRepository.listOffers(tenantId, companyId, {
      status: typeof query.status === 'string' ? query.status : undefined,
      department: typeof query.department === 'string' ? query.department : undefined,
      search: typeof query.search === 'string' ? query.search : undefined,
    });
  }

  async getOfferById(tenantId: string, companyId: string, id: string): Promise<OfferWithCandidate> {
    const offer = await recruitmentExtendedRepository.getOfferById(tenantId, companyId, id);
    if (!offer) throw new NotFoundError('Job offer not found');
    return offer;
  }

  async createOffer(
    tenantId: string,
    companyId: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const input = validateCreateOffer(body);
    const candidate = await recruitmentRepository.getCandidateById(tenantId, input.candidateId);
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    const [existingCount, settings] = await Promise.all([
      recruitmentExtendedRepository.countOffers(tenantId, companyId),
      this.getSettings(tenantId, companyId),
    ]);
    const year = new Date().getFullYear();
    const offerNumber = `${settings.offerCodePrefix}${year}-${String(existingCount + 1).padStart(3, '0')}`;
    const id = generateSurrogateId('off');

    const defaultChain = [
      {
        id: generateSurrogateId('step'),
        approverName: 'Hiring Manager',
        approverRole: 'Hiring Manager',
        status: 'pending' as const,
      },
      {
        id: generateSurrogateId('step'),
        approverName: 'HR & Compensation Lead',
        approverRole: 'HR Director',
        status: 'pending' as const,
      },
    ];

    await recruitmentExtendedRepository.createOffer({
      id,
      tenantId,
      companyId,
      offerNumber,
      applicationId: input.applicationId ?? null,
      candidateId: input.candidateId,
      jobRequisitionId: input.jobRequisitionId ?? null,
      jobTitle: input.jobTitle,
      department: input.department,
      designationLevel: input.designationLevel ?? null,
      workLocation: input.workLocation ?? null,
      employmentType: input.employmentType ?? 'full_time',
      currency: input.currency,
      compensation: input.compensation,
      approvalChain: settings.offerApprovalRequired ? defaultChain : [],
      status: settings.offerApprovalRequired ? 'pending_approval' : 'approved',
      expiryDate: input.expiryDate,
      targetJoiningDate: input.targetJoiningDate,
      notes: input.notes ?? null,
      createdBy: actor.userId ?? null,
      updatedBy: actor.userId ?? null,
    });

    const created = await recruitmentExtendedRepository.getOfferById(tenantId, companyId, id);
    if (!created) throw new AppError('Failed to create offer', 500, 'INTERNAL_ERROR');
    return created;
  }

  async approveOffer(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const { decision, comments } = validateApproveOffer(body);
    const offer = await this.getOfferById(tenantId, companyId, id);

    if (offer.status !== 'pending_approval' && offer.status !== 'draft') {
      throw new AppError(
        `Offer in status '${offer.status}' cannot be reviewed.`,
        400,
        'BAD_REQUEST',
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    let updatedOne = false;
    const updatedChain = offer.approvalChain.map((step) => {
      if (!updatedOne && step.status === 'pending') {
        updatedOne = true;
        return {
          ...step,
          status: decision,
          actionDate: today,
          comments,
        };
      }
      return step;
    });

    const allApproved = updatedChain.every((s) => s.status === 'approved');
    const nextStatus =
      decision === 'rejected' ? 'draft' : allApproved ? 'approved' : 'pending_approval';

    await recruitmentExtendedRepository.updateOffer(tenantId, companyId, id, {
      status: nextStatus,
      approvalChain: updatedChain,
      updatedBy: actor.userId ?? null,
    });

    return this.getOfferById(tenantId, companyId, id);
  }

  async sendOffer(
    tenantId: string,
    companyId: string,
    id: string,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'approved' && offer.status !== 'draft') {
      throw new AppError(
        `Offer in status '${offer.status}' cannot be sent to candidate.`,
        400,
        'BAD_REQUEST',
      );
    }

    await recruitmentExtendedRepository.updateOffer(tenantId, companyId, id, {
      status: 'sent',
      offeredDate: new Date().toISOString().slice(0, 10),
      updatedBy: actor.userId ?? null,
    });

    return this.getOfferById(tenantId, companyId, id);
  }

  async acceptOffer(
    tenantId: string,
    companyId: string,
    id: string,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'sent' && offer.status !== 'approved') {
      throw new AppError(
        `Offer in status '${offer.status}' cannot be marked accepted.`,
        400,
        'BAD_REQUEST',
      );
    }

    await recruitmentExtendedRepository.updateOffer(tenantId, companyId, id, {
      status: 'accepted',
      acceptedDate: new Date().toISOString().slice(0, 10),
      updatedBy: actor.userId ?? null,
    });

    return this.getOfferById(tenantId, companyId, id);
  }

  async declineOffer(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const { reason } = validateDeclineOffer(body);
    await this.getOfferById(tenantId, companyId, id);

    await recruitmentExtendedRepository.updateOffer(tenantId, companyId, id, {
      status: 'declined',
      declinedReason: reason ?? null,
      updatedBy: actor.userId ?? null,
    });

    return this.getOfferById(tenantId, companyId, id);
  }

  // ---------------------------------------------------------------------------
  // Assessments
  // ---------------------------------------------------------------------------

  async listAssessments(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown>,
  ): Promise<AssessmentWithCandidate[]> {
    return recruitmentExtendedRepository.listAssessments(tenantId, companyId, {
      status: typeof query.status === 'string' ? query.status : undefined,
      type: typeof query.type === 'string' ? query.type : undefined,
      jobRequisitionId:
        typeof query.jobRequisitionId === 'string' ? query.jobRequisitionId : undefined,
      search: typeof query.search === 'string' ? query.search : undefined,
    });
  }

  async getAssessmentById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<AssessmentWithCandidate> {
    const item = await recruitmentExtendedRepository.getAssessmentById(tenantId, companyId, id);
    if (!item) throw new NotFoundError('Assessment not found');
    return item;
  }

  async assignAssessment(
    tenantId: string,
    companyId: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<AssessmentWithCandidate> {
    const input = validateCreateAssessment(body);
    const candidate = await recruitmentRepository.getCandidateById(tenantId, input.candidateId);
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    const id = generateSurrogateId('asmt');
    const assignedDate = new Date().toISOString().slice(0, 10);

    await recruitmentExtendedRepository.createAssessment({
      id,
      tenantId,
      companyId,
      applicationId: input.applicationId ?? null,
      candidateId: input.candidateId,
      jobRequisitionId: input.jobRequisitionId ?? null,
      title: input.title,
      type: input.type,
      status: 'assigned',
      platform: input.platform,
      testLink: input.testLink ?? null,
      instructions: input.instructions ?? null,
      assignedDate,
      dueDate: input.dueDate,
      evaluatorName: input.evaluatorName ?? null,
      evaluatorRole: input.evaluatorRole ?? null,
      maxScore: input.maxScore,
      createdBy: actor.userId ?? null,
      updatedBy: actor.userId ?? null,
    });

    const created = await recruitmentExtendedRepository.getAssessmentById(tenantId, companyId, id);
    if (!created) throw new AppError('Failed to assign assessment', 500, 'INTERNAL_ERROR');
    return created;
  }

  async submitAssessment(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<AssessmentWithCandidate> {
    const input = validateSubmitAssessment(body);
    await this.getAssessmentById(tenantId, companyId, id);

    await recruitmentExtendedRepository.updateAssessment(tenantId, companyId, id, {
      status: 'submitted',
      submittedDate: new Date().toISOString().slice(0, 10),
      submissionUrl: input.submissionUrl ?? null,
      submissionNotes: input.submissionNotes ?? null,
      updatedBy: actor.userId ?? null,
    });

    return this.getAssessmentById(tenantId, companyId, id);
  }

  async gradeAssessment(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<AssessmentWithCandidate> {
    const input = validateGradeAssessment(body);
    const existing = await this.getAssessmentById(tenantId, companyId, id);

    if (input.score > existing.maxScore) {
      throw new AppError(
        `Score (${input.score}) cannot exceed maxScore (${existing.maxScore}).`,
        400,
        'BAD_REQUEST',
      );
    }

    await recruitmentExtendedRepository.updateAssessment(tenantId, companyId, id, {
      status: 'evaluated',
      score: input.score,
      decision: input.decision,
      criteriaScores: input.criteriaScores ?? existing.criteriaScores ?? null,
      evaluatorFeedback: input.feedback ?? null,
      evaluatedDate: new Date().toISOString().slice(0, 10),
      updatedBy: actor.userId ?? null,
    });

    return this.getAssessmentById(tenantId, companyId, id);
  }

  // ---------------------------------------------------------------------------
  // Talent Pool
  // ---------------------------------------------------------------------------

  async listTalentPool(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown>,
  ): Promise<RecruitmentTalentPoolRecord[]> {
    return recruitmentExtendedRepository.listTalentPool(tenantId, companyId, {
      status: typeof query.status === 'string' ? query.status : undefined,
      source: typeof query.source === 'string' ? query.source : undefined,
      skill: typeof query.skill === 'string' ? query.skill : undefined,
      search: typeof query.search === 'string' ? query.search : undefined,
    });
  }

  async getTalentPoolById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<RecruitmentTalentPoolRecord> {
    const profile = await recruitmentExtendedRepository.getTalentPoolById(tenantId, companyId, id);
    if (!profile) throw new NotFoundError('Talent profile not found');
    return profile;
  }

  async createTalentProfile(
    tenantId: string,
    companyId: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentTalentPoolRecord> {
    const input = validateCreateTalentPool(body);
    const count = await recruitmentExtendedRepository.countTalentPool(tenantId, companyId);
    const year = new Date().getFullYear();
    const talentNumber = `TAL-${year}-${String(count + 1).padStart(3, '0')}`;
    const id = generateSurrogateId('tal');
    const today = new Date().toISOString().slice(0, 10);

    await recruitmentExtendedRepository.createTalentProfile({
      id,
      tenantId,
      companyId,
      talentNumber,
      candidateId: input.candidateId ?? null,
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      currentTitle: input.currentTitle ?? null,
      currentCompany: input.currentCompany ?? null,
      location: input.location ?? null,
      experienceYears: input.experienceYears,
      source: input.source,
      status: 'available',
      primaryRole: input.primaryRole,
      skills: input.skills,
      tags: input.tags,
      consentStatus: 'active_consent',
      consentGrantedDate: today,
      consentExpiryDate: input.consentExpiryDate,
      consentSource: input.consentSource ?? 'Candidate Portal',
      engagementHistory: [],
      notes: input.notes ?? null,
      createdBy: actor.userId ?? null,
      updatedBy: actor.userId ?? null,
    });

    return this.getTalentPoolById(tenantId, companyId, id);
  }

  async reEngageTalent(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentTalentPoolRecord> {
    const input = validateReEngageTalent(body);
    const profile = await this.getTalentPoolById(tenantId, companyId, id);

    const req = await recruitmentRepository.getRequisitionById(
      tenantId,
      companyId,
      input.targetJobId,
    );
    if (!req) {
      throw new NotFoundError('Target job requisition not found');
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const today = new Date().toISOString().slice(0, 10);
      const newTouchpoint = {
        id: generateSurrogateId('eng'),
        date: today,
        type: (input.outreachChannel === 'phone'
          ? 'call'
          : input.outreachChannel === 'linkedin'
            ? 'linkedin'
            : 'email') as 'email' | 'call' | 'linkedin',
        summary: `Re-engaged for ${req.jobTitle} (${input.fastTrackStage} stage). ${input.outreachMessage}`,
        contactedBy: actor.name ?? 'System',
      };

      await recruitmentExtendedRepository.updateTalentProfile(
        tenantId,
        companyId,
        id,
        {
          status: 're_engaged',
          engagementHistory: [newTouchpoint, ...profile.engagementHistory],
          updatedBy: actor.userId ?? null,
        },
        tx,
      );

      // If linked to a candidate (or matched by email), create application if none exists
      let candidateId = profile.candidateId;
      if (!candidateId) {
        const existingCand = await recruitmentRepository.getCandidateByEmail(
          tenantId,
          profile.email,
          tx,
        );
        if (existingCand) {
          candidateId = existingCand.id;
        }
      }

      if (candidateId) {
        // One application per (candidate, requisition): a rejected/withdrawn one is
        // explicitly reopened by this recruiter action instead of inserting a duplicate.
        const existingApp = await recruitmentExtendedRepository.findApplicationForRequisition(
          tenantId,
          companyId,
          candidateId,
          input.targetJobId,
          tx,
        );
        const stages = await recruitmentRepository.listStages(tenantId, companyId, tx);
        const targetStage = stages.find((s) => s.code === input.fastTrackStage) ?? stages[0];
        if (
          existingApp &&
          targetStage &&
          (existingApp.status === 'rejected' || existingApp.status === 'withdrawn')
        ) {
          await recruitmentRepository.updateApplication(
            tenantId,
            companyId,
            existingApp.id,
            {
              stage: targetStage.code,
              currentStageId: targetStage.id,
              status: 'active',
              rejectedAt: null,
              withdrawnAt: null,
              rejectionReason: null,
            },
            tx,
          );
          await recruitmentRepository.createActivity(
            {
              id: generateSurrogateId('act'),
              tenantId,
              companyId,
              applicationId: existingApp.id,
              candidateId,
              actorUserId: actor.userId ?? null,
              actorName: actor.name ?? 'System',
              type: 'stage_change',
              title: 'Re-engaged from Talent Pool',
              content: `Application reopened from ${existingApp.status} into ${targetStage.name}.`,
              metadata: { fromStatus: existingApp.status, toStage: targetStage.code },
            },
            tx,
          );
        } else if (!existingApp) {
          if (targetStage) {
            await recruitmentRepository.createApplication(
              {
                id: generateSurrogateId('app'),
                tenantId,
                companyId,
                candidateId,
                requisitionId: input.targetJobId,
                stage: targetStage.code,
                currentStageId: targetStage.id,
                status: 'active',
              },
              tx,
            );
          }
        }
      }
    });

    return this.getTalentPoolById(tenantId, companyId, id);
  }

  async addTouchpoint(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentTalentPoolRecord> {
    const input = validateAddTouchpoint(body);
    const profile = await this.getTalentPoolById(tenantId, companyId, id);

    const touchpoint = {
      id: generateSurrogateId('eng'),
      date: new Date().toISOString().slice(0, 10),
      type: input.type,
      summary: input.summary,
      contactedBy: actor.name ?? 'System',
    };

    await recruitmentExtendedRepository.updateTalentProfile(tenantId, companyId, id, {
      engagementHistory: [touchpoint, ...profile.engagementHistory],
      updatedBy: actor.userId ?? null,
    });

    return this.getTalentPoolById(tenantId, companyId, id);
  }

  async updateConsent(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentTalentPoolRecord> {
    const input = validateUpdateConsent(body);
    await this.getTalentPoolById(tenantId, companyId, id);

    await recruitmentExtendedRepository.updateTalentProfile(tenantId, companyId, id, {
      consentStatus: input.consentStatus,
      ...(input.consentExpiryDate ? { consentExpiryDate: input.consentExpiryDate } : {}),
      updatedBy: actor.userId ?? null,
    });

    return this.getTalentPoolById(tenantId, companyId, id);
  }

  // ---------------------------------------------------------------------------
  // Hiring Overview & Reports
  // ---------------------------------------------------------------------------

  async getOverview(
    tenantId: string,
    companyId: string,
    query: { departmentId?: string; from?: string; to?: string } = {},
  ) {
    const [data, settings] = await Promise.all([
      recruitmentExtendedRepository.fetchOverviewAndReportData(tenantId, companyId),
      this.getSettings(tenantId, companyId),
    ]);
    const deptNameById = new Map(data.departments.map((d) => [d.id, d.name]));
    const candById = new Map(data.candidates.map((c) => [c.id, c]));
    const empNameById = new Map(
      data.employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`.trim()]),
    );

    const filteredReqs = query.departmentId
      ? data.requisitions.filter((r) => r.departmentId === query.departmentId)
      : data.requisitions;
    const reqIds = new Set(filteredReqs.map((r) => r.id));
    const reqById = new Map(filteredReqs.map((r) => [r.id, r]));

    const filteredApps = query.departmentId
      ? data.applications.filter((a) => reqIds.has(a.requisitionId))
      : data.applications;
    const filteredAppIds = new Set(filteredApps.map((a) => a.id));

    const openReqs = filteredReqs.filter((r) => r.status === 'open');
    const totalPositions = openReqs.reduce((s, r) => s + r.openings, 0);
    const totalFilled = openReqs.reduce((s, r) => s + r.filledCount, 0);
    const activeCandidates = data.candidates.filter((c) => c.status === 'active');

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const fromDate = query.from || null;
    const toDate = query.to || null;

    const filteredInterviews = data.interviews.filter((i) => {
      if (query.departmentId && !filteredAppIds.has(i.applicationId)) return false;
      if (fromDate && i.scheduledDate < fromDate) return false;
      if (toDate && i.scheduledDate > toDate) return false;
      return true;
    });

    const todayInterviews = filteredInterviews
      .filter((i) => i.scheduledDate === todayStr && i.status !== 'cancelled')
      .map((i) => {
        const cand = candById.get(i.candidateId);
        return {
          id: i.id,
          candidateName: cand ? `${cand.firstName} ${cand.lastName}`.trim() : 'Candidate',
          roundName: i.roundName,
          startTime: i.startTime,
          endTime: i.endTime,
          interviewType: i.interviewType,
          status: i.status,
        };
      });

    const filteredOffers = query.departmentId
      ? data.offers.filter((o) => o.jobRequisitionId && reqIds.has(o.jobRequisitionId))
      : data.offers;

    const pendingOfferApprovals = filteredOffers.filter(
      (o) => o.status === 'pending_approval',
    ).length;
    const pendingOffers = filteredOffers.filter(
      (o) => o.status === 'pending_approval' || o.status === 'sent' || o.status === 'approved',
    ).length;
    const acceptedOffers = filteredOffers.filter((o) => o.status === 'accepted').length;
    const totalDecidedOffers = filteredOffers.filter(
      (o) => o.status === 'accepted' || o.status === 'declined',
    ).length;
    const offerAcceptanceRate =
      totalDecidedOffers > 0 ? Math.round((acceptedOffers / totalDecidedOffers) * 100) : 0;

    // Health & Attention alerts (driven by Recruitment Settings SLAs)
    const overduePositions = openReqs.filter((r) => {
      const daysOpen = Math.max(
        0,
        Math.round((now.getTime() - new Date(r.createdAt).getTime()) / (1000 * 60 * 60 * 24)),
      );
      return (
        (r.targetCloseDate && r.targetCloseDate < todayStr) ||
        daysOpen > settings.requisitionSlaDays
      );
    }).length;
    const feedbackSlaCutoffMs = now.getTime() - settings.interviewFeedbackSlaHours * 60 * 60 * 1000;
    const feedbackOverdue = data.interviews.filter(
      (i) =>
        (i.status === 'completed' &&
          i.feedbackStatus === 'pending' &&
          new Date(i.updatedAt).getTime() < feedbackSlaCutoffMs) ||
        (i.status === 'scheduled' && i.scheduledDate < todayStr),
    ).length;
    const inactivityCutoffMs = now.getTime() - settings.stageInactivityDays * 24 * 60 * 60 * 1000;
    const staleCandidates = filteredApps.filter(
      (a) => a.status === 'active' && new Date(a.updatedAt).getTime() < inactivityCutoffMs,
    ).length;

    // Funnel by stage with conversion %, drop-off %, avg days
    const stages =
      data.stages.length > 0
        ? data.stages
        : await recruitmentRepository.listStages(tenantId, companyId);
    const stageCounts = new Map<string, number>();
    const stageDaysSum = new Map<string, number>();
    for (const app of filteredApps) {
      if (app.currentStageId) {
        stageCounts.set(app.currentStageId, (stageCounts.get(app.currentStageId) ?? 0) + 1);
        const days = Math.max(
          1,
          Math.round((now.getTime() - new Date(app.updatedAt).getTime()) / (1000 * 60 * 60 * 24)),
        );
        stageDaysSum.set(app.currentStageId, (stageDaysSum.get(app.currentStageId) ?? 0) + days);
      }
    }
    const topStageCount =
      stages.length > 0 ? Math.max(1, stageCounts.get(stages[0]!.id) ?? filteredApps.length) : 1;
    let prevCount = topStageCount;
    const funnel = stages.map((st, idx) => {
      const count = stageCounts.get(st.id) ?? 0;
      const conversionPct =
        filteredApps.length > 0 ? Math.round((count / Math.max(1, filteredApps.length)) * 100) : 0;
      const dropOffPct =
        idx === 0 || prevCount === 0
          ? 0
          : Math.max(0, Math.round(((prevCount - count) / prevCount) * 100));
      prevCount = count > 0 ? count : prevCount;
      const avgDays = count > 0 ? Math.round((stageDaysSum.get(st.id) ?? 0) / count) : 0;
      return {
        stageId: st.id,
        code: st.code,
        name: st.name,
        count,
        conversionPct,
        dropOffPct,
        avgDays,
        stageType: st.stageType,
      };
    });

    // Active jobs spotlight with daysOpen & health status
    const appCountByReq = new Map<string, number>();
    for (const app of filteredApps) {
      appCountByReq.set(app.requisitionId, (appCountByReq.get(app.requisitionId) ?? 0) + 1);
    }
    const activeJobs = openReqs.slice(0, 6).map((r) => {
      const daysOpen = Math.max(
        0,
        Math.round((now.getTime() - new Date(r.createdAt).getTime()) / (1000 * 60 * 60 * 24)),
      );
      const isOverdue = Boolean(r.targetCloseDate && r.targetCloseDate < todayStr);
      const applicants = appCountByReq.get(r.id) ?? 0;
      const healthStatus: 'on_track' | 'at_risk' =
        isOverdue ||
        daysOpen > settings.requisitionSlaDays ||
        (applicants === 0 && daysOpen > Math.min(14, settings.requisitionSlaDays))
          ? 'at_risk'
          : 'on_track';
      return {
        id: r.id,
        jobCode: r.requisitionNumber,
        title: r.jobTitle,
        department: (r.departmentId && deptNameById.get(r.departmentId)) || 'General',
        location: r.locationName || 'Remote',
        openings: r.openings,
        filledCount: r.filledCount,
        applicants,
        daysOpen,
        recruiterName: (r.recruiterId && empNameById.get(r.recruiterId)) || 'TA Team',
        healthStatus,
        priority: r.priority,
      };
    });

    const recentActivities = data.activities.slice(0, 8).map((a) => {
      const cand = candById.get(a.candidateId);
      return {
        id: a.id,
        type: a.type,
        summary: a.content || a.title,
        candidateName: cand ? `${cand.firstName} ${cand.lastName}`.trim() : 'Candidate',
        actorName: a.actorName || 'System',
        createdAt: a.createdAt,
      };
    });

    const readyForHandoff = data.onboardings.filter(
      (o) => o.status === 'pending_review' || o.status === 'ready_for_confirmation',
    ).length;

    // 7-day KPI trend series
    const last7Days: string[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      last7Days.push(d.toISOString().slice(0, 10));
    }

    const formatShort = (iso: string) => {
      const dt = new Date(`${iso}T00:00:00`);
      return Number.isNaN(dt.getTime())
        ? iso.slice(5)
        : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };

    const trends = {
      openings: last7Days.map((day) => ({
        date: day,
        formattedDate: formatShort(day),
        value: filteredReqs.filter(
          (r) => r.status === 'open' && new Date(r.createdAt).toISOString().slice(0, 10) <= day,
        ).length,
      })),
      candidates: last7Days.map((day) => {
        const upToDay = data.candidates.filter(
          (c) => new Date(c.createdAt).toISOString().slice(0, 10) <= day,
        ).length;
        return {
          date: day,
          formattedDate: formatShort(day),
          value: upToDay,
        };
      }),
      interviews: last7Days.map((day) => ({
        date: day,
        formattedDate: formatShort(day),
        value: filteredInterviews.filter((i) => i.scheduledDate === day && i.status !== 'cancelled')
          .length,
      })),
      offersHandoffs: last7Days.map((day) => {
        const off = filteredOffers.filter(
          (o) =>
            new Date(o.createdAt).toISOString().slice(0, 10) <= day &&
            (o.status === 'pending_approval' || o.status === 'sent' || o.status === 'approved'),
        ).length;
        const hnd = data.onboardings.filter(
          (o) =>
            new Date(o.createdAt).toISOString().slice(0, 10) <= day &&
            (o.status === 'pending_review' || o.status === 'ready_for_confirmation'),
        ).length;
        return {
          date: day,
          formattedDate: formatShort(day),
          value: off + hnd,
        };
      }),
    };

    return {
      kpis: {
        openRequisitions: openReqs.length,
        totalOpenings: totalPositions,
        filledPositions: totalFilled,
        activeCandidates: activeCandidates.length,
        totalCandidates: data.candidates.length,
        interviewsToday: todayInterviews.length,
        pendingAssessments: data.assessments.filter(
          (a) => a.status === 'submitted' || a.status === 'under_review',
        ).length,
        pendingOffers,
        pendingOfferApprovals,
        offerAcceptanceRate,
        readyForHandoff,
        feedbackOverdue,
      },
      trends,
      healthAlerts: {
        overduePositions,
        feedbackOverdue,
        pendingOfferApprovals,
        staleCandidates,
      },
      departments: data.departments,
      funnel,
      todayInterviews,
      activeJobs,
      recentActivities,
      departmentCount: new Set(filteredReqs.map((r) => r.departmentId).filter(Boolean)).size,
      requisitionCount: reqById.size,
    };
  }

  async getReports(tenantId: string, companyId: string) {
    const data = await recruitmentExtendedRepository.fetchOverviewAndReportData(
      tenantId,
      companyId,
    );
    const deptNameById = new Map(data.departments.map((d) => [d.id, d.name]));

    // Stage Conversion Funnel
    const stageCounts = new Map<string, number>();
    for (const app of data.applications) {
      if (app.currentStageId) {
        stageCounts.set(app.currentStageId, (stageCounts.get(app.currentStageId) ?? 0) + 1);
      }
    }
    const totalApps = data.applications.length || 1;
    const stageFunnel = data.stages.map((st) => {
      const count = stageCounts.get(st.id) ?? 0;
      return {
        stage: st.name,
        code: st.code,
        count,
        conversionRate: Math.round((count / totalApps) * 100),
      };
    });

    // Source Effectiveness
    const sourceMap = new Map<
      string,
      { source: string; applicants: number; hired: number; interviews: number }
    >();
    const candSourceById = new Map<string, string>();
    const hiredCandidateIds = new Set(
      data.applications.filter((a) => a.status === 'hired').map((a) => a.candidateId),
    );
    for (const c of data.candidates) {
      const src = c.source || 'direct';
      candSourceById.set(c.id, src);
      const entry = sourceMap.get(src) ?? {
        source: src,
        applicants: 0,
        hired: 0,
        interviews: 0,
      };
      entry.applicants += 1;
      if (hiredCandidateIds.has(c.id)) entry.hired += 1;
      sourceMap.set(src, entry);
    }
    for (const iv of data.interviews) {
      const src = candSourceById.get(iv.candidateId) ?? 'direct';
      const entry = sourceMap.get(src);
      if (entry) entry.interviews += 1;
    }
    const sourceEffectiveness = Array.from(sourceMap.values()).map((s) => ({
      ...s,
      hireRate: s.applicants > 0 ? Math.round((s.hired / s.applicants) * 100) : 0,
    }));

    // Department Breakdown
    const deptMap = new Map<
      string,
      { department: string; openRoles: number; openings: number; filled: number }
    >();
    for (const r of data.requisitions) {
      const dept = (r.departmentId && deptNameById.get(r.departmentId)) || 'General';
      const entry = deptMap.get(dept) ?? {
        department: dept,
        openRoles: 0,
        openings: 0,
        filled: 0,
      };
      if (r.status === 'open') entry.openRoles += 1;
      entry.openings += r.openings;
      entry.filled += r.filledCount;
      deptMap.set(dept, entry);
    }

    // Recruiter Workload (grouped by recruiterId on requisitions)
    const recruiterMap = new Map<
      string,
      { recruiter: string; activeReqs: number; candidates: number; offersSent: number }
    >();
    const reqById = new Map(data.requisitions.map((r) => [r.id, r]));
    for (const r of data.requisitions) {
      const rec = r.recruiterId || 'Unassigned';
      const entry = recruiterMap.get(rec) ?? {
        recruiter: rec,
        activeReqs: 0,
        candidates: 0,
        offersSent: 0,
      };
      if (r.status === 'open') entry.activeReqs += 1;
      recruiterMap.set(rec, entry);
    }
    for (const app of data.applications) {
      const req = reqById.get(app.requisitionId);
      const rec = req?.recruiterId || 'Unassigned';
      const entry = recruiterMap.get(rec);
      if (entry) entry.candidates += 1;
    }
    for (const off of data.offers) {
      const req = off.jobRequisitionId ? reqById.get(off.jobRequisitionId) : undefined;
      const rec = req?.recruiterId || 'Unassigned';
      const entry = recruiterMap.get(rec);
      if (entry && (off.status === 'sent' || off.status === 'accepted')) {
        entry.offersSent += 1;
      }
    }

    const acceptedOffers = data.offers.filter((o) => o.status === 'accepted').length;
    const decidedOffers = data.offers.filter(
      (o) => o.status === 'accepted' || o.status === 'declined',
    ).length;

    return {
      summary: {
        totalRequisitions: data.requisitions.length,
        openRequisitions: data.requisitions.filter((r) => r.status === 'open').length,
        totalCandidates: data.candidates.length,
        totalApplications: data.applications.length,
        totalInterviews: data.interviews.length,
        totalAssessments: data.assessments.length,
        totalOffers: data.offers.length,
        offerAcceptanceRate:
          decidedOffers > 0 ? Math.round((acceptedOffers / decidedOffers) * 100) : 0,
        totalHired: hiredCandidateIds.size,
      },
      stageFunnel,
      sourceEffectiveness,
      departmentBreakdown: Array.from(deptMap.values()),
      recruiterWorkload: Array.from(recruiterMap.values()),
    };
  }

  // ---------------------------------------------------------------------------
  // Recruitment Settings & Stage Configuration
  // ---------------------------------------------------------------------------

  async getSettings(
    tenantId: string,
    companyId: string,
  ): Promise<RecruitmentSettingsRow & { companySlug?: string | null }> {
    let row = await recruitmentExtendedRepository.getSettings(tenantId, companyId);
    if (!row) {
      const id = generateSurrogateId('recset');
      await recruitmentExtendedRepository.insertSettings({
        id,
        tenantId,
        companyId,
      });
      row = await recruitmentExtendedRepository.getSettings(tenantId, companyId);
      if (!row) {
        throw new AppError('Failed to initialize recruitment settings', 500, 'INTERNAL_ERROR');
      }
    }
    const { companies } = await import('../../../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const [comp] = await getDb()
      .select({ slug: companies.slug })
      .from(companies)
      .where(eq(companies.id, companyId))
      .limit(1);
    return { ...row, companySlug: comp?.slug ?? null };
  }

  async updateSettings(
    tenantId: string,
    companyId: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentSettingsRow & { companySlug?: string | null }> {
    const input = validateUpdateRecruitmentSettings(body);
    await this.getSettings(tenantId, companyId);

    const { companySlug, ...settingsFields } = input;
    if (companySlug !== undefined) {
      const { companies } = await import('../../../../db/schema.js');
      const { and, eq, ne } = await import('drizzle-orm');
      const [conflict] = await getDb()
        .select({ id: companies.id })
        .from(companies)
        .where(and(eq(companies.slug, companySlug), ne(companies.id, companyId)))
        .limit(1);
      if (conflict) {
        throw new ConflictError(
          `Careers slug '${companySlug}' is already in use by another company`,
          'DUPLICATE_COMPANY_SLUG',
        );
      }
      await getDb().update(companies).set({ slug: companySlug }).where(eq(companies.id, companyId));
    }

    const patch: Record<string, unknown> = {
      updatedByUserId: actor.userId ?? null,
    };
    for (const [key, val] of Object.entries(settingsFields)) {
      if (val !== undefined) {
        patch[key] = val;
      }
    }
    await recruitmentExtendedRepository.updateSettings(tenantId, companyId, patch);
    return this.getSettings(tenantId, companyId);
  }

  async updateStage(
    tenantId: string,
    companyId: string,
    stageId: string,
    body: unknown,
  ): Promise<RecruitmentStage[]> {
    const patch = validateUpdateStage(body);
    const stages = await recruitmentRepository.listStages(tenantId, companyId);
    const target = stages.find((s) => s.id === stageId);
    if (!target) {
      throw new NotFoundError('Pipeline stage not found');
    }
    const updatePatch: {
      name?: string;
      orderIndex?: number;
      colorToken?: string;
      isActive?: boolean;
    } = {};
    if (patch.name !== undefined) updatePatch.name = patch.name;
    if (patch.orderIndex !== undefined) updatePatch.orderIndex = patch.orderIndex;
    if (patch.colorToken !== undefined) updatePatch.colorToken = patch.colorToken;
    if (patch.isActive !== undefined) {
      if (target.isSystem && !patch.isActive) {
        throw new AppError('System pipeline stages cannot be deactivated', 400, 'BAD_REQUEST');
      }
      updatePatch.isActive = patch.isActive;
    }
    if (Object.keys(updatePatch).length > 0) {
      await recruitmentExtendedRepository.updateStage(tenantId, companyId, stageId, updatePatch);
    }
    return recruitmentRepository.listStages(tenantId, companyId);
  }
}

export const recruitmentExtendedService = new RecruitmentExtendedService();
