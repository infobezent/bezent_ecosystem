import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import * as dbConnection from '../../../db/connection.js';
import {
  RecruitmentExtendedService,
  recruitmentExtendedService,
} from '../recruitment/service/recruitmentExtended.service.js';
import { recruitmentRepository } from '../recruitment/repository/recruitment.repository.js';
import {
  recruitmentExtendedRepository,
  type OfferWithCandidate,
  type AssessmentWithCandidate,
} from '../recruitment/repository/recruitmentExtended.repository.js';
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
} from '../recruitment/validation/recruitmentExtended.schema.js';
import { recruitmentRouter } from '../recruitment/routes/recruitment.routes.js';
import { errorHandler } from '../../../app/errors/errorHandler.js';
import { AppError, NotFoundError, ValidationError } from '../../../app/errors/AppError.js';
import type {
  Candidate,
  CandidateApplication,
  JobRequisition,
  RecruitmentSettingsRow,
  RecruitmentStage,
  RecruitmentTalentPoolRecord,
} from '../../../db/schema.js';

describe('BEZENT HRMS — Hiring Extended Backend Suite (Offers, Assessments, Talent Pool, Analytics & Settings)', () => {
  const tenantId = 'tenant_hire_01';
  const companyId = 'comp_hire_01';
  const actor = { userId: 'usr_hr_01', email: 'hr@bezent.test', name: 'hr' };

  const baseSettings: RecruitmentSettingsRow = {
    id: 'recset_01',
    tenantId,
    companyId,
    requisitionCodePrefix: 'REQ-',
    requisitionSlaDays: 30,
    duplicateWindowDays: 90,
    defaultCurrency: 'INR',
    publicCareersEnabled: true,
    publicDailyApplicationCap: 100,
    dailyCapNotifiedDate: null,
    stageInactivityDays: 7,
    requireScorecardBeforeMove: false,
    requireRejectionReason: true,
    requisitionApprovalRequired: true,
    requireSalaryBandOnRequisition: false,
    autoCloseFilledRequisition: true,
    interviewFeedbackSlaHours: 24,
    defaultInterviewDurationMins: 45,
    defaultInterviewMode: 'video',
    blindFeedbackEnabled: true,
    assessmentExpiryDays: 7,
    assessmentPassScorePct: 70,
    assessmentAutoReminder: true,
    offerCodePrefix: 'OFF-',
    offerValidityDays: 7,
    offerApprovalRequired: true,
    offerEsignRequired: true,
    talentPoolConsentMonths: 12,
    consentRenewalReminderDays: 30,
    reapplicationCooldownDays: 90,
    autoSuggestSilverMedalists: true,
    autoCreateOnboardingOnOfferAccept: true,
    notifyOnNewApplication: true,
    notifyOnInterviewScheduled: true,
    notifyOnFeedbackOverdue: true,
    notifyOnOfferStatusChange: true,
    updatedByUserId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const sampleCandidate: Candidate = {
    id: 'cnd_01',
    tenantId,
    candidateNumber: 'CND-001',
    firstName: 'Meera',
    lastName: 'Nair',
    email: 'meera.nair@example.com',
    phone: '+919900112233',
    location: 'Bengaluru',
    currentCompany: 'CloudCorp',
    currentDesignation: 'Staff Engineer',
    totalExperienceYears: '8.0',
    relevantExperienceYears: '6.0',
    noticePeriodDays: 30,
    currentCtcLpa: '30.00',
    expectedCtcLpa: '38.00',
    skills: ['TypeScript', 'Node.js'],
    tags: ['strong_hire'],
    source: 'referral',
    referredBy: 'emp_01',
    resumeUrl: null,
    resumeFileName: null,
    companyId: null,
    normalizedEmail: 'meera.nair@example.com',
    normalizedPhone: '+919900112233',
    resumeStorageKey: null,
    resumeMimeType: null,
    resumeSizeBytes: null,
    resumeUploadedAt: null,
    scanStatus: 'pending',
    scanRetryCount: 0,
    parseStatus: 'pending',
    retryCount: 0,
    maxRetries: 3,
    lastParseError: null,
    parsedAt: null,
    parsedResumeData: null,
    needsReview: false,
    summary: 'Systems engineer.',
    legalHold: false,
    anonymizedAt: null,
    status: 'active',
    createdAt: new Date('2026-02-01T00:00:00Z'),
    updatedAt: new Date('2026-02-01T00:00:00Z'),
  };

  const sampleRequisition: JobRequisition = {
    id: 'req_01',
    tenantId,
    companyId,
    requisitionNumber: 'REQ-2026-001',
    jobTitle: 'Staff Backend Engineer',
    departmentId: 'dept_eng',
    designationId: 'desig_staff',
    locationId: 'loc_blr',
    locationName: 'Bengaluru HQ',
    workplaceType: 'hybrid',
    employmentType: 'full_time',
    experienceLevel: 'lead',
    openings: 2,
    filledCount: 0,
    description: 'Build scalable APIs',
    requirements: ['8+ years'],
    responsibilities: ['Lead architecture'],
    skills: ['TypeScript', 'MySQL'],
    experienceMin: 7,
    experienceMax: 12,
    salaryMin: '3000000',
    salaryMax: '4200000',
    currency: 'INR',
    isCompensationPublic: false,
    hiringManagerId: 'emp_hm_01',
    recruiterId: 'emp_rec_01',
    priority: 'high',
    status: 'open',
    targetCloseDate: '2026-12-31',
    approvedAt: new Date('2026-01-10T00:00:00Z'),
    approvedByUserId: 'usr_admin',
    closedAt: null,
    closedReason: null,
    createdAt: new Date('2026-01-10T00:00:00Z'),
    updatedAt: new Date('2026-01-10T00:00:00Z'),
  };

  const sampleOffer: OfferWithCandidate = {
    id: 'off_01',
    tenantId,
    companyId,
    offerNumber: 'OFF-2026-001',
    applicationId: 'app_01',
    candidateId: sampleCandidate.id,
    jobRequisitionId: sampleRequisition.id,
    jobTitle: 'Staff Backend Engineer',
    department: 'Engineering',
    designationLevel: 'L6',
    workLocation: 'Bengaluru',
    employmentType: 'full_time',
    currency: 'INR',
    compensation: {
      basePay: 2200000,
      hra: 880000,
      specialAllowance: 200000,
      performanceBonus: 320000,
      signingBonus: 0,
      equityGrantValue: 400000,
      totalCtc: 4000000,
    },
    approvalChain: [
      {
        id: 'step_1',
        approverName: 'Hiring Manager',
        approverRole: 'Hiring Manager',
        status: 'pending',
      },
      { id: 'step_2', approverName: 'HR Director', approverRole: 'HR Director', status: 'pending' },
    ],
    status: 'pending_approval',
    offeredDate: null,
    expiryDate: '2026-12-30',
    targetJoiningDate: '2027-01-15',
    acceptedDate: null,
    declinedReason: null,
    notes: 'Priority hire',
    createdBy: actor.userId,
    updatedBy: actor.userId,
    createdAt: new Date('2026-03-01T00:00:00Z'),
    updatedAt: new Date('2026-03-01T00:00:00Z'),
    candidateName: 'Meera Nair',
    candidateEmail: 'meera.nair@example.com',
    candidateNumber: 'CND-001',
    jobCode: 'REQ-2026-001',
  };

  const sampleAssessment: AssessmentWithCandidate = {
    id: 'asmt_01',
    tenantId,
    companyId,
    applicationId: 'app_01',
    candidateId: sampleCandidate.id,
    jobRequisitionId: sampleRequisition.id,
    title: 'Distributed Cache Challenge',
    type: 'coding_challenge',
    status: 'assigned',
    platform: 'GitHub Classroom',
    testLink: 'https://github.com/org/challenge',
    instructions: 'Complete within 72 hours.',
    assignedDate: '2026-03-01',
    dueDate: '2026-03-05',
    submittedDate: null,
    submissionUrl: null,
    submissionNotes: null,
    evaluatorName: 'Arjun',
    evaluatorRole: 'Principal Engineer',
    score: null,
    maxScore: 100,
    decision: null,
    criteriaScores: null,
    evaluatorFeedback: null,
    evaluatedDate: null,
    createdBy: actor.userId,
    updatedBy: actor.userId,
    createdAt: new Date('2026-03-01T00:00:00Z'),
    updatedAt: new Date('2026-03-01T00:00:00Z'),
    candidateName: 'Meera Nair',
    candidateEmail: 'meera.nair@example.com',
    candidateNumber: 'CND-001',
    jobTitle: 'Staff Backend Engineer',
    jobCode: 'REQ-2026-001',
  };

  const sampleTalent: RecruitmentTalentPoolRecord = {
    id: 'tal_01',
    tenantId,
    companyId,
    talentNumber: 'TAL-2026-001',
    candidateId: null,
    fullName: 'Meera Nair',
    email: 'meera.nair@example.com',
    phone: '+919900112233',
    currentTitle: 'Staff Engineer',
    currentCompany: 'CloudCorp',
    location: 'Bengaluru',
    experienceYears: 8,
    source: 'silver_medalist',
    status: 'available',
    primaryRole: 'Staff Backend Engineer',
    skills: ['TypeScript', 'MySQL'],
    tags: ['silver_medalist'],
    previousApplication: null,
    consentStatus: 'active_consent',
    consentGrantedDate: '2026-01-01',
    consentExpiryDate: '2027-01-01',
    consentSource: 'Candidate Portal',
    engagementHistory: [],
    notes: 'Strong system design',
    createdBy: actor.userId,
    updatedBy: actor.userId,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const sampleStages: RecruitmentStage[] = [
    {
      id: 'stg_applied',
      tenantId,
      companyId,
      code: 'applied',
      name: 'Applied',
      description: 'New applications',
      stageOrder: 1,
      stageType: 'active',
      badgeVariant: 'info',
      isSystem: true,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    },
    {
      id: 'stg_screening',
      tenantId,
      companyId,
      code: 'screening',
      name: 'Screening',
      description: 'Recruiter screen',
      stageOrder: 2,
      stageType: 'active',
      badgeVariant: 'neutral',
      isSystem: false,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    },
  ];

  let service: RecruitmentExtendedService;

  beforeEach(() => {
    vi.restoreAllMocks();
    service = new RecruitmentExtendedService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // 1. Extended Validation Schemas
  // ===========================================================================
  describe('1. Extended Validation Schemas', () => {
    it('validates offer payload and maps UI aliases houseRentAllowance/stockOptionsValue', () => {
      const parsed = validateCreateOffer({
        candidateId: 'cnd_01',
        jobTitle: 'Senior Engineer',
        compensation: {
          basePay: 1600000,
          houseRentAllowance: 640000,
          specialAllowance: 260000,
          performanceBonus: 200000,
          stockOptionsValue: 100000,
        },
        expiryDate: '2026-12-30',
        targetJoiningDate: '2027-01-15',
      });

      expect(parsed.compensation.hra).toBe(640000);
      expect(parsed.compensation.equityGrantValue).toBe(100000);
      expect(parsed.compensation.totalCtc).toBe(2800000);
      expect(parsed.department).toBe('General');
      expect(parsed.currency).toBe('INR');
    });

    it('rejects invalid offer dates, non-object bodies, and invalid approval decisions', () => {
      expect(() => validateCreateOffer(null)).toThrow(ValidationError);
      expect(() =>
        validateCreateOffer({
          candidateId: 'cnd_01',
          jobTitle: 'Eng',
          compensation: { basePay: 1000 },
          expiryDate: '30-12-2026',
          targetJoiningDate: '2027-01-15',
        }),
      ).toThrow('YYYY-MM-DD');
      expect(() => validateApproveOffer({ decision: 'maybe' })).toThrow(ValidationError);
      expect(validateDeclineOffer({ reason: ' Accepted another offer ' }).reason).toBe(
        'Accepted another offer',
      );
    });

    it('validates assessments creation, submission, and grading payloads', () => {
      const asmt = validateCreateAssessment({
        candidateId: 'cnd_01',
        title: 'API Design',
        type: 'coding_challenge',
        platform: 'GitHub Classroom',
        dueDate: '2026-12-20',
        maxScore: 0,
      });
      expect(asmt.maxScore).toBe(100);

      expect(() =>
        validateCreateAssessment({
          candidateId: 'cnd_01',
          title: 'Test',
          type: 'unknown_type',
          platform: 'GitHub',
          dueDate: '2026-12-20',
        }),
      ).toThrow(ValidationError);

      expect(
        validateSubmitAssessment({ submissionUrl: ' https://github.com/pr/1 ' }).submissionUrl,
      ).toBe('https://github.com/pr/1');

      const graded = validateGradeAssessment({
        score: 88,
        decision: 'passed',
        criteriaScores: [{ name: 'Code Quality', score: 22, maxScore: 25 }],
      });
      expect(graded.criteriaScores?.[0]?.id).toBe('crit-1');
      expect(() => validateGradeAssessment({ score: -5, decision: 'passed' })).toThrow(
        ValidationError,
      );
    });

    it('validates talent pool, re-engagement, touchpoint, consent, settings, and stages', () => {
      expect(() => validateCreateTalentPool({ fullName: 'Test', email: 'not-an-email' })).toThrow(
        'Invalid email address.',
      );

      const talent = validateCreateTalentPool({
        fullName: 'Asha',
        email: 'asha@example.com',
        source: 'silver_medalist',
        skills: ['React', 123],
      });
      expect(talent.skills).toEqual(['React']);

      expect(() =>
        validateReEngageTalent({
          targetJobId: 'req_1',
          outreachChannel: 'sms',
          outreachMessage: 'Hi',
        }),
      ).toThrow(ValidationError);

      expect(() => validateAddTouchpoint({ type: 'fax', summary: 'x' })).toThrow(ValidationError);
      expect(() => validateUpdateConsent({ consentStatus: 'bogus' })).toThrow(ValidationError);

      const settings = validateUpdateRecruitmentSettings({
        requisitionSlaDays: 45,
        defaultInterviewMode: 'in_person',
        offerApprovalRequired: false,
      });
      expect(settings.requisitionSlaDays).toBe(45);
      expect(settings.offerApprovalRequired).toBe(false);

      expect(() => validateUpdateRecruitmentSettings({ assessmentPassScorePct: 120 })).toThrow(
        ValidationError,
      );
      expect(() => validateUpdateRecruitmentSettings({ publicCareersEnabled: 'yes' })).toThrow(
        ValidationError,
      );

      expect(validateUpdateStage({ name: 'Tech Screen', isActive: false })).toEqual({
        name: 'Tech Screen',
        orderIndex: undefined,
        colorToken: undefined,
        isActive: false,
      });
    });
  });

  // ===========================================================================
  // 2. Offers Service Lifecycle
  // ===========================================================================
  describe('2. Offers Service Lifecycle', () => {
    it('creates offer with 2-step approval chain when offerApprovalRequired=true', async () => {
      vi.spyOn(recruitmentRepository, 'getCandidateById').mockResolvedValue(sampleCandidate);
      vi.spyOn(recruitmentExtendedRepository, 'countOffers').mockResolvedValue(4);
      vi.spyOn(recruitmentExtendedRepository, 'getSettings').mockResolvedValue(baseSettings);
      const createSpy = vi
        .spyOn(recruitmentExtendedRepository, 'createOffer')
        .mockResolvedValue(undefined);
      vi.spyOn(recruitmentExtendedRepository, 'getOfferById').mockResolvedValue(sampleOffer);

      const created = await service.createOffer(
        tenantId,
        companyId,
        {
          candidateId: sampleCandidate.id,
          jobTitle: 'Staff Backend Engineer',
          department: 'Engineering',
          compensation: { basePay: 2200000, totalCtc: 4000000 },
          expiryDate: '2026-12-30',
          targetJoiningDate: '2027-01-15',
        },
        actor,
      );

      expect(created.id).toBe(sampleOffer.id);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          offerNumber: `OFF-${new Date().getFullYear()}-005`,
          status: 'pending_approval',
          approvalChain: expect.arrayContaining([expect.objectContaining({ status: 'pending' })]),
        }),
      );
    });

    it('creates offer directly as approved when offerApprovalRequired=false', async () => {
      vi.spyOn(recruitmentRepository, 'getCandidateById').mockResolvedValue(sampleCandidate);
      vi.spyOn(recruitmentExtendedRepository, 'countOffers').mockResolvedValue(0);
      vi.spyOn(recruitmentExtendedRepository, 'getSettings').mockResolvedValue({
        ...baseSettings,
        offerCodePrefix: 'JOB-',
        offerApprovalRequired: false,
      });
      const createSpy = vi
        .spyOn(recruitmentExtendedRepository, 'createOffer')
        .mockResolvedValue(undefined);
      vi.spyOn(recruitmentExtendedRepository, 'getOfferById').mockResolvedValue({
        ...sampleOffer,
        status: 'approved',
        approvalChain: [],
      });

      await service.createOffer(
        tenantId,
        companyId,
        {
          candidateId: sampleCandidate.id,
          jobTitle: 'Staff Backend Engineer',
          compensation: { basePay: 2200000 },
          expiryDate: '2026-12-30',
          targetJoiningDate: '2027-01-15',
        },
        actor,
      );

      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          offerNumber: `JOB-${new Date().getFullYear()}-001`,
          status: 'approved',
          approvalChain: [],
        }),
      );
    });

    it('throws NotFoundError when creating offer for unknown candidate', async () => {
      vi.spyOn(recruitmentRepository, 'getCandidateById').mockResolvedValue(null);

      await expect(
        service.createOffer(
          tenantId,
          companyId,
          {
            candidateId: 'missing',
            jobTitle: 'Engineer',
            compensation: { basePay: 1000000 },
            expiryDate: '2026-12-30',
            targetJoiningDate: '2027-01-15',
          },
          actor,
        ),
      ).rejects.toThrow(NotFoundError);
    });

    it('progresses multi-step approval chain, marks approved on final step, and reverts to draft on reject', async () => {
      const updateSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateOffer')
        .mockResolvedValue(undefined);
      vi.spyOn(recruitmentExtendedRepository, 'getOfferById')
        .mockResolvedValueOnce(sampleOffer)
        .mockResolvedValueOnce({ ...sampleOffer, status: 'pending_approval' })
        .mockResolvedValueOnce({
          ...sampleOffer,
          approvalChain: [
            { ...sampleOffer.approvalChain[0]!, status: 'approved' },
            { ...sampleOffer.approvalChain[1]!, status: 'pending' },
          ],
        })
        .mockResolvedValueOnce({ ...sampleOffer, status: 'approved' })
        .mockResolvedValueOnce(sampleOffer)
        .mockResolvedValueOnce({ ...sampleOffer, status: 'draft' });

      // Step 1 approved -> still pending_approval
      await service.approveOffer(
        tenantId,
        companyId,
        sampleOffer.id,
        { decision: 'approved', comments: 'LGTM' },
        actor,
      );
      expect(updateSpy).toHaveBeenNthCalledWith(
        1,
        tenantId,
        companyId,
        sampleOffer.id,
        expect.objectContaining({ status: 'pending_approval' }),
      );

      // Step 2 approved -> transitions to approved
      await service.approveOffer(
        tenantId,
        companyId,
        sampleOffer.id,
        { decision: 'approved' },
        actor,
      );
      expect(updateSpy).toHaveBeenNthCalledWith(
        2,
        tenantId,
        companyId,
        sampleOffer.id,
        expect.objectContaining({ status: 'approved' }),
      );

      // Rejected -> transitions back to draft
      await service.approveOffer(
        tenantId,
        companyId,
        sampleOffer.id,
        { decision: 'rejected', comments: 'Revise CTC' },
        actor,
      );
      expect(updateSpy).toHaveBeenNthCalledWith(
        3,
        tenantId,
        companyId,
        sampleOffer.id,
        expect.objectContaining({ status: 'draft' }),
      );
    });

    it('enforces valid state guards on sendOffer and acceptOffer', async () => {
      vi.spyOn(recruitmentExtendedRepository, 'getOfferById').mockResolvedValue(sampleOffer);

      await expect(service.sendOffer(tenantId, companyId, sampleOffer.id, actor)).rejects.toThrow(
        AppError,
      );
      await expect(service.acceptOffer(tenantId, companyId, sampleOffer.id, actor)).rejects.toThrow(
        AppError,
      );

      vi.spyOn(recruitmentExtendedRepository, 'getOfferById')
        .mockResolvedValueOnce({ ...sampleOffer, status: 'approved' })
        .mockResolvedValueOnce({ ...sampleOffer, status: 'sent' })
        .mockResolvedValueOnce({ ...sampleOffer, status: 'sent' })
        .mockResolvedValueOnce({ ...sampleOffer, status: 'accepted' });
      const updateSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateOffer')
        .mockResolvedValue(undefined);

      const sent = await service.sendOffer(tenantId, companyId, sampleOffer.id, actor);
      expect(sent.status).toBe('sent');
      const accepted = await service.acceptOffer(tenantId, companyId, sampleOffer.id, actor);
      expect(accepted.status).toBe('accepted');
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
  });

  // ===========================================================================
  // 3. Assessments Lifecycle
  // ===========================================================================
  describe('3. Assessments Service Lifecycle', () => {
    it('assigns, submits, and grades assessment while rejecting scores > maxScore', async () => {
      vi.spyOn(recruitmentRepository, 'getCandidateById').mockResolvedValue(sampleCandidate);
      const createSpy = vi
        .spyOn(recruitmentExtendedRepository, 'createAssessment')
        .mockResolvedValue(undefined);
      const updateSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateAssessment')
        .mockResolvedValue(undefined);
      vi.spyOn(recruitmentExtendedRepository, 'getAssessmentById')
        .mockResolvedValueOnce(sampleAssessment)
        .mockResolvedValueOnce(sampleAssessment)
        .mockResolvedValueOnce({ ...sampleAssessment, status: 'submitted' })
        .mockResolvedValueOnce({ ...sampleAssessment, status: 'submitted' })
        .mockResolvedValueOnce({ ...sampleAssessment, status: 'submitted' })
        .mockResolvedValueOnce({
          ...sampleAssessment,
          status: 'evaluated',
          score: 92,
          decision: 'passed',
        });

      const assigned = await service.assignAssessment(
        tenantId,
        companyId,
        {
          candidateId: sampleCandidate.id,
          title: 'Distributed Cache Challenge',
          type: 'coding_challenge',
          platform: 'GitHub Classroom',
          dueDate: '2026-03-05',
        },
        actor,
      );
      expect(assigned.status).toBe('assigned');
      expect(createSpy).toHaveBeenCalledTimes(1);

      const submitted = await service.submitAssessment(
        tenantId,
        companyId,
        sampleAssessment.id,
        { submissionUrl: 'https://github.com/meera/cache-pr' },
        actor,
      );
      expect(submitted.status).toBe('submitted');

      // Score exceeding maxScore=100 fails
      await expect(
        service.gradeAssessment(
          tenantId,
          companyId,
          sampleAssessment.id,
          { score: 120, decision: 'passed' },
          actor,
        ),
      ).rejects.toThrow('cannot exceed maxScore');

      const graded = await service.gradeAssessment(
        tenantId,
        companyId,
        sampleAssessment.id,
        {
          score: 92,
          decision: 'passed',
          feedback: 'Clean concurrency design',
          criteriaScores: [{ name: 'Correctness', score: 48, maxScore: 50 }],
        },
        actor,
      );
      expect(graded.status).toBe('evaluated');
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
  });

  // ===========================================================================
  // 4. Talent Pool & Re-Engagement
  // ===========================================================================
  describe('4. Talent Pool & Re-Engagement', () => {
    it('re-engages talent profile in transaction and fast-tracks application when candidate matches', async () => {
      const fakeTx = {} as Parameters<typeof recruitmentExtendedRepository.updateTalentProfile>[4];
      const fakeDb = {
        transaction: async (cb: (tx: typeof fakeTx) => Promise<void>) => cb(fakeTx),
      } as unknown as ReturnType<typeof dbConnection.getDb>;
      vi.spyOn(dbConnection, 'getDb').mockReturnValue(fakeDb);

      vi.spyOn(recruitmentExtendedRepository, 'getTalentPoolById')
        .mockResolvedValueOnce(sampleTalent)
        .mockResolvedValueOnce({ ...sampleTalent, status: 're_engaged' });
      vi.spyOn(recruitmentRepository, 'getRequisitionById').mockResolvedValue(sampleRequisition);
      const updateTalentSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateTalentProfile')
        .mockResolvedValue(undefined);
      vi.spyOn(recruitmentRepository, 'getCandidateByEmail').mockResolvedValue(sampleCandidate);
      vi.spyOn(recruitmentExtendedRepository, 'findApplicationForRequisition').mockResolvedValue(
        null,
      );
      vi.spyOn(recruitmentRepository, 'listStages').mockResolvedValue(sampleStages);
      const fakeApp: CandidateApplication = {
        id: 'app_reengaged',
        tenantId,
        companyId,
        candidateId: sampleCandidate.id,
        requisitionId: sampleRequisition.id,
        jobPostingId: null,
        currentStageId: 'stg_screening',
        stage: 'screening',
        status: 'active',
        appliedAt: new Date(),
        assignedRecruiterId: null,
        rating: null,
        rejectionReason: null,
        rejectedAt: null,
        withdrawnAt: null,
        withdrawalReason: null,
        hiredAt: null,
        cooldownFlagged: false,
        cooldownFlagReason: null,
        jdMatchScore: null,
        matchedSkills: null,
        missingSkills: null,
        matchReasons: null,
        scoreSource: null,
        consentAcceptedAt: null,
        consentVersion: null,
        aiConsentAccepted: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const createAppSpy = vi
        .spyOn(recruitmentRepository, 'createApplication')
        .mockResolvedValue(fakeApp);

      const updated = await service.reEngageTalent(
        tenantId,
        companyId,
        sampleTalent.id,
        {
          targetJobId: sampleRequisition.id,
          fastTrackStage: 'screening',
          outreachChannel: 'linkedin',
          outreachMessage: 'Would love to reconnect for our Staff role.',
        },
        actor,
      );

      expect(updated.status).toBe('re_engaged');
      expect(updateTalentSpy).toHaveBeenCalledWith(
        tenantId,
        companyId,
        sampleTalent.id,
        expect.objectContaining({
          status: 're_engaged',
          engagementHistory: expect.arrayContaining([
            expect.objectContaining({ type: 'linkedin' }),
          ]),
        }),
        fakeTx,
      );
      expect(createAppSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          candidateId: sampleCandidate.id,
          requisitionId: sampleRequisition.id,
          currentStageId: 'stg_screening',
          status: 'active',
        }),
        fakeTx,
      );
    });

    it('adds touchpoints and updates consent status', async () => {
      vi.spyOn(recruitmentExtendedRepository, 'getTalentPoolById').mockResolvedValue(sampleTalent);
      const updateSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateTalentProfile')
        .mockResolvedValue(undefined);

      await service.addTouchpoint(
        tenantId,
        companyId,
        sampleTalent.id,
        { type: 'call', summary: 'Discussed Q3 availability' },
        actor,
      );
      expect(updateSpy).toHaveBeenCalledWith(
        tenantId,
        companyId,
        sampleTalent.id,
        expect.objectContaining({
          engagementHistory: expect.arrayContaining([
            expect.objectContaining({ type: 'call', summary: 'Discussed Q3 availability' }),
          ]),
        }),
      );

      await service.updateConsent(
        tenantId,
        companyId,
        sampleTalent.id,
        { consentStatus: 'revoked' },
        actor,
      );
      expect(updateSpy).toHaveBeenCalledWith(
        tenantId,
        companyId,
        sampleTalent.id,
        expect.objectContaining({ consentStatus: 'revoked' }),
      );
    });
  });

  // ===========================================================================
  // 5. Hiring Overview, Reports & Settings
  // ===========================================================================
  describe('5. Hiring Overview, Reports & Settings', () => {
    it('computes overview KPIs, SLA health alerts, funnel, and reports metrics', async () => {
      const oldDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
      const app1: CandidateApplication = {
        id: 'app_01',
        tenantId,
        companyId,
        candidateId: sampleCandidate.id,
        requisitionId: sampleRequisition.id,
        jobPostingId: null,
        currentStageId: 'stg_screening',
        stage: 'screening',
        status: 'hired',
        appliedAt: oldDate,
        assignedRecruiterId: 'emp_rec_01',
        rating: 5,
        rejectionReason: null,
        rejectedAt: null,
        withdrawnAt: null,
        withdrawalReason: null,
        hiredAt: new Date(),
        cooldownFlagged: false,
        cooldownFlagReason: null,
        jdMatchScore: null,
        matchedSkills: null,
        missingSkills: null,
        matchReasons: null,
        scoreSource: null,
        consentAcceptedAt: null,
        consentVersion: null,
        aiConsentAccepted: false,
        createdAt: oldDate,
        updatedAt: oldDate,
      };

      vi.spyOn(recruitmentExtendedRepository, 'getSettings').mockResolvedValue(baseSettings);
      vi.spyOn(recruitmentExtendedRepository, 'fetchOverviewAndReportData').mockResolvedValue({
        requisitions: [{ ...sampleRequisition, createdAt: oldDate }],
        candidates: [sampleCandidate],
        applications: [app1],
        stages: sampleStages,
        interviews: [],
        assessments: [{ ...sampleAssessment, status: 'submitted' }],
        offers: [{ ...sampleOffer, status: 'accepted' }],
        onboardings: [],
        activities: [],
        departments: [{ id: 'dept_eng', name: 'Engineering' }],
        employees: [{ id: 'emp_rec_01', firstName: 'Vikram', lastName: 'Seth' }],
      });

      const overview = await service.getOverview(tenantId, companyId, { departmentId: 'dept_eng' });
      expect(overview.kpis.openRequisitions).toBe(1);
      expect(overview.kpis.pendingAssessments).toBe(1);
      expect(overview.kpis.offerAcceptanceRate).toBe(100);
      expect(overview.healthAlerts.overduePositions).toBe(1);
      expect(overview.trends.openings).toHaveLength(7);

      const reports = await service.getReports(tenantId, companyId);
      expect(reports.summary.totalHired).toBe(1);
      expect(reports.sourceEffectiveness[0]?.hireRate).toBe(100);
      expect(reports.departmentBreakdown[0]?.department).toBe('Engineering');
      expect(reports.recruiterWorkload[0]?.offersSent).toBe(1);
    });

    it('initializes settings when missing, updates settings, and blocks deactivating system stages', async () => {
      vi.spyOn(recruitmentExtendedRepository, 'getSettings')
        .mockResolvedValueOnce(null)
        .mockResolvedValue(baseSettings);
      const insertSpy = vi
        .spyOn(recruitmentExtendedRepository, 'insertSettings')
        .mockResolvedValue(undefined);
      const updateSettingsSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateSettings')
        .mockResolvedValue(undefined);

      const initial = await service.getSettings(tenantId, companyId);
      expect(initial.offerCodePrefix).toBe('OFF-');
      expect(insertSpy).toHaveBeenCalledTimes(1);

      await service.updateSettings(
        tenantId,
        companyId,
        { requisitionSlaDays: 21, offerApprovalRequired: false },
        actor,
      );
      expect(updateSettingsSpy).toHaveBeenCalledWith(
        tenantId,
        companyId,
        expect.objectContaining({
          requisitionSlaDays: 21,
          offerApprovalRequired: false,
          updatedByUserId: actor.userId,
        }),
      );

      vi.spyOn(recruitmentRepository, 'listStages').mockResolvedValue(sampleStages);
      const updateStageSpy = vi
        .spyOn(recruitmentExtendedRepository, 'updateStage')
        .mockResolvedValue(undefined);

      await expect(
        service.updateStage(tenantId, companyId, 'stg_applied', { isActive: false }),
      ).rejects.toThrow('System pipeline stages cannot be deactivated');

      await service.updateStage(tenantId, companyId, 'stg_screening', {
        name: 'Initial Screen',
        isActive: false,
      });
      expect(updateStageSpy).toHaveBeenCalledWith(tenantId, companyId, 'stg_screening', {
        name: 'Initial Screen',
        isActive: false,
      });
    });
  });

  // ===========================================================================
  // 6. Extended Routes, RBAC & Context Validation
  // ===========================================================================
  describe('6. Extended Routes, RBAC & Context Validation', () => {
    function buildApp(permissions: string[], withContext = true) {
      const app = express();
      app.use(express.json());
      app.use((req, _res, next) => {
        req.user = {
          id: actor.userId,
          email: actor.email,
        } as NonNullable<express.Request['user']>;
        if (withContext) {
          req.companyContext = {
            tenantId,
            companyId,
          } as NonNullable<express.Request['companyContext']>;
        }
        req.access = {
          tenantId,
          tenantName: 'BEZENT Test Tenant',
          companyId,
          companyName: 'BEZENT Test Company',
          companyCode: 'BEZ',
          isMember: true,
          isPlatformOversight: false,
          roles: [
            {
              id: 'role_hr',
              code: 'hr_manager',
              name: 'HR Manager',
              isSystem: true,
              moduleCode: 'hrms',
            },
          ],
          permissions,
          enabledModules: ['hrms'],
          essEligible: true,
          employeeId: 'emp_hr_01',
          workspaces: ['hrms'],
        };
        next();
      });
      app.use('/api/v1', recruitmentRouter);
      app.use(errorHandler);
      return app;
    }

    it('routes offers, assessments, talent-pool, overview, reports, settings, and stages', async () => {
      const app = buildApp([
        'hrms.recruitment.view',
        'hrms.recruitment.applications_manage',
        'hrms.recruitment.interviews_manage',
        'hrms.recruitment.candidates_view',
        'hrms.recruitment.candidates_manage',
        'hrms.recruitment.requisitions_manage',
      ]);

      vi.spyOn(recruitmentExtendedService, 'listOffers').mockResolvedValue([sampleOffer]);
      vi.spyOn(recruitmentExtendedService, 'createOffer').mockResolvedValue(sampleOffer);
      vi.spyOn(recruitmentExtendedService, 'assignAssessment').mockResolvedValue(sampleAssessment);
      vi.spyOn(recruitmentExtendedService, 'gradeAssessment').mockResolvedValue({
        ...sampleAssessment,
        status: 'evaluated',
        score: 90,
      });
      vi.spyOn(recruitmentExtendedService, 'listTalentPool').mockResolvedValue([sampleTalent]);
      vi.spyOn(recruitmentExtendedService, 'reEngageTalent').mockResolvedValue({
        ...sampleTalent,
        status: 're_engaged',
      });
      vi.spyOn(recruitmentExtendedService, 'getSettings').mockResolvedValue(baseSettings);
      vi.spyOn(recruitmentExtendedService, 'updateStage').mockResolvedValue(sampleStages);

      const offersRes = await request(app).get('/api/v1/hrms/recruitment/offers');
      expect(offersRes.status).toBe(200);
      expect(offersRes.body.data).toHaveLength(1);

      const createOfferRes = await request(app).post('/api/v1/hrms/recruitment/offers').send({});
      expect(createOfferRes.status).toBe(201);

      const assignAsmtRes = await request(app)
        .post('/api/v1/hrms/recruitment/assessments')
        .send({});
      expect(assignAsmtRes.status).toBe(201);

      const gradeAsmtRes = await request(app)
        .post(`/api/v1/hrms/recruitment/assessments/${sampleAssessment.id}/grade`)
        .send({ score: 90, decision: 'passed' });
      expect(gradeAsmtRes.status).toBe(200);
      expect(gradeAsmtRes.body.data.score).toBe(90);

      const talentRes = await request(app).get('/api/v1/hrms/recruitment/talent-pool');
      expect(talentRes.status).toBe(200);

      const reEngageRes = await request(app)
        .post(`/api/v1/hrms/recruitment/talent-pool/${sampleTalent.id}/re-engage`)
        .send({});
      expect(reEngageRes.status).toBe(200);
      expect(reEngageRes.body.data.status).toBe('re_engaged');

      const settingsRes = await request(app).get('/api/v1/hrms/recruitment/settings');
      expect(settingsRes.status).toBe(200);

      const stageRes = await request(app)
        .patch('/api/v1/hrms/recruitment/stages/stg_screening')
        .send({ name: 'Phone Screen' });
      expect(stageRes.status).toBe(200);
    });

    it('rejects unauthorized roles with 403 and missing company context with 400', async () => {
      const viewOnlyApp = buildApp(['hrms.recruitment.view']);

      expect(
        (await request(viewOnlyApp).post('/api/v1/hrms/recruitment/offers').send({})).status,
      ).toBe(403);
      expect(
        (await request(viewOnlyApp).post('/api/v1/hrms/recruitment/assessments').send({})).status,
      ).toBe(403);
      expect((await request(viewOnlyApp).get('/api/v1/hrms/recruitment/talent-pool')).status).toBe(
        403,
      );
      expect(
        (await request(viewOnlyApp).put('/api/v1/hrms/recruitment/settings').send({})).status,
      ).toBe(403);

      const noCtxApp = buildApp(['hrms.recruitment.view'], false);
      const res = await request(noCtxApp).get('/api/v1/hrms/recruitment/offers');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CONTEXT_MISSING');
    });
  });
});
