import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { inArray, eq } from 'drizzle-orm';
import {
  hrmsTestHeaders,
  hrmsTestHeadersForUser,
  removeHrmsTestAccess,
  signInForTest,
} from '../../../platform/__tests__/support/testSession.js';
import { createApp } from '../../../app/server/createApp.js';
import { getDb, pingDatabase } from '../../../db/connection.js';
import {
  auditLogs,
  candidateApplications,
  candidates,
  companies,
  emailOutbox,
  employeeLeaveBalances,
  employees,
  jobPostings,
  jobRequisitions,
  memberships,
  recruitmentActivities,
  recruitmentAssessments,
  recruitmentInterviews,
  recruitmentOffers,
  recruitmentOnboardings,
  recruitmentTalentPool,
  tenants,
  users,
} from '../../../db/schema.js';

/**
 * Complete Hiring lifecycle end-to-end against real MySQL through the real Express API:
 * Requisitions -> Postings -> Candidates -> Applications & Stages -> Interviews ->
 * Assessments -> Offers -> Talent Pool & Re-engage -> Onboarding Handoff -> Employee ->
 * Overview, Reports & Hiring Settings.
 */
describe(
  'Hiring & Recruitment complete lifecycle (end to end against MySQL)',
  { timeout: 45_000 },
  () => {
    const app = createApp();
    let hrms: ReturnType<typeof request.agent>;
    const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    /** ISO date `n` days from today; keeps date rules (expiry, scheduling) from going stale. */
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

    const createdRequisitionIds: string[] = [];
    const createdPostingIds: string[] = [];
    const createdCandidateIds: string[] = [];
    const createdApplicationIds: string[] = [];
    const createdInterviewIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdOfferIds: string[] = [];
    const createdTalentIds: string[] = [];
    const createdOnboardingIds: string[] = [];
    const createdEmployeeIds: string[] = [];

    let masters: {
      departments: { id: string; name: string }[];
      designations: { id: string; name: string }[];
      locations: { id: string; name: string }[];
    };
    let originalSettings: Record<string, unknown> | null = null;
    let reqId: string;
    let postingId: string;
    let candId: string;
    let candSecondaryId: string;
    let appId: string;
    let appSecondaryId: string;
    let interviewId: string;
    let interviewSecondaryId: string;
    let assessmentId: string;
    let offerId: string;
    let offerSecondaryId: string;
    let talentId: string;
    let onboardingId: string;
    let onboardingSecondaryId: string;
    let stageCustomId: string | null = null;
    let originalStageName: string | null = null;
    let isoCompanyId: string | null = null;
    let isoTenantId: string | null = null;
    let siblingCompanyId: string | null = null;

    beforeAll(async () => {
      hrms = request.agent(app).set(await hrmsTestHeaders());
      if (!(await pingDatabase())) throw new Error('MySQL database is unreachable.');
      const mastersRes = await hrms.get('/api/v1/hrms/organization/masters');
      expect(mastersRes.status, JSON.stringify(mastersRes.body)).toBe(200);
      masters = mastersRes.body.data;

      const settingsRes = await hrms.get('/api/v1/hrms/recruitment/settings');
      if (settingsRes.status === 200) {
        originalSettings = settingsRes.body.data;
      }
    });

    afterAll(async () => {
      const db = getDb();

      if (originalSettings) {
        await hrms.put('/api/v1/hrms/recruitment/settings').send({
          requisitionSlaDays: originalSettings.requisitionSlaDays,
          offerApprovalRequired: originalSettings.offerApprovalRequired,
        });
      }
      if (stageCustomId && originalStageName) {
        await hrms.patch(`/api/v1/hrms/recruitment/stages/${stageCustomId}`).send({
          name: originalStageName,
        });
      }

      if (createdOfferIds.length > 0) {
        await db.delete(recruitmentOffers).where(inArray(recruitmentOffers.id, createdOfferIds));
      }
      if (createdAssessmentIds.length > 0) {
        await db
          .delete(recruitmentAssessments)
          .where(inArray(recruitmentAssessments.id, createdAssessmentIds));
      }
      if (createdTalentIds.length > 0) {
        await db
          .delete(recruitmentTalentPool)
          .where(inArray(recruitmentTalentPool.id, createdTalentIds));
      }
      if (createdOnboardingIds.length > 0) {
        await db
          .delete(recruitmentOnboardings)
          .where(inArray(recruitmentOnboardings.id, createdOnboardingIds));
      }
      if (createdInterviewIds.length > 0) {
        await db
          .delete(recruitmentInterviews)
          .where(inArray(recruitmentInterviews.id, createdInterviewIds));
      }
      if (createdApplicationIds.length > 0) {
        await db
          .delete(recruitmentActivities)
          .where(inArray(recruitmentActivities.applicationId, createdApplicationIds));
        await db
          .delete(candidateApplications)
          .where(inArray(candidateApplications.id, createdApplicationIds));
      }
      if (createdPostingIds.length > 0) {
        await db.delete(jobPostings).where(inArray(jobPostings.id, createdPostingIds));
      }
      if (createdRequisitionIds.length > 0) {
        await db.delete(jobRequisitions).where(inArray(jobRequisitions.id, createdRequisitionIds));
      }
      if (createdCandidateIds.length > 0) {
        await db.delete(candidates).where(inArray(candidates.id, createdCandidateIds));
      }
      if (createdEmployeeIds.length > 0) {
        await db
          .delete(employeeLeaveBalances)
          .where(inArray(employeeLeaveBalances.employeeId, createdEmployeeIds));
        await db.delete(employees).where(inArray(employees.id, createdEmployeeIds));
      }
      const provisionedUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, `hiring.primary.${run}@example.com`));
      if (provisionedUsers.length > 0) {
        const userIds = provisionedUsers.map((u) => u.id);
        await db.delete(memberships).where(inArray(memberships.userId, userIds));
        await db.delete(users).where(inArray(users.id, userIds));
      }
      if (siblingCompanyId) {
        await removeHrmsTestAccess([siblingCompanyId]);
        await db.delete(companies).where(eq(companies.id, siblingCompanyId));
      }
      if (isoCompanyId) {
        await removeHrmsTestAccess([isoCompanyId]);
        await db.delete(companies).where(eq(companies.id, isoCompanyId));
      }
      if (isoTenantId) {
        await db.delete(tenants).where(eq(tenants.id, isoTenantId));
      }
    });

    it('1. Requisitions & Job Postings: create, list, get, update, publish, and close', async () => {
      const createReq = await hrms.post('/api/v1/hrms/recruitment/requisitions').send({
        jobTitle: `DB Test Engineer ${run}`,
        departmentId: masters.departments[0]!.id,
        designationId: masters.designations[0]!.id,
        locationId: masters.locations[0]!.id,
        locationName: masters.locations[0]!.name,
        workplaceType: 'hybrid',
        employmentType: 'full_time',
        experienceLevel: 'senior',
        openings: 2,
        description: 'End-to-end DB hiring test requisition.',
        requirements: ['TypeScript', 'MySQL'],
        responsibilities: ['Ship reliable APIs'],
        skills: ['TypeScript', 'MySQL'],
        salaryMin: 1800000,
        salaryMax: 2600000,
        currency: 'INR',
        priority: 'high',
        status: 'pending_approval',
        targetCloseDate: inDays(180),
      });
      expect(createReq.status, JSON.stringify(createReq.body)).toBe(201);
      reqId = createReq.body.data.id;
      createdRequisitionIds.push(reqId);
      expect(createReq.body.data.status).toBe('pending_approval');

      const listReq = await hrms
        .get('/api/v1/hrms/recruitment/requisitions')
        .query({ search: run, limit: 20 });
      expect(listReq.status).toBe(200);
      expect(listReq.body.data.map((r: { id: string }) => r.id)).toContain(reqId);

      const getReq = await hrms.get(`/api/v1/hrms/recruitment/requisitions/${reqId}`);
      expect(getReq.status).toBe(200);
      expect(getReq.body.data.jobTitle).toContain(run);

      const updReq = await hrms
        .patch(`/api/v1/hrms/recruitment/requisitions/${reqId}`)
        .send({ openings: 3 });
      expect(updReq.status).toBe(200);
      expect(updReq.body.data.openings).toBe(3);

      // Approval is required by default: nothing opens or goes live without it
      const openDirect = await hrms
        .patch(`/api/v1/hrms/recruitment/requisitions/${reqId}`)
        .send({ status: 'open' });
      expect(openDirect.status).toBe(400);
      expect(openDirect.body.error.code).toBe('REQUISITION_APPROVAL_REQUIRED');

      const createPost = await hrms.post('/api/v1/hrms/recruitment/postings').send({
        requisitionId: reqId,
        title: `DB Test Posting ${run}`,
        description: 'Public careers posting for integration test.',
        location: masters.locations[0]!.name,
        workplaceType: 'hybrid',
        employmentType: 'full_time',
      });
      expect(createPost.status, JSON.stringify(createPost.body)).toBe(201);
      postingId = createPost.body.data.id;
      createdPostingIds.push(postingId);

      const earlyPublish = await hrms.post(
        `/api/v1/hrms/recruitment/postings/${postingId}/publish`,
      );
      expect(earlyPublish.status).toBe(400);
      expect(earlyPublish.body.error.code).toBe('REQUISITION_NOT_OPEN');

      const approveReq = await hrms
        .post(`/api/v1/hrms/recruitment/requisitions/${reqId}/approval`)
        .send({ decision: 'approved', comments: 'Budget confirmed' });
      expect(approveReq.status, JSON.stringify(approveReq.body)).toBe(200);
      expect(approveReq.body.data.status).toBe('open');
      const approvedAgain = await hrms
        .post(`/api/v1/hrms/recruitment/requisitions/${reqId}/approval`)
        .send({ decision: 'approved' });
      expect(approvedAgain.body.error.code).toBe('REQUISITION_NOT_PENDING_APPROVAL');

      const pubPost = await hrms.post(`/api/v1/hrms/recruitment/postings/${postingId}/publish`);
      expect(pubPost.status, JSON.stringify(pubPost.body)).toBe(200);
      expect(pubPost.body.data.status).toBe('published');

      const listPost = await hrms.get('/api/v1/hrms/recruitment/postings');
      expect(listPost.status).toBe(200);
      expect(listPost.body.data.map((p: { id: string }) => p.id)).toContain(postingId);

      const getPost = await hrms.get(`/api/v1/hrms/recruitment/postings/${postingId}`);
      expect(getPost.status).toBe(200);

      const closePost = await hrms.post(`/api/v1/hrms/recruitment/postings/${postingId}/close`);
      expect(closePost.status).toBe(200);
      expect(closePost.body.data.status).toBe('closed');
    });

    it('2. Candidates & Applications: create, update, stage changes, notes, activities, reject, withdraw', async () => {
      const c1 = await hrms.post('/api/v1/hrms/recruitment/candidates').send({
        firstName: 'Hiring',
        lastName: `Primary${run}`,
        email: `hiring.primary.${run}@example.com`,
        phone: '+919876500001',
        location: 'Bengaluru',
        skills: ['TypeScript', 'React'],
        source: 'referral',
        totalExperienceYears: 5,
      });
      expect(c1.status, JSON.stringify(c1.body)).toBe(201);
      candId = c1.body.data.id;
      createdCandidateIds.push(candId);

      const c2 = await hrms.post('/api/v1/hrms/recruitment/candidates').send({
        firstName: 'Hiring',
        lastName: `Secondary${run}`,
        email: `hiring.secondary.${run}@example.com`,
        source: 'linkedin',
      });
      expect(c2.status, JSON.stringify(c2.body)).toBe(201);
      candSecondaryId = c2.body.data.id;
      createdCandidateIds.push(candSecondaryId);

      const listCand = await hrms
        .get('/api/v1/hrms/recruitment/candidates')
        .query({ search: run, limit: 20 });
      expect(listCand.status).toBe(200);
      expect(listCand.body.data.length).toBeGreaterThanOrEqual(2);

      const getCand = await hrms.get(`/api/v1/hrms/recruitment/candidates/${candId}`);
      expect(getCand.status).toBe(200);

      const updCand = await hrms
        .patch(`/api/v1/hrms/recruitment/candidates/${candId}`)
        .send({ currentCompany: 'BEZENT Test Labs' });
      expect(updCand.status).toBe(200);
      expect(updCand.body.data.currentCompany).toBe('BEZENT Test Labs');

      const a1 = await hrms.post('/api/v1/hrms/recruitment/applications').send({
        candidateId: candId,
        requisitionId: reqId,
      });
      expect(a1.status, JSON.stringify(a1.body)).toBe(201);
      appId = a1.body.data.id;
      createdApplicationIds.push(appId);

      const a2 = await hrms.post('/api/v1/hrms/recruitment/applications').send({
        candidateId: candSecondaryId,
        requisitionId: reqId,
      });
      expect(a2.status, JSON.stringify(a2.body)).toBe(201);
      appSecondaryId = a2.body.data.id;
      createdApplicationIds.push(appSecondaryId);

      const listApps = await hrms
        .get('/api/v1/hrms/recruitment/applications')
        .query({ requisitionId: reqId });
      expect(listApps.status).toBe(200);
      expect(listApps.body.data.length).toBeGreaterThanOrEqual(2);

      const getApp = await hrms.get(`/api/v1/hrms/recruitment/applications/${appId}`);
      expect(getApp.status).toBe(200);

      const empList = await hrms.get('/api/v1/hrms/employees').query({ limit: 1 });
      const firstEmpId = (empList.body?.data?.[0] as { id?: string } | undefined)?.id;
      if (firstEmpId) {
        const assignRec = await hrms
          .post(`/api/v1/hrms/recruitment/applications/${appId}/recruiter`)
          .send({ recruiterId: firstEmpId });
        expect(assignRec.status, JSON.stringify(assignRec.body)).toBe(200);
        expect(assignRec.body.data.assignedRecruiterId).toBe(firstEmpId);
      }

      const moveStage = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
        .send({ stage: 'interview', notes: 'Advanced to technical interview' });
      expect(moveStage.status, JSON.stringify(moveStage.body)).toBe(200);
      expect(moveStage.body.data.stage).toBe('interview');

      const addNote = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${appId}/notes`)
        .send({ title: 'Recruiter Note', content: 'Verified portfolio.' });
      expect(addNote.status, JSON.stringify(addNote.body)).toBe(201);

      const acts = await hrms.get(`/api/v1/hrms/recruitment/applications/${appId}/activities`);
      expect(acts.status).toBe(200);
      expect(acts.body.data.length).toBeGreaterThanOrEqual(2);

      const rej = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${appSecondaryId}/reject`)
        .send({ reason: 'Skill mismatch' });
      expect(rej.status, JSON.stringify(rej.body)).toBe(200);
      expect(rej.body.data.status).toBe('rejected');
    });

    it('3. Interviews: schedule, list, get, reschedule, record feedback, and cancel', async () => {
      const iv1 = await hrms.post('/api/v1/hrms/recruitment/interviews').send({
        applicationId: appId,
        roundName: `Tech Round ${run}`,
        interviewType: 'technical',
        scheduledDate: inDays(5),
        startTime: '10:00',
        endTime: '11:00',
        panel: [{ interviewerName: 'Lakshmi', interviewerEmail: 'lakshmi@bezent.test' }],
      });
      expect(iv1.status, JSON.stringify(iv1.body)).toBe(201);
      interviewId = iv1.body.data.id;
      createdInterviewIds.push(interviewId);

      const iv2 = await hrms.post('/api/v1/hrms/recruitment/interviews').send({
        applicationId: appId,
        roundName: `Secondary Cancel Round ${run}`,
        interviewType: 'screening',
        scheduledDate: inDays(6),
        startTime: '14:00',
        endTime: '14:30',
        panel: [{ interviewerName: 'Arjun' }],
      });
      expect(iv2.status, JSON.stringify(iv2.body)).toBe(201);
      interviewSecondaryId = iv2.body.data.id;
      createdInterviewIds.push(interviewSecondaryId);

      const listIv = await hrms
        .get('/api/v1/hrms/recruitment/interviews')
        .query({ applicationId: appId });
      expect(listIv.status).toBe(200);
      expect(listIv.body.data.length).toBeGreaterThanOrEqual(2);

      const getIv = await hrms.get(`/api/v1/hrms/recruitment/interviews/${interviewId}`);
      expect(getIv.status).toBe(200);

      const resched = await hrms
        .post(`/api/v1/hrms/recruitment/interviews/${interviewId}/reschedule`)
        .send({
          scheduledDate: inDays(7),
          startTime: '11:00',
          endTime: '12:00',
          reason: 'Panel conflict',
        });
      expect(resched.status, JSON.stringify(resched.body)).toBe(200);
      expect(resched.body.data.scheduledDate).toBe(inDays(7));

      const fb = await hrms
        .post(`/api/v1/hrms/recruitment/interviews/${interviewId}/feedback`)
        .send({ recommendation: 'strong_hire', score: 5, notes: 'Excellent architecture depth.' });
      expect(fb.status, JSON.stringify(fb.body)).toBe(200);
      expect(fb.body.data.feedbackStatus).toBe('submitted');

      const cancel = await hrms
        .post(`/api/v1/hrms/recruitment/interviews/${interviewSecondaryId}/cancel`)
        .send({ reason: 'No longer needed' });
      expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
      expect(cancel.body.data.status).toBe('cancelled');
    });

    it('4. Assessments: assign, list, get, submit, and grade', async () => {
      const assign = await hrms.post('/api/v1/hrms/recruitment/assessments').send({
        candidateId: candId,
        applicationId: appId,
        jobRequisitionId: reqId,
        title: `API Challenge ${run}`,
        type: 'coding_challenge',
        platform: 'GitHub Classroom',
        dueDate: inDays(10),
        evaluatorName: 'Arjun',
        maxScore: 100,
      });
      expect(assign.status, JSON.stringify(assign.body)).toBe(201);
      assessmentId = assign.body.data.id;
      createdAssessmentIds.push(assessmentId);

      const list = await hrms.get('/api/v1/hrms/recruitment/assessments').query({ search: run });
      expect(list.status).toBe(200);
      expect(list.body.data.map((a: { id: string }) => a.id)).toContain(assessmentId);

      const get = await hrms.get(`/api/v1/hrms/recruitment/assessments/${assessmentId}`);
      expect(get.status).toBe(200);

      const submit = await hrms
        .patch(`/api/v1/hrms/recruitment/assessments/${assessmentId}/submit`)
        .send({ submissionUrl: 'https://github.com/test/pr/1', submissionNotes: 'Done' });
      expect(submit.status, JSON.stringify(submit.body)).toBe(200);
      expect(submit.body.data.status).toBe('submitted');

      const grade = await hrms
        .post(`/api/v1/hrms/recruitment/assessments/${assessmentId}/grade`)
        .send({
          score: 91,
          decision: 'passed',
          feedback: 'Clean test coverage',
          criteriaScores: [{ name: 'Design', score: 23, maxScore: 25 }],
        });
      expect(grade.status, JSON.stringify(grade.body)).toBe(200);
      expect(grade.body.data.status).toBe('evaluated');
      expect(grade.body.data.score).toBe(91);
    });

    it('5. Job Offers: separation of duties, approval chain, send, accept (hires), reject -> resubmit, decline', async () => {
      await hrms.put('/api/v1/hrms/recruitment/settings').send({ offerApprovalRequired: true });
      const approverOne = request
        .agent(app)
        .set(await hrmsTestHeadersForUser('offer_approver_one'));
      const approverTwo = request
        .agent(app)
        .set(await hrmsTestHeadersForUser('offer_approver_two'));

      const createOff = await hrms.post('/api/v1/hrms/recruitment/offers').send({
        candidateId: candId,
        applicationId: appId,
        jobRequisitionId: reqId,
        jobTitle: `DB Test Engineer ${run}`,
        department: 'Engineering',
        designationLevel: 'L5',
        currency: 'INR',
        compensation: {
          basePay: 1600000,
          houseRentAllowance: 640000,
          specialAllowance: 200000,
          performanceBonus: 160000,
          stockOptionsValue: 200000,
          totalCtc: 2800000,
        },
        expiryDate: inDays(30),
        targetJoiningDate: inDays(60),
      });
      expect(createOff.status, JSON.stringify(createOff.body)).toBe(201);
      offerId = createOff.body.data.id;
      createdOfferIds.push(offerId);
      expect(createOff.body.data.status).toBe('pending_approval');
      expect(createOff.body.data.compensation.hra).toBe(640000);
      expect(createOff.body.data.compensation.equityGrantValue).toBe(200000);

      const listOff = await hrms.get('/api/v1/hrms/recruitment/offers').query({ search: run });
      expect(listOff.status).toBe(200);
      expect(listOff.body.data.map((o: { id: string }) => o.id)).toContain(offerId);

      const getOff = await hrms.get(`/api/v1/hrms/recruitment/offers/${offerId}`);
      expect(getOff.status).toBe(200);

      // The creator cannot approve their own offer, and it cannot be sent before approval
      const selfApprove = await hrms
        .post(`/api/v1/hrms/recruitment/offers/${offerId}/approve`)
        .send({ decision: 'approved' });
      expect(selfApprove.status, JSON.stringify(selfApprove.body)).toBe(403);
      expect(selfApprove.body.error.code).toBe('OFFER_SELF_APPROVAL');

      const earlySend = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerId}/send`);
      expect(earlySend.status).toBe(400);

      const ap1 = await approverOne
        .post(`/api/v1/hrms/recruitment/offers/${offerId}/approve`)
        .send({ decision: 'approved', comments: 'HM ok' });
      expect(ap1.status, JSON.stringify(ap1.body)).toBe(200);
      expect(ap1.body.data.status).toBe('pending_approval');
      expect(ap1.body.data.approvalChain[0].approverUserId).toBe(
        'usr_hrms_test_offer_approver_one',
      );

      // One person cannot clear both steps
      const ap1Again = await approverOne
        .post(`/api/v1/hrms/recruitment/offers/${offerId}/approve`)
        .send({ decision: 'approved' });
      expect(ap1Again.status).toBe(403);
      expect(ap1Again.body.error.code).toBe('OFFER_DUPLICATE_APPROVER');

      const ap2 = await approverTwo
        .post(`/api/v1/hrms/recruitment/offers/${offerId}/approve`)
        .send({ decision: 'approved', comments: 'HR ok' });
      expect(ap2.status, JSON.stringify(ap2.body)).toBe(200);
      expect(ap2.body.data.status).toBe('approved');

      const earlyAccept = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerId}/accept`);
      expect(earlyAccept.status).toBe(400);

      const sent = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerId}/send`);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      expect(sent.body.data.status).toBe('sent');

      const acc = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerId}/accept`);
      expect(acc.status, JSON.stringify(acc.body)).toBe(200);
      expect(acc.body.data.status).toBe('accepted');

      // Acceptance hires the linked application
      const hiredApp = await hrms.get(`/api/v1/hrms/recruitment/applications/${appId}`);
      expect(hiredApp.status).toBe(200);
      expect(hiredApp.body.data.status).toBe('hired');
      expect(hiredApp.body.data.stage).toBe('hired');

      // The hire counts toward the requisition (3 openings: it stays open)
      const [reqAfterHire] = await getDb()
        .select({ filledCount: jobRequisitions.filledCount, status: jobRequisitions.status })
        .from(jobRequisitions)
        .where(eq(jobRequisitions.id, reqId));
      expect(reqAfterHire).toMatchObject({ filledCount: 1, status: 'open' });

      // Sending the offer emailed the candidate (dev outbox transport)
      const offerMail = await getDb()
        .select({ subject: emailOutbox.subject })
        .from(emailOutbox)
        .where(eq(emailOutbox.recipient, sent.body.data.candidateEmail));
      expect(offerMail.map((m) => m.subject)).toContain(
        `Your offer for ${sent.body.data.jobTitle}`,
      );

      // Secondary offer: rejected step returns it to draft; it must be resubmitted, not sent
      const off2 = await hrms.post('/api/v1/hrms/recruitment/offers').send({
        candidateId: candSecondaryId,
        jobRequisitionId: reqId,
        jobTitle: `DB Test Offer 2 ${run}`,
        compensation: { basePay: 1000000, totalCtc: 1000000 },
        expiryDate: inDays(30),
        targetJoiningDate: inDays(60),
      });
      expect(off2.status).toBe(201);
      offerSecondaryId = off2.body.data.id;
      createdOfferIds.push(offerSecondaryId);

      const rejectStep = await approverOne
        .post(`/api/v1/hrms/recruitment/offers/${offerSecondaryId}/approve`)
        .send({ decision: 'rejected', comments: 'Revise CTC' });
      expect(rejectStep.status, JSON.stringify(rejectStep.body)).toBe(200);
      expect(rejectStep.body.data.status).toBe('draft');

      const bypass = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerSecondaryId}/send`);
      expect(bypass.status).toBe(400);
      expect(bypass.body.error.code).toBe('OFFER_NOT_APPROVED');

      const resubmit = await hrms.post(
        `/api/v1/hrms/recruitment/offers/${offerSecondaryId}/submit`,
      );
      expect(resubmit.status, JSON.stringify(resubmit.body)).toBe(200);
      expect(resubmit.body.data.status).toBe('pending_approval');

      for (const approver of [approverOne, approverTwo]) {
        const res = await approver
          .post(`/api/v1/hrms/recruitment/offers/${offerSecondaryId}/approve`)
          .send({ decision: 'approved' });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
      }
      const sent2 = await hrms.post(`/api/v1/hrms/recruitment/offers/${offerSecondaryId}/send`);
      expect(sent2.status, JSON.stringify(sent2.body)).toBe(200);

      const dec = await hrms
        .post(`/api/v1/hrms/recruitment/offers/${offerSecondaryId}/decline`)
        .send({ reason: 'Candidate chose competing offer' });
      expect(dec.status).toBe(200);
      expect(dec.body.data.status).toBe('declined');

      const audit = await getDb()
        .select({ action: auditLogs.action })
        .from(auditLogs)
        .where(inArray(auditLogs.targetId, [offerId, offerSecondaryId]));
      const actions = audit.map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'recruitment_offer_created',
          'recruitment_offer_approved',
          'recruitment_offer_rejected',
          'recruitment_offer_submitted',
          'recruitment_offer_sent',
          'recruitment_offer_accepted',
          'recruitment_offer_declined',
        ]),
      );
    });

    it('6. Talent Pool: create, list, get, touchpoints, consent, and transactional re-engage', async () => {
      const tp = await hrms.post('/api/v1/hrms/recruitment/talent-pool').send({
        fullName: `Hiring Secondary${run}`,
        email: `hiring.secondary.${run}@example.com`,
        source: 'silver_medalist',
        primaryRole: 'Backend Engineer',
        skills: ['TypeScript', 'MySQL'],
        tags: ['silver_medalist'],
        experienceYears: 4,
      });
      expect(tp.status, JSON.stringify(tp.body)).toBe(201);
      talentId = tp.body.data.id;
      createdTalentIds.push(talentId);

      const listTp = await hrms.get('/api/v1/hrms/recruitment/talent-pool').query({ search: run });
      expect(listTp.status).toBe(200);
      expect(listTp.body.data.map((t: { id: string }) => t.id)).toContain(talentId);

      const getTp = await hrms.get(`/api/v1/hrms/recruitment/talent-pool/${talentId}`);
      expect(getTp.status).toBe(200);

      const touch = await hrms
        .post(`/api/v1/hrms/recruitment/talent-pool/${talentId}/touchpoints`)
        .send({ type: 'call', summary: 'Checked availability for Q1' });
      expect(touch.status).toBe(200);
      expect(touch.body.data.engagementHistory).toHaveLength(1);

      const consent = await hrms
        .patch(`/api/v1/hrms/recruitment/talent-pool/${talentId}/consent`)
        .send({ consentStatus: 'active_consent', consentExpiryDate: inDays(365) });
      expect(consent.status).toBe(200);

      const reEng = await hrms
        .post(`/api/v1/hrms/recruitment/talent-pool/${talentId}/re-engage`)
        .send({
          targetJobId: reqId,
          fastTrackStage: 'screening',
          outreachChannel: 'email',
          outreachMessage: 'Fast-tracking you for our new opening!',
        });
      expect(reEng.status, JSON.stringify(reEng.body)).toBe(200);
      expect(reEng.body.data.status).toBe('re_engaged');

      // One application per (candidate, requisition): re-engaging into the requisition the
      // candidate was rejected from reopens that application. Track it and exercise withdraw.
      const appsAfter = await hrms
        .get('/api/v1/hrms/recruitment/applications')
        .query({ candidateId: candSecondaryId, requisitionId: reqId });
      let reEngagedAppId: string | null = null;
      for (const a of appsAfter.body.data as Array<{ id: string; status: string }>) {
        if (!createdApplicationIds.includes(a.id)) createdApplicationIds.push(a.id);
        if (a.status === 'active') reEngagedAppId = a.id;
      }
      expect(reEngagedAppId).toBeTruthy();
      const withdrawRes = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${reEngagedAppId}/withdraw`)
        .send({ reason: 'Candidate deferred start quarter' });
      expect(withdrawRes.status, JSON.stringify(withdrawRes.body)).toBe(200);
      expect(withdrawRes.body.data.status).toBe('withdrawn');
    });

    it('7. Onboarding Handoff -> Workforce Employee creation -> Overview, Reports, Settings & Stages', async () => {
      // The primary application was hired when its offer was accepted (test 5);
      // a finalized application cannot be moved again.
      const hiredMove = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
        .send({ stage: 'hired', notes: 'Accepted offer' });
      expect(hiredMove.status, JSON.stringify(hiredMove.body)).toBe(400);
      expect(hiredMove.body.error.code).toBe('APPLICATION_FINALIZED');

      const init = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${appId}/initiate-onboarding`)
        .send({
          targetJoiningDate: inDays(60),
          departmentId: masters.departments[0]!.id,
          designationId: masters.designations[0]!.id,
          locationId: masters.locations[0]!.id,
          employmentType: 'full_time',
        });
      expect(init.status, JSON.stringify(init.body)).toBe(201);
      onboardingId = init.body.data.id;
      createdOnboardingIds.push(onboardingId);

      const listOnb = await hrms.get('/api/v1/hrms/recruitment/onboarding');
      expect(listOnb.status).toBe(200);

      const getOnb = await hrms.get(`/api/v1/hrms/recruitment/onboarding/${onboardingId}`);
      expect(getOnb.status).toBe(200);

      const revOnb = await hrms
        .put(`/api/v1/hrms/recruitment/onboarding/${onboardingId}`)
        .send({ status: 'ready_for_confirmation', notes: 'Verified docs' });
      expect(revOnb.status, JSON.stringify(revOnb.body)).toBe(200);

      const confOnb = await hrms
        .post(`/api/v1/hrms/recruitment/onboarding/${onboardingId}/confirm`)
        .send({ notes: 'Confirmed into Workforce' });
      expect(confOnb.status, JSON.stringify(confOnb.body)).toBe(200);
      expect(confOnb.body.data.status).toBe('completed');
      if (confOnb.body.data.createdEmployeeId) {
        createdEmployeeIds.push(confOnb.body.data.createdEmployeeId);
      }

      // Overview & Reports
      const ov = await hrms
        .get('/api/v1/hrms/recruitment/overview')
        .query({ departmentId: masters.departments[0]!.id });
      expect(ov.status, JSON.stringify(ov.body)).toBe(200);
      expect(ov.body.data.kpis).toBeDefined();
      expect(ov.body.data.trends.openings).toHaveLength(7);

      const rep = await hrms.get('/api/v1/hrms/recruitment/reports');
      expect(rep.status, JSON.stringify(rep.body)).toBe(200);
      expect(rep.body.data.summary.totalOffers).toBeGreaterThanOrEqual(2);

      // Settings & Stages
      const setRes = await hrms.get('/api/v1/hrms/recruitment/settings');
      expect(setRes.status).toBe(200);

      const updSet = await hrms
        .put('/api/v1/hrms/recruitment/settings')
        .send({ requisitionSlaDays: 45 });
      expect(updSet.status).toBe(200);
      expect(updSet.body.data.requisitionSlaDays).toBe(45);

      const stagesRes = await hrms.get('/api/v1/hrms/recruitment/stages');
      expect(stagesRes.status).toBe(200);
      const customStage = (
        stagesRes.body.data as Array<{ id: string; name: string; isSystem: boolean }>
      ).find((s) => !s.isSystem);
      if (customStage) {
        stageCustomId = customStage.id;
        originalStageName = customStage.name;
        const renameRes = await hrms
          .patch(`/api/v1/hrms/recruitment/stages/${customStage.id}`)
          .send({ name: `${customStage.name} Tested` });
        expect(renameRes.status, JSON.stringify(renameRes.body)).toBe(200);
      }

      // Secondary candidate + onboarding -> cancelOnboarding
      const c3 = await hrms.post('/api/v1/hrms/recruitment/candidates').send({
        firstName: 'Hiring',
        lastName: `CancelOnb${run}`,
        email: `hiring.cancel.${run}@example.com`,
        source: 'direct',
      });
      expect(c3.status).toBe(201);
      createdCandidateIds.push(c3.body.data.id);

      const a3 = await hrms.post('/api/v1/hrms/recruitment/applications').send({
        candidateId: c3.body.data.id,
        requisitionId: reqId,
      });
      expect(a3.status).toBe(201);
      createdApplicationIds.push(a3.body.data.id);

      const hire3 = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${a3.body.data.id}/stage`)
        .send({ stage: 'hired', notes: 'Hire for cancel onboarding test' });
      expect(hire3.status).toBe(200);

      const init2 = await hrms
        .post(`/api/v1/hrms/recruitment/applications/${a3.body.data.id}/initiate-onboarding`)
        .send({
          targetJoiningDate: inDays(75),
          departmentId: masters.departments[0]!.id,
          employmentType: 'full_time',
        });
      expect(init2.status).toBe(201);
      onboardingSecondaryId = init2.body.data.id;
      createdOnboardingIds.push(onboardingSecondaryId);

      const cancelOnb = await hrms
        .post(`/api/v1/hrms/recruitment/onboarding/${onboardingSecondaryId}/cancel`)
        .send({ reason: 'Position paused in DB test' });
      expect(cancelOnb.status, JSON.stringify(cancelOnb.body)).toBe(200);
      expect(cancelOnb.body.data.status).toBe('cancelled');

      // Negative / guard validations against real DB
      const missingOffer = await hrms.get('/api/v1/hrms/recruitment/offers/off_nonexistent_999');
      expect(missingOffer.status).toBe(404);

      const badGrade = await hrms
        .post(`/api/v1/hrms/recruitment/assessments/${assessmentId}/grade`)
        .send({ score: 999, decision: 'pass' });
      expect(badGrade.status).toBe(400);

      const dupConfirm = await hrms
        .post(`/api/v1/hrms/recruitment/onboarding/${onboardingId}/confirm`)
        .send({ notes: 'Duplicate confirm attempt' });
      expect(dupConfirm.status).toBe(409);

      const cancelledConfirm = await hrms
        .post(`/api/v1/hrms/recruitment/onboarding/${onboardingSecondaryId}/confirm`)
        .send({ notes: 'Cancelled confirm attempt' });
      expect(cancelledConfirm.status).toBe(400);

      // Close requisition
      const closeReq = await hrms
        .post(`/api/v1/hrms/recruitment/requisitions/${reqId}/close`)
        .send({ reason: 'Completed DB test' });
      expect(closeReq.status).toBe(200);
      expect(closeReq.body.data.status).toBe('closed');
    });

    it('8. Auth, RBAC, Cross-Company Isolation & Runtime Settings Enforcement', async () => {
      // Unauthenticated request -> 401
      const unauthRes = await request(app).get('/api/v1/hrms/recruitment/requisitions');
      expect(unauthRes.status).toBe(401);

      // Provisioned employee login lacks HR recruitment permissions -> 403
      const provisioned = await getDb()
        .select({ email: users.email })
        .from(users)
        .where(eq(users.email, `hiring.primary.${run}@example.com`));
      if (provisioned.length > 0) {
        const empSession = await signInForTest(provisioned[0]!.email);
        const empAgent = request.agent(app).set({
          authorization: `Bearer ${empSession.token}`,
          'x-company-id': 'comp_demo_01',
        });
        const rbacRes = await empAgent.get('/api/v1/hrms/recruitment/requisitions');
        expect(rbacRes.status).toBe(403);
      }

      // Cross-company isolation -> another tenant/company cannot read comp_demo_01 records
      isoTenantId = `tenant_hiring_iso_${run}`.slice(0, 48);
      isoCompanyId = `comp_hiring_iso_${run}`.slice(0, 48);
      const isoHeaders = await hrmsTestHeaders(isoCompanyId, isoTenantId);
      const isoAgent = request.agent(app).set(isoHeaders);

      expect((await isoAgent.get(`/api/v1/hrms/recruitment/requisitions/${reqId}`)).status).toBe(
        404,
      );
      expect((await isoAgent.get(`/api/v1/hrms/recruitment/offers/${offerId}`)).status).toBe(404);
      expect(
        (await isoAgent.get(`/api/v1/hrms/recruitment/assessments/${assessmentId}`)).status,
      ).toBe(404);
      expect((await isoAgent.get(`/api/v1/hrms/recruitment/talent-pool/${talentId}`)).status).toBe(
        404,
      );
      expect(
        (await isoAgent.get(`/api/v1/hrms/recruitment/onboarding/${onboardingId}`)).status,
      ).toBe(404);

      // A sibling company in the same tenant cannot see or edit this company's candidates
      siblingCompanyId = `comp_hiring_sib_${run}`.slice(0, 48);
      const siblingAgent = request
        .agent(app)
        .set(await hrmsTestHeaders(siblingCompanyId, 'tenant_demo_01'));
      expect((await siblingAgent.get(`/api/v1/hrms/recruitment/candidates/${candId}`)).status).toBe(
        404,
      );
      const siblingList = await siblingAgent
        .get('/api/v1/hrms/recruitment/candidates')
        .query({ search: run, limit: 100 });
      expect(siblingList.status).toBe(200);
      expect(siblingList.body.data.map((c: { id: string }) => c.id)).not.toContain(candId);
      const siblingEdit = await siblingAgent
        .patch(`/api/v1/hrms/recruitment/candidates/${candId}`)
        .send({ location: 'Elsewhere' });
      expect(siblingEdit.status).toBe(404);

      // Settings runtime enforcement: offerApprovalRequired = false skips approval chain
      const disableApp = await hrms
        .put('/api/v1/hrms/recruitment/settings')
        .send({ offerApprovalRequired: false });
      expect(disableApp.status).toBe(200);
      expect(disableApp.body.data.offerApprovalRequired).toBe(false);

      const directOfferRes = await hrms.post('/api/v1/hrms/recruitment/offers').send({
        candidateId: candSecondaryId,
        jobRequisitionId: reqId,
        jobTitle: `DB Test Direct Offer ${run}`,
        compensation: { basePay: 1100000, totalCtc: 1100000 },
        expiryDate: inDays(30),
        targetJoiningDate: inDays(60),
      });
      expect(directOfferRes.status, JSON.stringify(directOfferRes.body)).toBe(201);
      createdOfferIds.push(directOfferRes.body.data.id);
      expect(directOfferRes.body.data.status).toBe('approved');
      expect(directOfferRes.body.data.approvalChain).toEqual([]);

      const directSendRes = await hrms.post(
        `/api/v1/hrms/recruitment/offers/${directOfferRes.body.data.id}/send`,
      );
      expect(directSendRes.status).toBe(200);
      expect(directSendRes.body.data.status).toBe('sent');
    });
  },
);
