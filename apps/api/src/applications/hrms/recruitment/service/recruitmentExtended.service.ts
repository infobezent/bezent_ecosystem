import { getDb } from '../../../../db/connection.js';
import { AppError, NotFoundError } from '../../../../app/errors/AppError.js';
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
} from '../validation/recruitmentExtended.schema.js';
import type { RecruitmentActorContext } from '../types/recruitment.types.js';
import type { RecruitmentTalentPoolRecord } from '../../../../db/schema.js';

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

    const existingCount = await recruitmentExtendedRepository.countOffers(tenantId, companyId);
    const year = new Date().getFullYear();
    const offerNumber = `OFF-${year}-${String(existingCount + 1).padStart(3, '0')}`;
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
      approvalChain: defaultChain,
      status: 'pending_approval',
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
        const existingApp = await recruitmentExtendedRepository.findActiveApplication(
          tenantId,
          companyId,
          candidateId,
          input.targetJobId,
          tx,
        );
        if (!existingApp) {
          const stages = await recruitmentRepository.listStages(tenantId, companyId, tx);
          const targetStage = stages.find((s) => s.code === input.fastTrackStage) ?? stages[0];
          if (targetStage) {
            await recruitmentRepository.createApplication(
              {
                id: generateSurrogateId('app'),
                tenantId,
                companyId,
                candidateId,
                requisitionId: input.targetJobId,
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

  async getOverview(tenantId: string, companyId: string) {
    const data = await recruitmentExtendedRepository.fetchOverviewAndReportData(
      tenantId,
      companyId,
    );
    const deptNameById = new Map(data.departments.map((d) => [d.id, d.name]));
    const candById = new Map(data.candidates.map((c) => [c.id, c]));
    const reqById = new Map(data.requisitions.map((r) => [r.id, r]));

    const openReqs = data.requisitions.filter((r) => r.status === 'open');
    const totalPositions = openReqs.reduce((s, r) => s + r.openings, 0);
    const totalFilled = openReqs.reduce((s, r) => s + r.filledCount, 0);
    const activeCandidates = data.candidates.filter((c) => c.status === 'active');
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayInterviews = data.interviews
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

    const pendingOffers = data.offers.filter(
      (o) => o.status === 'pending_approval' || o.status === 'sent' || o.status === 'approved',
    ).length;
    const acceptedOffers = data.offers.filter((o) => o.status === 'accepted').length;
    const totalDecidedOffers = data.offers.filter(
      (o) => o.status === 'accepted' || o.status === 'declined',
    ).length;
    const offerAcceptanceRate =
      totalDecidedOffers > 0 ? Math.round((acceptedOffers / totalDecidedOffers) * 100) : 0;

    // Funnel by stage
    const stageCounts = new Map<string, number>();
    for (const app of data.applications) {
      if (app.currentStageId) {
        stageCounts.set(app.currentStageId, (stageCounts.get(app.currentStageId) ?? 0) + 1);
      }
    }
    const funnel = data.stages.map((st) => ({
      stageId: st.id,
      code: st.code,
      name: st.name,
      count: stageCounts.get(st.id) ?? 0,
      stageType: st.stageType,
    }));

    // Active jobs spotlight
    const appCountByReq = new Map<string, number>();
    for (const app of data.applications) {
      appCountByReq.set(app.requisitionId, (appCountByReq.get(app.requisitionId) ?? 0) + 1);
    }
    const activeJobs = openReqs.slice(0, 6).map((r) => ({
      id: r.id,
      jobCode: r.requisitionNumber,
      title: r.jobTitle,
      department: (r.departmentId && deptNameById.get(r.departmentId)) || 'General',
      location: r.locationName || 'Remote',
      openings: r.openings,
      filledCount: r.filledCount,
      applicants: appCountByReq.get(r.id) ?? 0,
      priority: r.priority,
    }));

    const recentActivities = data.activities.slice(0, 10).map((a) => {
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
        offerAcceptanceRate,
        readyForHandoff: data.onboardings.filter(
          (o) => o.status === 'pending_review' || o.status === 'ready_for_confirmation',
        ).length,
      },
      funnel,
      todayInterviews,
      activeJobs,
      recentActivities,
      departmentCount: new Set(data.requisitions.map((r) => r.departmentId).filter(Boolean)).size,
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
}

export const recruitmentExtendedService = new RecruitmentExtendedService();
