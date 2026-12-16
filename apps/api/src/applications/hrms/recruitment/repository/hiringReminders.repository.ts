import { and, eq, gte, inArray, lte, lt, ne } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  jobRequisitions,
  recruitmentAssessments,
  recruitmentInterviewInterviewers,
  recruitmentInterviews,
  recruitmentSettings,
  recruitmentTalentPool,
  type RecruitmentSettingsRow,
} from '../../../../db/schema.js';

export interface FeedbackAwaitingRow {
  id: string;
  roundName: string;
  scheduledDate: string;
  endTime: string;
  candidateFirstName: string;
  candidateLastName: string | null;
  recruiterId: string | null;
}

/** Reads for the daily hiring reminders job; every query is tenant and company scoped. */
export class HiringRemindersRepository {
  async listCompanySettings(): Promise<RecruitmentSettingsRow[]> {
    return getDb().select().from(recruitmentSettings);
  }

  /** Interviews dated in [fromDate, toDate] that still have no feedback. */
  async listInterviewsAwaitingFeedback(
    tenantId: string,
    companyId: string,
    fromDate: string,
    toDate: string,
  ): Promise<FeedbackAwaitingRow[]> {
    return getDb()
      .select({
        id: recruitmentInterviews.id,
        roundName: recruitmentInterviews.roundName,
        scheduledDate: recruitmentInterviews.scheduledDate,
        endTime: recruitmentInterviews.endTime,
        candidateFirstName: candidates.firstName,
        candidateLastName: candidates.lastName,
        recruiterId: jobRequisitions.recruiterId,
      })
      .from(recruitmentInterviews)
      .innerJoin(candidates, eq(candidates.id, recruitmentInterviews.candidateId))
      .innerJoin(
        candidateApplications,
        eq(candidateApplications.id, recruitmentInterviews.applicationId),
      )
      .innerJoin(jobRequisitions, eq(jobRequisitions.id, candidateApplications.requisitionId))
      .where(
        and(
          eq(recruitmentInterviews.tenantId, tenantId),
          eq(recruitmentInterviews.companyId, companyId),
          eq(recruitmentInterviews.feedbackStatus, 'pending'),
          inArray(recruitmentInterviews.status, [
            'scheduled',
            'in_progress',
            'completed',
            'rescheduled',
          ]),
          gte(recruitmentInterviews.scheduledDate, fromDate),
          lte(recruitmentInterviews.scheduledDate, toDate),
          eq(candidates.companyId, companyId),
          eq(candidateApplications.companyId, companyId),
          eq(jobRequisitions.companyId, companyId),
        ),
      );
  }

  async listPanelEmployeeIds(
    tenantId: string,
    companyId: string,
    interviewId: string,
  ): Promise<string[]> {
    const rows = await getDb()
      .select({ employeeId: recruitmentInterviewInterviewers.employeeId })
      .from(recruitmentInterviewInterviewers)
      .innerJoin(
        recruitmentInterviews,
        eq(recruitmentInterviews.id, recruitmentInterviewInterviewers.interviewId),
      )
      .where(
        and(
          eq(recruitmentInterviews.tenantId, tenantId),
          eq(recruitmentInterviews.companyId, companyId),
          eq(recruitmentInterviewInterviewers.interviewId, interviewId),
        ),
      );
    return rows.map((r) => r.employeeId).filter((id): id is string => Boolean(id));
  }

  /** Open assessments due on the given date, with the candidate's contact. */
  async listAssessmentsDueOn(tenantId: string, companyId: string, dueDate: string) {
    return getDb()
      .select({
        id: recruitmentAssessments.id,
        title: recruitmentAssessments.title,
        testLink: recruitmentAssessments.testLink,
        dueDate: recruitmentAssessments.dueDate,
        candidateEmail: candidates.email,
        candidateFirstName: candidates.firstName,
      })
      .from(recruitmentAssessments)
      .innerJoin(candidates, eq(candidates.id, recruitmentAssessments.candidateId))
      .where(
        and(
          eq(recruitmentAssessments.tenantId, tenantId),
          eq(recruitmentAssessments.companyId, companyId),
          eq(candidates.companyId, companyId),
          inArray(recruitmentAssessments.status, ['assigned', 'in_progress']),
          eq(recruitmentAssessments.dueDate, dueDate),
        ),
      );
  }

  /** Talent pool entries whose consent expires on the given date. */
  async listConsentExpiringOn(tenantId: string, companyId: string, expiryDate: string) {
    return getDb()
      .select({
        id: recruitmentTalentPool.id,
        fullName: recruitmentTalentPool.fullName,
        email: recruitmentTalentPool.email,
        consentExpiryDate: recruitmentTalentPool.consentExpiryDate,
      })
      .from(recruitmentTalentPool)
      .where(
        and(
          eq(recruitmentTalentPool.tenantId, tenantId),
          eq(recruitmentTalentPool.companyId, companyId),
          eq(recruitmentTalentPool.consentExpiryDate, expiryDate),
          ne(recruitmentTalentPool.consentStatus, 'consent_expired'),
        ),
      );
  }

  /** Keeps consent statuses current: expired before today, expiring up to soonDate. */
  async refreshConsentStatuses(
    tenantId: string,
    companyId: string,
    today: string,
    soonDate: string,
  ): Promise<void> {
    const db = getDb();
    const scope = and(
      eq(recruitmentTalentPool.tenantId, tenantId),
      eq(recruitmentTalentPool.companyId, companyId),
    );
    await db
      .update(recruitmentTalentPool)
      .set({ consentStatus: 'consent_expired' })
      .where(
        and(
          scope,
          lt(recruitmentTalentPool.consentExpiryDate, today),
          ne(recruitmentTalentPool.consentStatus, 'consent_expired'),
        ),
      );
    await db
      .update(recruitmentTalentPool)
      .set({ consentStatus: 'consent_expiring_soon' })
      .where(
        and(
          scope,
          gte(recruitmentTalentPool.consentExpiryDate, today),
          lte(recruitmentTalentPool.consentExpiryDate, soonDate),
          eq(recruitmentTalentPool.consentStatus, 'active_consent'),
        ),
      );
  }
}

export const hiringRemindersRepository = new HiringRemindersRepository();
