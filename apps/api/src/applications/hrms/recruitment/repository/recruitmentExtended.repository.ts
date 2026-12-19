import { getDb } from '../../../../db/connection.js';
import {
  recruitmentOffers,
  recruitmentAssessments,
  recruitmentTalentPool,
  candidates,
  jobRequisitions,
  candidateApplications,
  recruitmentStages,
  recruitmentInterviews,
  recruitmentOnboardings,
  recruitmentActivities,
  departments,
  employees,
  recruitmentSettings,
  type RecruitmentOffer,
  type NewRecruitmentOffer,
  type RecruitmentAssessment,
  type NewRecruitmentAssessment,
  type RecruitmentTalentPoolRecord,
  type NewRecruitmentTalentPoolRecord,
  type RecruitmentSettingsRow,
  type NewRecruitmentSettingsRow,
} from '../../../../db/schema.js';
import { eq, and, desc, asc, type SQL } from 'drizzle-orm';
import type { DbExecutor } from './recruitment.repository.js';

export interface OfferWithCandidate extends RecruitmentOffer {
  candidateName: string;
  candidateEmail: string;
  candidateNumber: string;
  jobCode: string;
}

export interface AssessmentWithCandidate extends RecruitmentAssessment {
  candidateName: string;
  candidateEmail: string;
  candidateNumber: string;
  jobTitle: string;
  jobCode: string;
}

export class RecruitmentExtendedRepository {
  // ---------------------------------------------------------------------------
  // Offers
  // ---------------------------------------------------------------------------

  async listOffers(
    tenantId: string,
    companyId: string,
    filters: { status?: string; department?: string; search?: string } = {},
    dbOrTx: DbExecutor = getDb(),
  ): Promise<OfferWithCandidate[]> {
    const conditions: SQL[] = [
      eq(recruitmentOffers.tenantId, tenantId),
      eq(recruitmentOffers.companyId, companyId),
    ];
    if (filters.status) {
      conditions.push(eq(recruitmentOffers.status, filters.status as RecruitmentOffer['status']));
    }
    if (filters.department) {
      conditions.push(eq(recruitmentOffers.department, filters.department));
    }

    const rows = await dbOrTx
      .select({
        offer: recruitmentOffers,
        candidateFirstName: candidates.firstName,
        candidateLastName: candidates.lastName,
        candidateEmail: candidates.email,
        candidateNumber: candidates.candidateNumber,
        jobCode: jobRequisitions.requisitionNumber,
      })
      .from(recruitmentOffers)
      .leftJoin(candidates, eq(recruitmentOffers.candidateId, candidates.id))
      .leftJoin(jobRequisitions, eq(recruitmentOffers.jobRequisitionId, jobRequisitions.id))
      .where(and(...conditions))
      .orderBy(desc(recruitmentOffers.createdAt));

    let items: OfferWithCandidate[] = rows.map((r) => ({
      ...r.offer,
      candidateName:
        `${r.candidateFirstName ?? ''} ${r.candidateLastName ?? ''}`.trim() || 'Candidate',
      candidateEmail: r.candidateEmail ?? '',
      candidateNumber: r.candidateNumber ?? '',
      jobCode: r.jobCode ?? '',
    }));

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (o) =>
          o.candidateName.toLowerCase().includes(q) ||
          o.offerNumber.toLowerCase().includes(q) ||
          o.jobTitle.toLowerCase().includes(q),
      );
    }

    return items;
  }

  async getOfferById(
    tenantId: string,
    companyId: string,
    id: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<OfferWithCandidate | null> {
    const rows = await dbOrTx
      .select({
        offer: recruitmentOffers,
        candidateFirstName: candidates.firstName,
        candidateLastName: candidates.lastName,
        candidateEmail: candidates.email,
        candidateNumber: candidates.candidateNumber,
        jobCode: jobRequisitions.requisitionNumber,
      })
      .from(recruitmentOffers)
      .leftJoin(candidates, eq(recruitmentOffers.candidateId, candidates.id))
      .leftJoin(jobRequisitions, eq(recruitmentOffers.jobRequisitionId, jobRequisitions.id))
      .where(
        and(
          eq(recruitmentOffers.tenantId, tenantId),
          eq(recruitmentOffers.companyId, companyId),
          eq(recruitmentOffers.id, id),
        ),
      )
      .limit(1);

    const r = rows[0];
    if (!r) return null;
    return {
      ...r.offer,
      candidateName:
        `${r.candidateFirstName ?? ''} ${r.candidateLastName ?? ''}`.trim() || 'Candidate',
      candidateEmail: r.candidateEmail ?? '',
      candidateNumber: r.candidateNumber ?? '',
      jobCode: r.jobCode ?? '',
    };
  }

  async countOffers(
    tenantId: string,
    companyId: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<number> {
    const rows = await dbOrTx
      .select({ id: recruitmentOffers.id })
      .from(recruitmentOffers)
      .where(
        and(eq(recruitmentOffers.tenantId, tenantId), eq(recruitmentOffers.companyId, companyId)),
      );
    return rows.length;
  }

  async createOffer(data: NewRecruitmentOffer, dbOrTx: DbExecutor = getDb()): Promise<void> {
    await dbOrTx.insert(recruitmentOffers).values(data);
  }

  /**
   * Compare-and-set transition: applies `patch` only while the offer is still in
   * `expectedStatus`. Returns false when a concurrent request already moved it.
   */
  async updateOfferIfStatus(
    tenantId: string,
    companyId: string,
    id: string,
    expectedStatus: RecruitmentOffer['status'],
    patch: Partial<NewRecruitmentOffer>,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<boolean> {
    const [result] = (await dbOrTx
      .update(recruitmentOffers)
      .set(patch)
      .where(
        and(
          eq(recruitmentOffers.tenantId, tenantId),
          eq(recruitmentOffers.companyId, companyId),
          eq(recruitmentOffers.id, id),
          eq(recruitmentOffers.status, expectedStatus),
        ),
      )) as unknown as [{ affectedRows?: number }];
    return Number(result?.affectedRows ?? 0) > 0;
  }

  async updateOffer(
    tenantId: string,
    companyId: string,
    id: string,
    patch: Partial<NewRecruitmentOffer>,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx
      .update(recruitmentOffers)
      .set(patch)
      .where(
        and(
          eq(recruitmentOffers.tenantId, tenantId),
          eq(recruitmentOffers.companyId, companyId),
          eq(recruitmentOffers.id, id),
        ),
      );
  }

  // ---------------------------------------------------------------------------
  // Assessments
  // ---------------------------------------------------------------------------

  async listAssessments(
    tenantId: string,
    companyId: string,
    filters: { status?: string; type?: string; jobRequisitionId?: string; search?: string } = {},
    dbOrTx: DbExecutor = getDb(),
  ): Promise<AssessmentWithCandidate[]> {
    const conditions: SQL[] = [
      eq(recruitmentAssessments.tenantId, tenantId),
      eq(recruitmentAssessments.companyId, companyId),
    ];
    if (filters.status) {
      conditions.push(
        eq(recruitmentAssessments.status, filters.status as RecruitmentAssessment['status']),
      );
    }
    if (filters.type) {
      conditions.push(
        eq(recruitmentAssessments.type, filters.type as RecruitmentAssessment['type']),
      );
    }
    if (filters.jobRequisitionId) {
      conditions.push(eq(recruitmentAssessments.jobRequisitionId, filters.jobRequisitionId));
    }

    const rows = await dbOrTx
      .select({
        assessment: recruitmentAssessments,
        candidateFirstName: candidates.firstName,
        candidateLastName: candidates.lastName,
        candidateEmail: candidates.email,
        candidateNumber: candidates.candidateNumber,
        jobTitle: jobRequisitions.jobTitle,
        jobCode: jobRequisitions.requisitionNumber,
      })
      .from(recruitmentAssessments)
      .leftJoin(candidates, eq(recruitmentAssessments.candidateId, candidates.id))
      .leftJoin(jobRequisitions, eq(recruitmentAssessments.jobRequisitionId, jobRequisitions.id))
      .where(and(...conditions))
      .orderBy(desc(recruitmentAssessments.createdAt));

    let items: AssessmentWithCandidate[] = rows.map((r) => ({
      ...r.assessment,
      candidateName:
        `${r.candidateFirstName ?? ''} ${r.candidateLastName ?? ''}`.trim() || 'Candidate',
      candidateEmail: r.candidateEmail ?? '',
      candidateNumber: r.candidateNumber ?? '',
      jobTitle: r.jobTitle ?? 'Open Role',
      jobCode: r.jobCode ?? '',
    }));

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (a) =>
          a.candidateName.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.platform.toLowerCase().includes(q) ||
          (a.evaluatorName ?? '').toLowerCase().includes(q),
      );
    }

    return items;
  }

  async getAssessmentById(
    tenantId: string,
    companyId: string,
    id: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<AssessmentWithCandidate | null> {
    const rows = await dbOrTx
      .select({
        assessment: recruitmentAssessments,
        candidateFirstName: candidates.firstName,
        candidateLastName: candidates.lastName,
        candidateEmail: candidates.email,
        candidateNumber: candidates.candidateNumber,
        jobTitle: jobRequisitions.jobTitle,
        jobCode: jobRequisitions.requisitionNumber,
      })
      .from(recruitmentAssessments)
      .leftJoin(candidates, eq(recruitmentAssessments.candidateId, candidates.id))
      .leftJoin(jobRequisitions, eq(recruitmentAssessments.jobRequisitionId, jobRequisitions.id))
      .where(
        and(
          eq(recruitmentAssessments.tenantId, tenantId),
          eq(recruitmentAssessments.companyId, companyId),
          eq(recruitmentAssessments.id, id),
        ),
      )
      .limit(1);

    const r = rows[0];
    if (!r) return null;
    return {
      ...r.assessment,
      candidateName:
        `${r.candidateFirstName ?? ''} ${r.candidateLastName ?? ''}`.trim() || 'Candidate',
      candidateEmail: r.candidateEmail ?? '',
      candidateNumber: r.candidateNumber ?? '',
      jobTitle: r.jobTitle ?? 'Open Role',
      jobCode: r.jobCode ?? '',
    };
  }

  async createAssessment(
    data: NewRecruitmentAssessment,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx.insert(recruitmentAssessments).values(data);
  }

  async updateAssessment(
    tenantId: string,
    companyId: string,
    id: string,
    patch: Partial<NewRecruitmentAssessment>,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx
      .update(recruitmentAssessments)
      .set(patch)
      .where(
        and(
          eq(recruitmentAssessments.tenantId, tenantId),
          eq(recruitmentAssessments.companyId, companyId),
          eq(recruitmentAssessments.id, id),
        ),
      );
  }

  // ---------------------------------------------------------------------------
  // Talent Pool
  // ---------------------------------------------------------------------------

  async listTalentPool(
    tenantId: string,
    companyId: string,
    filters: { status?: string; source?: string; skill?: string; search?: string } = {},
    dbOrTx: DbExecutor = getDb(),
  ): Promise<RecruitmentTalentPoolRecord[]> {
    const conditions: SQL[] = [
      eq(recruitmentTalentPool.tenantId, tenantId),
      eq(recruitmentTalentPool.companyId, companyId),
    ];
    if (filters.status) {
      conditions.push(
        eq(recruitmentTalentPool.status, filters.status as RecruitmentTalentPoolRecord['status']),
      );
    }
    if (filters.source) {
      conditions.push(
        eq(recruitmentTalentPool.source, filters.source as RecruitmentTalentPoolRecord['source']),
      );
    }

    let items = await dbOrTx
      .select()
      .from(recruitmentTalentPool)
      .where(and(...conditions))
      .orderBy(desc(recruitmentTalentPool.createdAt));

    if (filters.skill && filters.skill !== 'all') {
      const sk = filters.skill.toLowerCase();
      items = items.filter((t) => t.skills.some((s) => s.toLowerCase() === sk));
    }

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (t) =>
          t.fullName.toLowerCase().includes(q) ||
          (t.currentCompany ?? '').toLowerCase().includes(q) ||
          t.primaryRole.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q)),
      );
    }

    return items;
  }

  async getTalentPoolById(
    tenantId: string,
    companyId: string,
    id: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<RecruitmentTalentPoolRecord | null> {
    const rows = await dbOrTx
      .select()
      .from(recruitmentTalentPool)
      .where(
        and(
          eq(recruitmentTalentPool.tenantId, tenantId),
          eq(recruitmentTalentPool.companyId, companyId),
          eq(recruitmentTalentPool.id, id),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async countTalentPool(
    tenantId: string,
    companyId: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<number> {
    const rows = await dbOrTx
      .select({ id: recruitmentTalentPool.id })
      .from(recruitmentTalentPool)
      .where(
        and(
          eq(recruitmentTalentPool.tenantId, tenantId),
          eq(recruitmentTalentPool.companyId, companyId),
        ),
      );
    return rows.length;
  }

  async createTalentProfile(
    data: NewRecruitmentTalentPoolRecord,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx.insert(recruitmentTalentPool).values(data);
  }

  async updateTalentProfile(
    tenantId: string,
    companyId: string,
    id: string,
    patch: Partial<NewRecruitmentTalentPoolRecord>,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx
      .update(recruitmentTalentPool)
      .set(patch)
      .where(
        and(
          eq(recruitmentTalentPool.tenantId, tenantId),
          eq(recruitmentTalentPool.companyId, companyId),
          eq(recruitmentTalentPool.id, id),
        ),
      );
  }

  /** Any application (any status) for a candidate + requisition; unique per (candidate, requisition). */
  async findApplicationForRequisition(
    tenantId: string,
    companyId: string,
    candidateId: string,
    requisitionId: string,
    dbOrTx: DbExecutor = getDb(),
  ) {
    const rows = await dbOrTx
      .select({ id: candidateApplications.id, status: candidateApplications.status })
      .from(candidateApplications)
      .where(
        and(
          eq(candidateApplications.tenantId, tenantId),
          eq(candidateApplications.companyId, companyId),
          eq(candidateApplications.candidateId, candidateId),
          eq(candidateApplications.requisitionId, requisitionId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findActiveApplication(
    tenantId: string,
    companyId: string,
    candidateId: string,
    requisitionId: string,
    dbOrTx: DbExecutor = getDb(),
  ) {
    const rows = await dbOrTx
      .select({ id: candidateApplications.id })
      .from(candidateApplications)
      .where(
        and(
          eq(candidateApplications.tenantId, tenantId),
          eq(candidateApplications.companyId, companyId),
          eq(candidateApplications.candidateId, candidateId),
          eq(candidateApplications.requisitionId, requisitionId),
          eq(candidateApplications.status, 'active'),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  // ---------------------------------------------------------------------------
  // Overview & Reports Aggregation Queries (Tenant + Company Scoped)
  // ---------------------------------------------------------------------------

  async fetchOverviewAndReportData(
    tenantId: string,
    companyId: string,
    dbOrTx: DbExecutor = getDb(),
  ) {
    const [
      requisitions,
      allCandidates,
      applications,
      stages,
      interviews,
      assessments,
      offers,
      onboardings,
      activities,
      depts,
      emps,
    ] = await Promise.all([
      dbOrTx
        .select({
          id: jobRequisitions.id,
          requisitionNumber: jobRequisitions.requisitionNumber,
          jobTitle: jobRequisitions.jobTitle,
          departmentId: jobRequisitions.departmentId,
          locationName: jobRequisitions.locationName,
          recruiterId: jobRequisitions.recruiterId,
          openings: jobRequisitions.openings,
          filledCount: jobRequisitions.filledCount,
          status: jobRequisitions.status,
          priority: jobRequisitions.priority,
          targetCloseDate: jobRequisitions.targetCloseDate,
          createdAt: jobRequisitions.createdAt,
        })
        .from(jobRequisitions)
        .where(
          and(eq(jobRequisitions.tenantId, tenantId), eq(jobRequisitions.companyId, companyId)),
        )
        .orderBy(desc(jobRequisitions.createdAt)),
      dbOrTx
        .select({
          id: candidates.id,
          firstName: candidates.firstName,
          lastName: candidates.lastName,
          source: candidates.source,
          status: candidates.status,
          createdAt: candidates.createdAt,
        })
        .from(candidates)
        .where(and(eq(candidates.tenantId, tenantId), eq(candidates.companyId, companyId))),
      dbOrTx
        .select({
          id: candidateApplications.id,
          requisitionId: candidateApplications.requisitionId,
          candidateId: candidateApplications.candidateId,
          currentStageId: candidateApplications.currentStageId,
          status: candidateApplications.status,
          updatedAt: candidateApplications.updatedAt,
        })
        .from(candidateApplications)
        .where(
          and(
            eq(candidateApplications.tenantId, tenantId),
            eq(candidateApplications.companyId, companyId),
          ),
        ),
      dbOrTx
        .select()
        .from(recruitmentStages)
        .where(
          and(eq(recruitmentStages.tenantId, tenantId), eq(recruitmentStages.companyId, companyId)),
        )
        .orderBy(asc(recruitmentStages.stageOrder)),
      dbOrTx
        .select({
          id: recruitmentInterviews.id,
          applicationId: recruitmentInterviews.applicationId,
          candidateId: recruitmentInterviews.candidateId,
          roundName: recruitmentInterviews.roundName,
          scheduledDate: recruitmentInterviews.scheduledDate,
          startTime: recruitmentInterviews.startTime,
          endTime: recruitmentInterviews.endTime,
          interviewType: recruitmentInterviews.interviewType,
          status: recruitmentInterviews.status,
          feedbackStatus: recruitmentInterviews.feedbackStatus,
          updatedAt: recruitmentInterviews.updatedAt,
        })
        .from(recruitmentInterviews)
        .where(
          and(
            eq(recruitmentInterviews.tenantId, tenantId),
            eq(recruitmentInterviews.companyId, companyId),
          ),
        )
        .orderBy(desc(recruitmentInterviews.scheduledDate)),
      dbOrTx
        .select({
          id: recruitmentAssessments.id,
          status: recruitmentAssessments.status,
        })
        .from(recruitmentAssessments)
        .where(
          and(
            eq(recruitmentAssessments.tenantId, tenantId),
            eq(recruitmentAssessments.companyId, companyId),
          ),
        ),
      dbOrTx
        .select({
          id: recruitmentOffers.id,
          jobRequisitionId: recruitmentOffers.jobRequisitionId,
          status: recruitmentOffers.status,
          createdAt: recruitmentOffers.createdAt,
        })
        .from(recruitmentOffers)
        .where(
          and(eq(recruitmentOffers.tenantId, tenantId), eq(recruitmentOffers.companyId, companyId)),
        ),
      dbOrTx
        .select({
          id: recruitmentOnboardings.id,
          status: recruitmentOnboardings.status,
          createdAt: recruitmentOnboardings.createdAt,
        })
        .from(recruitmentOnboardings)
        .where(
          and(
            eq(recruitmentOnboardings.tenantId, tenantId),
            eq(recruitmentOnboardings.companyId, companyId),
          ),
        ),
      dbOrTx
        .select({
          id: recruitmentActivities.id,
          candidateId: recruitmentActivities.candidateId,
          type: recruitmentActivities.type,
          title: recruitmentActivities.title,
          content: recruitmentActivities.content,
          actorName: recruitmentActivities.actorName,
          createdAt: recruitmentActivities.createdAt,
        })
        .from(recruitmentActivities)
        .where(
          and(
            eq(recruitmentActivities.tenantId, tenantId),
            eq(recruitmentActivities.companyId, companyId),
          ),
        )
        .orderBy(desc(recruitmentActivities.createdAt))
        .limit(20),
      dbOrTx
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(and(eq(departments.tenantId, tenantId), eq(departments.companyId, companyId))),
      dbOrTx
        .select({
          id: employees.id,
          firstName: employees.firstName,
          lastName: employees.lastName,
        })
        .from(employees)
        .where(and(eq(employees.tenantId, tenantId), eq(employees.companyId, companyId))),
    ]);

    return {
      requisitions,
      candidates: allCandidates,
      applications,
      stages,
      interviews,
      assessments,
      offers,
      onboardings,
      activities,
      departments: depts,
      employees: emps,
    };
  }

  // ---------------------------------------------------------------------------
  // Recruitment Settings & Stage Configuration
  // ---------------------------------------------------------------------------

  async getSettings(
    tenantId: string,
    companyId: string,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<RecruitmentSettingsRow | null> {
    const rows = await dbOrTx
      .select()
      .from(recruitmentSettings)
      .where(
        and(
          eq(recruitmentSettings.tenantId, tenantId),
          eq(recruitmentSettings.companyId, companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async insertSettings(
    data: NewRecruitmentSettingsRow,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx.insert(recruitmentSettings).values(data);
  }

  async updateSettings(
    tenantId: string,
    companyId: string,
    patch: Partial<NewRecruitmentSettingsRow>,
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx
      .update(recruitmentSettings)
      .set(patch)
      .where(
        and(
          eq(recruitmentSettings.tenantId, tenantId),
          eq(recruitmentSettings.companyId, companyId),
        ),
      );
  }

  async updateStage(
    tenantId: string,
    companyId: string,
    stageId: string,
    patch: { name?: string; stageOrder?: number; badgeVariant?: string },
    dbOrTx: DbExecutor = getDb(),
  ): Promise<void> {
    await dbOrTx
      .update(recruitmentStages)
      .set(patch)
      .where(
        and(
          eq(recruitmentStages.tenantId, tenantId),
          eq(recruitmentStages.companyId, companyId),
          eq(recruitmentStages.id, stageId),
        ),
      );
  }
}

export const recruitmentExtendedRepository = new RecruitmentExtendedRepository();
