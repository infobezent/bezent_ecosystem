import { and, eq, ne } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { companies } from '../../../../db/schema.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../../app/errors/AppError.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { AuditService, auditService } from '../../../../platform/audit/service/audit.service.js';
import { isDuplicateKeyError } from './candidateNormalization.js';
import {
  HiringNotificationService,
  hiringNotificationService,
} from './hiringNotifications.service.js';
import { recruitmentOnboardingService } from './recruitmentOnboarding.service.js';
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
  NewRecruitmentOffer,
  RecruitmentOffer,
  RecruitmentTalentPoolRecord,
  RecruitmentSettingsRow,
  RecruitmentStage,
} from '../../../../db/schema.js';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const OFFER_STATUS_LABEL: Partial<Record<RecruitmentOffer['status'], string>> = {
  pending_approval: 'waiting for approval',
  approved: 'approved and ready to send',
  draft: 'returned to draft by an approver',
  sent: 'sent to the candidate',
  accepted: 'accepted',
  declined: 'declined',
  expired: 'expired',
};

/**
 * Two sequential approval steps. The labels describe the review each step stands
 * for; who may act is decided by the `hrms.recruitment.offers_approve` permission
 * plus separation of duties, never by a role name.
 */
function buildOfferApprovalChain(): RecruitmentOffer['approvalChain'] {
  return [
    {
      id: generateSurrogateId('step'),
      approverName: 'Hiring Manager',
      approverRole: 'Hiring Manager',
      status: 'pending',
    },
    {
      id: generateSurrogateId('step'),
      approverName: 'HR & Compensation Lead',
      approverRole: 'HR Director',
      status: 'pending',
    },
  ];
}

export class RecruitmentExtendedService {
  constructor(
    private readonly audit: AuditService = auditService,
    private readonly notifier: HiringNotificationService = hiringNotificationService,
  ) {}

  /**
   * Offer status notices when the company has them on: in-app to the requisition's
   * recruiter and hiring manager; the candidate is emailed when the offer is sent.
   * Never throws: the offer change stands.
   */
  private async notifyOfferStatus(
    tenantId: string,
    companyId: string,
    offer: OfferWithCandidate,
  ): Promise<void> {
    try {
      const label = OFFER_STATUS_LABEL[offer.status];
      if (!label) return;
      const settings = await this.getSettings(tenantId, companyId);
      if (!settings.notifyOnOfferStatusChange) return;
      const requisition = offer.jobRequisitionId
        ? await recruitmentRepository.getRequisitionById(
            tenantId,
            companyId,
            offer.jobRequisitionId,
          )
        : null;
      await this.notifier.notifyEmployees(
        tenantId,
        companyId,
        [requisition?.recruiterId, requisition?.hiringManagerId],
        {
          title: `Offer ${offer.offerNumber}: ${offer.status.replace('_', ' ')}`,
          message: `The offer for ${offer.candidateName} (${offer.jobTitle}) is ${label}.`,
          type: offer.status === 'declined' || offer.status === 'expired' ? 'warning' : 'info',
        },
      );
      if (offer.status === 'sent') {
        await this.notifier.email(
          offer.candidateEmail,
          `Your offer for ${offer.jobTitle}`,
          `Hello ${offer.candidateName},\n\nWe are pleased to offer you the position of ${offer.jobTitle}. Your recruiter will share the offer letter with the full details.\n\nPlease respond by ${offer.expiryDate}.`,
        );
      }
    } catch (err) {
      const code = (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
      console.warn(`[hiring-notify] offer notice skipped (${code ?? 'unknown'})`);
    }
  }

  /** Reads the offer back after a change and sends its status notices. */
  private async offerAfterChange(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    await this.notifyOfferStatus(tenantId, companyId, offer);
    return offer;
  }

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
    const candidate = await recruitmentRepository.getCandidateById(
      tenantId,
      companyId,
      input.candidateId,
    );
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    // An offer for a requisition belongs to the candidate's active application for it,
    // so accepting the offer hires that application (and can start onboarding).
    let applicationId = input.applicationId;
    if (!applicationId && input.jobRequisitionId) {
      const active = await recruitmentRepository.getActiveApplication(
        tenantId,
        companyId,
        input.candidateId,
        input.jobRequisitionId,
      );
      applicationId = active?.id;
    }
    if (applicationId) {
      const application = await recruitmentRepository.getApplicationById(
        tenantId,
        companyId,
        applicationId,
      );
      if (!application || application.candidateId !== input.candidateId) {
        throw new NotFoundError('Application not found for this candidate');
      }
      if (application.status !== 'active') {
        throw new BadRequestError(
          `Cannot create an offer for a ${application.status} application.`,
          'APPLICATION_NOT_ACTIVE',
        );
      }
    }
    if (input.jobRequisitionId) {
      const requisition = await recruitmentRepository.getRequisitionById(
        tenantId,
        companyId,
        input.jobRequisitionId,
      );
      if (!requisition) {
        throw new NotFoundError('Job requisition not found');
      }
    }

    const settings = await this.getSettings(tenantId, companyId);
    const year = new Date().getFullYear();
    const id = generateSurrogateId('off');
    const status = settings.offerApprovalRequired ? 'pending_approval' : 'approved';

    // The offer number is derived from a count; a concurrent create can claim the same
    // number, which the unique (company, offer_number) index rejects. Retry with the next.
    for (let attempt = 0; ; attempt++) {
      const existingCount = await recruitmentExtendedRepository.countOffers(tenantId, companyId);
      const offerNumber = `${settings.offerCodePrefix}${year}-${String(existingCount + 1 + attempt).padStart(3, '0')}`;
      try {
        await getDb().transaction(async (tx) => {
          await recruitmentExtendedRepository.createOffer(
            {
              id,
              tenantId,
              companyId,
              offerNumber,
              applicationId: applicationId ?? null,
              candidateId: input.candidateId,
              jobRequisitionId: input.jobRequisitionId ?? null,
              jobTitle: input.jobTitle,
              department: input.department,
              designationLevel: input.designationLevel ?? null,
              workLocation: input.workLocation ?? null,
              employmentType: input.employmentType ?? 'full_time',
              currency: input.currency ?? settings.defaultCurrency,
              compensation: input.compensation,
              approvalChain: settings.offerApprovalRequired ? buildOfferApprovalChain() : [],
              status,
              expiryDate: input.expiryDate ?? addDaysIso(settings.offerValidityDays),
              targetJoiningDate: input.targetJoiningDate,
              notes: input.notes ?? null,
              createdBy: actor.userId ?? null,
              updatedBy: actor.userId ?? null,
            },
            tx,
          );
          await this.audit.logEvent(
            {
              actorUserId: actor.userId ?? null,
              actorEmail: actor.email ?? null,
              action: 'recruitment_offer_created',
              targetType: 'recruitment_offer',
              targetId: id,
              tenantId,
              companyId,
              metadata: { offerNumber, status, candidateId: input.candidateId },
            },
            tx,
          );
        });
        break;
      } catch (err) {
        if (isDuplicateKeyError(err) && attempt < 4) continue;
        throw err;
      }
    }

    const created = await recruitmentExtendedRepository.getOfferById(tenantId, companyId, id);
    if (!created) throw new AppError('Failed to create offer', 500, 'INTERNAL_ERROR');
    await this.notifyOfferStatus(tenantId, companyId, created);
    return created;
  }

  /**
   * Records one approval decision. Separation of duties: the approver must be an
   * authenticated user who neither created the offer nor acted on an earlier step.
   * A rejection returns the offer to draft; it must be resubmitted before it can move on.
   */
  async approveOffer(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const { decision, comments } = validateApproveOffer(body);
    if (!actor.userId) {
      throw new ForbiddenError('An authenticated approver is required.', 'APPROVER_REQUIRED');
    }
    const offer = await this.getOfferById(tenantId, companyId, id);

    if (offer.status !== 'pending_approval') {
      throw new BadRequestError(
        `Offer in status '${offer.status}' is not awaiting approval.`,
        'OFFER_NOT_PENDING_APPROVAL',
      );
    }
    if (offer.createdBy && offer.createdBy === actor.userId) {
      throw new ForbiddenError(
        'The person who created an offer cannot approve it.',
        'OFFER_SELF_APPROVAL',
      );
    }
    if (
      offer.approvalChain.some((s) => s.status !== 'pending' && s.approverUserId === actor.userId)
    ) {
      throw new ForbiddenError(
        'You have already reviewed this offer; a different approver must review the next step.',
        'OFFER_DUPLICATE_APPROVER',
      );
    }
    const stepIndex = offer.approvalChain.findIndex((s) => s.status === 'pending');
    if (stepIndex === -1) {
      throw new BadRequestError(
        'Offer has no pending approval step.',
        'OFFER_NOT_PENDING_APPROVAL',
      );
    }

    const today = todayIso();
    const updatedChain = offer.approvalChain.map((step, index) =>
      index === stepIndex
        ? {
            ...step,
            status: decision,
            actionDate: today,
            comments,
            approverUserId: actor.userId ?? null,
            approverEmail: actor.email ?? null,
            approverName: actor.name ?? step.approverName,
          }
        : step,
    );
    const allApproved = updatedChain.every((s) => s.status === 'approved');
    const nextStatus =
      decision === 'rejected' ? 'draft' : allApproved ? 'approved' : 'pending_approval';

    await getDb().transaction(async (tx) => {
      const applied = await recruitmentExtendedRepository.updateOfferIfStatus(
        tenantId,
        companyId,
        id,
        'pending_approval',
        { status: nextStatus, approvalChain: updatedChain, updatedBy: actor.userId ?? null },
        tx,
      );
      if (!applied) {
        throw new ConflictError('Offer was changed by another request; reload and retry.');
      }
      await this.audit.logEvent(
        {
          actorUserId: actor.userId ?? null,
          actorEmail: actor.email ?? null,
          action:
            decision === 'approved' ? 'recruitment_offer_approved' : 'recruitment_offer_rejected',
          targetType: 'recruitment_offer',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            offerNumber: offer.offerNumber,
            step: stepIndex + 1,
            stepRole: offer.approvalChain[stepIndex]?.approverRole ?? null,
            nextStatus,
          },
        },
        tx,
      );
    });

    return this.offerAfterChange(tenantId, companyId, id);
  }

  /** Puts a draft (e.g. rejected) offer back through a fresh approval chain. */
  async submitOfferForApproval(
    tenantId: string,
    companyId: string,
    id: string,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'draft') {
      throw new BadRequestError(
        `Only draft offers can be submitted for approval (current: '${offer.status}').`,
        'OFFER_NOT_DRAFT',
      );
    }
    const settings = await this.getSettings(tenantId, companyId);
    const nextStatus = settings.offerApprovalRequired ? 'pending_approval' : 'approved';

    await getDb().transaction(async (tx) => {
      const applied = await recruitmentExtendedRepository.updateOfferIfStatus(
        tenantId,
        companyId,
        id,
        'draft',
        {
          status: nextStatus,
          approvalChain: settings.offerApprovalRequired ? buildOfferApprovalChain() : [],
          updatedBy: actor.userId ?? null,
        },
        tx,
      );
      if (!applied) {
        throw new ConflictError('Offer was changed by another request; reload and retry.');
      }
      await this.audit.logEvent(
        {
          actorUserId: actor.userId ?? null,
          actorEmail: actor.email ?? null,
          action: 'recruitment_offer_submitted',
          targetType: 'recruitment_offer',
          targetId: id,
          tenantId,
          companyId,
          metadata: { offerNumber: offer.offerNumber, nextStatus },
        },
        tx,
      );
    });

    return this.offerAfterChange(tenantId, companyId, id);
  }

  async sendOffer(
    tenantId: string,
    companyId: string,
    id: string,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'approved') {
      throw new BadRequestError(
        `Only approved offers can be sent (current: '${offer.status}').`,
        'OFFER_NOT_APPROVED',
      );
    }
    await this.assertNotExpired(tenantId, companyId, offer, actor);

    await this.transitionOffer(
      tenantId,
      companyId,
      offer,
      'approved',
      actor,
      'recruitment_offer_sent',
      {
        status: 'sent',
        offeredDate: todayIso(),
      },
    );

    return this.offerAfterChange(tenantId, companyId, id);
  }

  /**
   * Records the candidate's acceptance. The linked application moves to the hired
   * stage in the same transaction, so onboarding can be initiated from it.
   */
  async acceptOffer(
    tenantId: string,
    companyId: string,
    id: string,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'sent') {
      throw new BadRequestError(
        `Only offers sent to the candidate can be accepted (current: '${offer.status}').`,
        'OFFER_NOT_SENT',
      );
    }
    await this.assertNotExpired(tenantId, companyId, offer, actor);

    const application = offer.applicationId
      ? await recruitmentRepository.getApplicationById(tenantId, companyId, offer.applicationId)
      : null;
    if (application && (application.status === 'rejected' || application.status === 'withdrawn')) {
      throw new BadRequestError(
        `The linked application is ${application.status}; reopen it before accepting the offer.`,
        'APPLICATION_NOT_ACTIVE',
      );
    }

    const settings = await this.getSettings(tenantId, companyId);
    const hiresApplication = Boolean(application && application.status === 'active');

    await getDb().transaction(async (tx) => {
      const applied = await recruitmentExtendedRepository.updateOfferIfStatus(
        tenantId,
        companyId,
        id,
        'sent',
        { status: 'accepted', acceptedDate: todayIso(), updatedBy: actor.userId ?? null },
        tx,
      );
      if (!applied) {
        throw new ConflictError('Offer was changed by another request; reload and retry.');
      }

      if (application && application.status === 'active') {
        const hiredStage = await recruitmentRepository.getStageByCode(
          tenantId,
          companyId,
          'hired',
          tx,
        );
        await recruitmentRepository.updateApplication(
          tenantId,
          companyId,
          application.id,
          {
            stage: 'hired',
            currentStageId: hiredStage?.id ?? null,
            status: 'hired',
            hiredAt: new Date(),
          },
          tx,
        );
        await recruitmentRepository.createActivity(
          {
            id: generateSurrogateId('act'),
            tenantId,
            companyId,
            applicationId: application.id,
            candidateId: application.candidateId,
            actorUserId: actor.userId ?? null,
            actorName: actor.name ?? 'System',
            type: 'stage_change',
            title: `Offer ${offer.offerNumber} accepted — moved to Hired`,
            content: `Application progressed from ${application.stage} to hired on offer acceptance.`,
            metadata: { fromStage: application.stage, toStage: 'hired', offerId: id },
          },
          tx,
        );
      }

      await this.audit.logEvent(
        {
          actorUserId: actor.userId ?? null,
          actorEmail: actor.email ?? null,
          action: 'recruitment_offer_accepted',
          targetType: 'recruitment_offer',
          targetId: id,
          tenantId,
          companyId,
          metadata: {
            offerNumber: offer.offerNumber,
            applicationId: application?.id ?? null,
            applicationHired: hiresApplication,
          },
        },
        tx,
      );

      if (application && hiresApplication) {
        await recruitmentRepository.syncRequisitionFill(
          tenantId,
          companyId,
          application.requisitionId,
          settings.autoCloseFilledRequisition,
          tx,
        );
      }
    });

    // Onboarding starts from the hire; a failure here leaves the acceptance in place
    // and HR can start the handoff by hand.
    if (application && hiresApplication && settings.autoCreateOnboardingOnOfferAccept) {
      await recruitmentOnboardingService
        .initiateOnboarding(tenantId, companyId, application.id, {}, actor)
        .catch((err: unknown) => {
          const code =
            (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
          console.warn(`[recruitment] automatic onboarding on offer accept failed (${code})`);
        });
    }

    return this.offerAfterChange(tenantId, companyId, id);
  }

  async declineOffer(
    tenantId: string,
    companyId: string,
    id: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<OfferWithCandidate> {
    const { reason } = validateDeclineOffer(body);
    const offer = await this.getOfferById(tenantId, companyId, id);
    if (offer.status !== 'sent') {
      throw new BadRequestError(
        `Only offers sent to the candidate can be declined (current: '${offer.status}').`,
        'OFFER_NOT_SENT',
      );
    }

    await this.transitionOffer(
      tenantId,
      companyId,
      offer,
      'sent',
      actor,
      'recruitment_offer_declined',
      {
        status: 'declined',
        declinedReason: reason ?? null,
      },
    );

    return this.offerAfterChange(tenantId, companyId, id);
  }

  private async transitionOffer(
    tenantId: string,
    companyId: string,
    offer: OfferWithCandidate,
    expectedStatus: RecruitmentOffer['status'],
    actor: RecruitmentActorContext,
    auditAction: string,
    patch: Partial<NewRecruitmentOffer>,
  ): Promise<void> {
    await getDb().transaction(async (tx) => {
      const applied = await recruitmentExtendedRepository.updateOfferIfStatus(
        tenantId,
        companyId,
        offer.id,
        expectedStatus,
        { ...patch, updatedBy: actor.userId ?? null },
        tx,
      );
      if (!applied) {
        throw new ConflictError('Offer was changed by another request; reload and retry.');
      }
      await this.audit.logEvent(
        {
          actorUserId: actor.userId ?? null,
          actorEmail: actor.email ?? null,
          action: auditAction,
          targetType: 'recruitment_offer',
          targetId: offer.id,
          tenantId,
          companyId,
          metadata: { offerNumber: offer.offerNumber, from: expectedStatus, to: patch.status },
        },
        tx,
      );
    });
  }

  /** An offer past its expiry date is marked expired and can no longer be sent or accepted. */
  private async assertNotExpired(
    tenantId: string,
    companyId: string,
    offer: OfferWithCandidate,
    actor: RecruitmentActorContext,
  ): Promise<void> {
    if (!offer.expiryDate || offer.expiryDate >= todayIso()) return;
    await this.transitionOffer(
      tenantId,
      companyId,
      offer,
      offer.status,
      actor,
      'recruitment_offer_expired',
      { status: 'expired' },
    )
      .then(() => this.offerAfterChange(tenantId, companyId, offer.id))
      .catch(() => {});
    throw new BadRequestError(
      `Offer ${offer.offerNumber} expired on ${offer.expiryDate}.`,
      'OFFER_EXPIRED',
    );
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
    const candidate = await recruitmentRepository.getCandidateById(
      tenantId,
      companyId,
      input.candidateId,
    );
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }
    if (input.applicationId) {
      const application = await recruitmentRepository.getApplicationById(
        tenantId,
        companyId,
        input.applicationId,
      );
      if (!application || application.candidateId !== input.candidateId) {
        throw new NotFoundError('Application not found for this candidate');
      }
    }

    const settings = await this.getSettings(tenantId, companyId);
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
      dueDate: input.dueDate ?? addDaysIso(settings.assessmentExpiryDays),
      evaluatorName: input.evaluatorName ?? null,
      evaluatorRole: input.evaluatorRole ?? null,
      maxScore: input.maxScore,
      createdBy: actor.userId ?? null,
      updatedBy: actor.userId ?? null,
    });
    await this.audit.logEvent({
      actorUserId: actor.userId ?? null,
      actorEmail: actor.email ?? null,
      action: 'recruitment_assessment_assigned',
      targetType: 'recruitment_assessment',
      targetId: id,
      tenantId,
      companyId,
      metadata: { candidateId: input.candidateId, type: input.type },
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
    const existing = await this.getAssessmentById(tenantId, companyId, id);
    if (existing.status !== 'assigned' && existing.status !== 'in_progress') {
      throw new BadRequestError(
        `Assessment in status '${existing.status}' cannot be submitted.`,
        'ASSESSMENT_NOT_OPEN',
      );
    }

    await recruitmentExtendedRepository.updateAssessment(tenantId, companyId, id, {
      status: 'submitted',
      submittedDate: new Date().toISOString().slice(0, 10),
      submissionUrl: input.submissionUrl ?? null,
      submissionNotes: input.submissionNotes ?? null,
      updatedBy: actor.userId ?? null,
    });
    await this.audit.logEvent({
      actorUserId: actor.userId ?? null,
      actorEmail: actor.email ?? null,
      action: 'recruitment_assessment_submitted',
      targetType: 'recruitment_assessment',
      targetId: id,
      tenantId,
      companyId,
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

    if (existing.status !== 'submitted' && existing.status !== 'under_review') {
      throw new BadRequestError(
        `Only submitted assessments can be graded (current: '${existing.status}').`,
        'ASSESSMENT_NOT_SUBMITTED',
      );
    }
    if (input.score > existing.maxScore) {
      throw new AppError(
        `Score (${input.score}) cannot exceed maxScore (${existing.maxScore}).`,
        400,
        'BAD_REQUEST',
      );
    }

    // Without an explicit decision the company's pass mark decides.
    const decision =
      input.decision ??
      ((input.score / existing.maxScore) * 100 >=
      (await this.getSettings(tenantId, companyId)).assessmentPassScorePct
        ? 'passed'
        : 'failed');

    await recruitmentExtendedRepository.updateAssessment(tenantId, companyId, id, {
      status: 'evaluated',
      score: input.score,
      decision,
      criteriaScores: input.criteriaScores ?? existing.criteriaScores ?? null,
      evaluatorFeedback: input.feedback ?? null,
      evaluatedDate: new Date().toISOString().slice(0, 10),
      updatedBy: actor.userId ?? null,
    });
    await this.audit.logEvent({
      actorUserId: actor.userId ?? null,
      actorEmail: actor.email ?? null,
      action: 'recruitment_assessment_graded',
      targetType: 'recruitment_assessment',
      targetId: id,
      tenantId,
      companyId,
      metadata: { score: input.score, decision },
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
          companyId,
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
    const [initialRow, [comp]] = await Promise.all([
      recruitmentExtendedRepository.getSettings(tenantId, companyId),
      getDb()
        .select({ slug: companies.slug })
        .from(companies)
        .where(eq(companies.id, companyId))
        .limit(1),
    ]);
    let row = initialRow;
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
    return { ...row, companySlug: comp?.slug ?? null };
  }

  async updateSettings(
    tenantId: string,
    companyId: string,
    body: unknown,
    actor: RecruitmentActorContext,
  ): Promise<RecruitmentSettingsRow & { companySlug?: string | null }> {
    const input = validateUpdateRecruitmentSettings(body);
    const existing = await this.getSettings(tenantId, companyId);

    const { companySlug, ...settingsFields } = input;
    let nextSlug = existing.companySlug ?? null;
    if (companySlug !== undefined && companySlug !== nextSlug) {
      if (companySlug !== null) {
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
      }
      await getDb().update(companies).set({ slug: companySlug }).where(eq(companies.id, companyId));
      nextSlug = companySlug;
    }

    const patch: Record<string, unknown> = {
      updatedByUserId: actor.userId ?? null,
    };
    for (const [key, val] of Object.entries(settingsFields)) {
      if (val !== undefined) {
        patch[key] = val;
      }
    }
    await Promise.all([
      recruitmentExtendedRepository.updateSettings(tenantId, companyId, patch),
      this.audit.logEvent({
        actorUserId: actor.userId ?? null,
        actorEmail: actor.email ?? null,
        action: 'recruitment_settings_updated',
        targetType: 'recruitment_settings',
        targetId: companyId,
        tenantId,
        companyId,
        metadata: {
          changedKeys: Object.keys(patch).filter((k) => k !== 'updatedByUserId'),
          ...(companySlug !== undefined ? { companySlug } : {}),
        },
      }),
    ]);
    const refreshed = await recruitmentExtendedRepository.getSettings(tenantId, companyId);
    return { ...(refreshed ?? existing), companySlug: nextSlug };
  }

  async updateStage(
    tenantId: string,
    companyId: string,
    stageId: string,
    body: unknown,
    actor: RecruitmentActorContext = {},
  ): Promise<RecruitmentStage[]> {
    const patch = validateUpdateStage(body);
    const stages = await recruitmentRepository.listStages(tenantId, companyId);
    const target = stages.find((s) => s.id === stageId);
    if (!target) {
      throw new NotFoundError('Pipeline stage not found');
    }
    const updatePatch: { name?: string; stageOrder?: number; badgeVariant?: string } = {};
    if (patch.name !== undefined) updatePatch.name = patch.name;
    if (patch.stageOrder !== undefined) updatePatch.stageOrder = patch.stageOrder;
    if (patch.badgeVariant !== undefined) updatePatch.badgeVariant = patch.badgeVariant;
    if (Object.keys(updatePatch).length > 0) {
      await recruitmentExtendedRepository.updateStage(tenantId, companyId, stageId, updatePatch);
      await this.audit.logEvent({
        actorUserId: actor.userId ?? null,
        actorEmail: actor.email ?? null,
        action: 'recruitment_stage_updated',
        targetType: 'recruitment_stage',
        targetId: stageId,
        tenantId,
        companyId,
        metadata: { code: target.code, changedKeys: Object.keys(updatePatch) },
      });
    }
    return recruitmentRepository.listStages(tenantId, companyId);
  }
}

export const recruitmentExtendedService = new RecruitmentExtendedService();
