import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq, inArray, like } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb, pingDatabase } from '../../../db/connection.js';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import { claimOnce } from '../../../platform/security/publicRateLimiter.js';
import { HiringRemindersService } from '../recruitment/service/hiringReminders.service.js';
import {
  candidateApplications,
  candidates,
  emailOutbox,
  employeeNotifications,
  employees,
  jobPostings,
  jobRequisitions,
  rateLimitBuckets,
  recruitmentActivities,
  recruitmentAssessments,
  recruitmentInterviews,
  recruitmentOnboardings,
  recruitmentStages,
} from '../../../db/schema.js';

/**
 * Hiring settings are enforced end to end against MySQL: requisition fill and
 * auto-close, the scorecard gate, pipeline stage edits, and the daily reminders
 * (each sent once, however often the job runs).
 */
describe('Hiring settings enforcement (MySQL)', { timeout: 45_000 }, () => {
  const app = createApp();
  let hrms: ReturnType<typeof request.agent>;
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  let companyId: string;
  let originalSettings: Record<string, unknown>;
  let panelEmployeeId: string;
  const requisitionIds: string[] = [];
  const candidateIds: string[] = [];
  const applicationIds: string[] = [];
  let stageId: string;
  let originalStage: { name: string; stageOrder: number; badgeVariant: string };

  async function createOpenRequisition(openings: number): Promise<string> {
    const created = await hrms.post('/api/v1/hrms/recruitment/requisitions').send({
      jobTitle: `Settings Test ${run} ${requisitionIds.length}`,
      openings,
      status: 'pending_approval',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.data.id as string;
    requisitionIds.push(id);
    const approved = await hrms
      .post(`/api/v1/hrms/recruitment/requisitions/${id}/approval`)
      .send({ decision: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    return id;
  }

  async function createApplication(requisitionId: string, tag: string): Promise<string> {
    const cand = await hrms.post('/api/v1/hrms/recruitment/candidates').send({
      firstName: 'Settings',
      lastName: `${tag}${run}`,
      email: `settings.${tag}.${run}@example.com`,
    });
    expect(cand.status, JSON.stringify(cand.body)).toBe(201);
    candidateIds.push(cand.body.data.id);
    const appRes = await hrms
      .post('/api/v1/hrms/recruitment/applications')
      .send({ candidateId: cand.body.data.id, requisitionId });
    expect(appRes.status, JSON.stringify(appRes.body)).toBe(201);
    applicationIds.push(appRes.body.data.id);
    return appRes.body.data.id as string;
  }

  beforeAll(async () => {
    hrms = request.agent(app).set(await hrmsTestHeaders());
    if (!(await pingDatabase())) throw new Error('MySQL database is unreachable.');
    const settingsRes = await hrms.get('/api/v1/hrms/recruitment/settings');
    expect(settingsRes.status).toBe(200);
    originalSettings = settingsRes.body.data;
    companyId = settingsRes.body.data.companyId;
    const [emp] = await getDb()
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.companyId, companyId))
      .limit(1);
    if (!emp) throw new Error('The test company needs at least one employee.');
    panelEmployeeId = emp.id;
  });

  afterAll(async () => {
    const db = getDb();
    await hrms.put('/api/v1/hrms/recruitment/settings').send({
      autoCloseFilledRequisition: originalSettings.autoCloseFilledRequisition,
      requireScorecardBeforeMove: originalSettings.requireScorecardBeforeMove,
      notifyOnFeedbackOverdue: originalSettings.notifyOnFeedbackOverdue,
      assessmentAutoReminder: originalSettings.assessmentAutoReminder,
    });
    if (stageId && originalStage) {
      await db
        .update(recruitmentStages)
        .set(originalStage)
        .where(eq(recruitmentStages.id, stageId));
    }
    if (applicationIds.length > 0) {
      await db
        .delete(recruitmentOnboardings)
        .where(inArray(recruitmentOnboardings.applicationId, applicationIds));
      await db
        .delete(recruitmentAssessments)
        .where(inArray(recruitmentAssessments.applicationId, applicationIds));
      await db
        .delete(recruitmentInterviews)
        .where(inArray(recruitmentInterviews.applicationId, applicationIds));
      await db
        .delete(recruitmentActivities)
        .where(inArray(recruitmentActivities.applicationId, applicationIds));
      await db
        .delete(candidateApplications)
        .where(inArray(candidateApplications.id, applicationIds));
    }
    if (requisitionIds.length > 0) {
      await db.delete(jobPostings).where(inArray(jobPostings.requisitionId, requisitionIds));
      await db.delete(jobRequisitions).where(inArray(jobRequisitions.id, requisitionIds));
    }
    if (candidateIds.length > 0) {
      await db.delete(candidates).where(inArray(candidates.id, candidateIds));
    }
    await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.bucketKey, `%${run}%`));
  });

  it('fills and auto-closes a requisition with its live postings when the last opening is hired', async () => {
    await hrms.put('/api/v1/hrms/recruitment/settings').send({ autoCloseFilledRequisition: true });
    const reqId = await createOpenRequisition(1);
    const post = await hrms.post('/api/v1/hrms/recruitment/postings').send({
      requisitionId: reqId,
      title: `Settings Posting ${run}`,
      description: 'Auto-close test posting.',
      location: 'Chennai',
    });
    expect(post.status, JSON.stringify(post.body)).toBe(201);
    const pub = await hrms.post(`/api/v1/hrms/recruitment/postings/${post.body.data.id}/publish`);
    expect(pub.status, JSON.stringify(pub.body)).toBe(200);

    const appId = await createApplication(reqId, 'fill');
    const hired = await hrms
      .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
      .send({ stage: 'hired' });
    expect(hired.status, JSON.stringify(hired.body)).toBe(200);

    const [req] = await getDb()
      .select({ status: jobRequisitions.status, filledCount: jobRequisitions.filledCount })
      .from(jobRequisitions)
      .where(eq(jobRequisitions.id, reqId));
    expect(req).toMatchObject({ status: 'filled', filledCount: 1 });
    const [posting] = await getDb()
      .select({ status: jobPostings.status })
      .from(jobPostings)
      .where(eq(jobPostings.id, post.body.data.id));
    expect(posting?.status).toBe('closed');
  });

  it('holds a stage move until interviews already held have feedback', async () => {
    await hrms.put('/api/v1/hrms/recruitment/settings').send({ requireScorecardBeforeMove: true });
    const reqId = await createOpenRequisition(2);
    const appId = await createApplication(reqId, 'scorecard');
    const iv = await hrms.post('/api/v1/hrms/recruitment/interviews').send({
      applicationId: appId,
      roundName: `Scorecard Round ${run}`,
      scheduledDate: inDays(3),
      startTime: '10:00',
      panel: [{ employeeId: panelEmployeeId, interviewerName: 'Panel Member' }],
    });
    expect(iv.status, JSON.stringify(iv.body)).toBe(201);
    // Default length (45 minutes) applies without an end time
    expect(iv.body.data.endTime).toBe('10:45');

    // A future interview does not block; once held without feedback, it does
    const early = await hrms
      .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
      .send({ stage: 'screening' });
    expect(early.status, JSON.stringify(early.body)).toBe(200);
    await getDb()
      .update(recruitmentInterviews)
      .set({ status: 'completed' })
      .where(eq(recruitmentInterviews.id, iv.body.data.id));
    const blocked = await hrms
      .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
      .send({ stage: 'interview' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SCORECARD_REQUIRED');

    await getDb()
      .update(recruitmentInterviews)
      .set({ feedbackStatus: 'submitted' })
      .where(eq(recruitmentInterviews.id, iv.body.data.id));
    const moved = await hrms
      .post(`/api/v1/hrms/recruitment/applications/${appId}/stage`)
      .send({ stage: 'interview' });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
  });

  it('saves stage order and badge to their columns and refuses deactivation', async () => {
    const [stage] = await getDb()
      .select()
      .from(recruitmentStages)
      .where(
        and(eq(recruitmentStages.companyId, companyId), eq(recruitmentStages.code, 'screening')),
      )
      .limit(1);
    if (!stage) throw new Error('screening stage missing');
    stageId = stage.id;
    originalStage = {
      name: stage.name,
      stageOrder: stage.stageOrder,
      badgeVariant: stage.badgeVariant,
    };

    const res = await hrms
      .patch(`/api/v1/hrms/recruitment/stages/${stageId}`)
      .send({ stageOrder: 42, badgeVariant: 'warning' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [after] = await getDb()
      .select({ stageOrder: recruitmentStages.stageOrder, badge: recruitmentStages.badgeVariant })
      .from(recruitmentStages)
      .where(eq(recruitmentStages.id, stageId));
    expect(after).toEqual({ stageOrder: 42, badge: 'warning' });

    const deactivate = await hrms
      .patch(`/api/v1/hrms/recruitment/stages/${stageId}`)
      .send({ isActive: false });
    expect(deactivate.status).toBe(400);
    const badBadge = await hrms
      .patch(`/api/v1/hrms/recruitment/stages/${stageId}`)
      .send({ badgeVariant: 'purple' });
    expect(badBadge.status).toBe(400);
  });

  it('sends each reminder once, however many times the job runs', async () => {
    await hrms
      .put('/api/v1/hrms/recruitment/settings')
      .send({ notifyOnFeedbackOverdue: true, assessmentAutoReminder: true });
    const reqId = await createOpenRequisition(1);
    const appId = await createApplication(reqId, 'remind');
    const iv = await hrms.post('/api/v1/hrms/recruitment/interviews').send({
      applicationId: appId,
      roundName: `Reminder Round ${run}`,
      scheduledDate: inDays(2),
      startTime: '09:00',
      endTime: '10:00',
      panel: [{ employeeId: panelEmployeeId, interviewerName: 'Panel Member' }],
    });
    expect(iv.status, JSON.stringify(iv.body)).toBe(201);
    // Held three days ago, still no feedback: past the 24h SLA
    await getDb()
      .update(recruitmentInterviews)
      .set({ scheduledDate: inDays(-3) })
      .where(eq(recruitmentInterviews.id, iv.body.data.id));

    const [application] = await getDb()
      .select({ candidateId: candidateApplications.candidateId })
      .from(candidateApplications)
      .where(eq(candidateApplications.id, appId));
    const assign = await hrms.post('/api/v1/hrms/recruitment/assessments').send({
      candidateId: application!.candidateId,
      applicationId: appId,
      title: `Reminder Test ${run}`,
      type: 'coding_challenge',
      platform: 'HackerRank',
      testLink: 'https://example.com/test',
      dueDate: inDays(1),
    });
    expect(assign.status, JSON.stringify(assign.body)).toBe(201);

    const reminders = new HiringRemindersService();
    const first = await reminders.runOnce(Date.now(), { companyId });
    expect(first.feedbackOverdueNotices).toBeGreaterThanOrEqual(1);
    expect(first.assessmentReminders).toBeGreaterThanOrEqual(1);
    const second = await reminders.runOnce(Date.now(), { companyId });
    expect(second.feedbackOverdueNotices).toBe(0);
    expect(second.assessmentReminders).toBe(0);

    const notices = await getDb()
      .select({ id: employeeNotifications.id })
      .from(employeeNotifications)
      .where(
        and(
          eq(employeeNotifications.employeeId, panelEmployeeId),
          eq(employeeNotifications.title, 'Interview feedback overdue'),
          like(employeeNotifications.message, `%Reminder Round ${run}%`),
        ),
      );
    expect(notices).toHaveLength(1);
    const mails = await getDb()
      .select({ subject: emailOutbox.subject })
      .from(emailOutbox)
      .where(eq(emailOutbox.recipient, `settings.remind.${run}@example.com`));
    expect(mails.filter((m) => m.subject.startsWith('Reminder: '))).toHaveLength(1);

    await getDb()
      .delete(employeeNotifications)
      .where(like(employeeNotifications.message, `%${run}%`));
  });

  it('claimOnce grants a key to one claimant until it expires', async () => {
    const key = `test-claim:${run}`;
    const now = Date.now();
    expect(await claimOnce(key, 60_000, now)).toBe(true);
    expect(await claimOnce(key, 60_000, now)).toBe(false);
    // After expiry the key can be claimed again
    expect(await claimOnce(key, 60_000, now + 61_000)).toBe(true);
  });
});
