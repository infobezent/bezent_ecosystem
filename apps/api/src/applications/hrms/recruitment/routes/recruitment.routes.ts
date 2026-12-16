import { Router } from 'express';
import { RecruitmentController } from '../controller/recruitment.controller.js';
import { RecruitmentOnboardingController } from '../controller/recruitmentOnboarding.controller.js';
import { RecruitmentExtendedController } from '../controller/recruitmentExtended.controller.js';
import { requirePermission } from '../../../../platform/access/middleware/access.middleware.js';

export const recruitmentRouter = Router();
const controller = new RecruitmentController();
const onboardingController = new RecruitmentOnboardingController();
const extendedController = new RecruitmentExtendedController();

// -----------------------------------------------------------------------------
// Job Requisitions
// -----------------------------------------------------------------------------
recruitmentRouter.post(
  '/hrms/recruitment/requisitions',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.createRequisition,
);

recruitmentRouter.get(
  '/hrms/recruitment/requisitions',
  requirePermission('hrms.recruitment.view'),
  controller.listRequisitions,
);

recruitmentRouter.get(
  '/hrms/recruitment/requisitions/:id',
  requirePermission('hrms.recruitment.view'),
  controller.getRequisitionById,
);

recruitmentRouter.patch(
  '/hrms/recruitment/requisitions/:id',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.updateRequisition,
);

recruitmentRouter.post(
  '/hrms/recruitment/requisitions/:id/close',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.closeRequisition,
);

recruitmentRouter.post(
  '/hrms/recruitment/requisitions/:id/approval',
  requirePermission('hrms.recruitment.requisitions_approve'),
  controller.decideRequisitionApproval,
);

// -----------------------------------------------------------------------------
// Job Postings
// -----------------------------------------------------------------------------
recruitmentRouter.post(
  '/hrms/recruitment/postings',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.createJobPosting,
);

recruitmentRouter.get(
  '/hrms/recruitment/postings',
  requirePermission('hrms.recruitment.view'),
  controller.listJobPostings,
);

recruitmentRouter.get(
  '/hrms/recruitment/postings/:id',
  requirePermission('hrms.recruitment.view'),
  controller.getJobPostingById,
);

recruitmentRouter.post(
  '/hrms/recruitment/postings/:id/publish',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.publishJobPosting,
);

recruitmentRouter.post(
  '/hrms/recruitment/postings/:id/close',
  requirePermission('hrms.recruitment.requisitions_manage'),
  controller.closeJobPosting,
);

// -----------------------------------------------------------------------------
// Candidates
// -----------------------------------------------------------------------------
recruitmentRouter.post(
  '/hrms/recruitment/candidates',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.createCandidate,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/intake',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.submitCandidateIntake,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/bulk-item',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.submitBulkResumeItem,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/:id/parse/retry',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.retryCandidateParse,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/:id/erase',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.eraseCandidateData,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/:id/legal-hold',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.setCandidateLegalHold,
);

recruitmentRouter.post(
  '/hrms/recruitment/retention/sweep',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.runRetentionSweep,
);

recruitmentRouter.post(
  '/hrms/recruitment/resumes/upload',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.stageResumeUpload,
);

recruitmentRouter.get(
  '/hrms/recruitment/resumes/download',
  requirePermission('hrms.recruitment.candidates_view'),
  controller.downloadSignedResume,
);

recruitmentRouter.get(
  '/hrms/recruitment/ats-health',
  requirePermission('hrms.recruitment.candidates_view'),
  controller.getAtsHealth,
);

recruitmentRouter.get(
  '/hrms/recruitment/candidates',
  requirePermission('hrms.recruitment.candidates_view'),
  controller.listCandidates,
);

recruitmentRouter.get(
  '/hrms/recruitment/candidates/:id',
  requirePermission('hrms.recruitment.candidates_view'),
  controller.getCandidateById,
);

recruitmentRouter.get(
  '/hrms/recruitment/candidates/:id/resume',
  requirePermission('hrms.recruitment.candidates_view'),
  controller.getCandidateResumeLinks,
);

recruitmentRouter.post(
  '/hrms/recruitment/candidates/:id/resume/scan',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.scanCandidateResume,
);

recruitmentRouter.patch(
  '/hrms/recruitment/candidates/:id',
  requirePermission('hrms.recruitment.candidates_manage'),
  controller.updateCandidate,
);

// -----------------------------------------------------------------------------
// Candidate Applications
// -----------------------------------------------------------------------------
recruitmentRouter.post(
  '/hrms/recruitment/applications',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.createApplication,
);

recruitmentRouter.get(
  '/hrms/recruitment/applications',
  requirePermission('hrms.recruitment.view'),
  controller.listApplications,
);

recruitmentRouter.get(
  '/hrms/recruitment/applications/:id',
  requirePermission('hrms.recruitment.view'),
  controller.getApplicationById,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:id/stage',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.changeApplicationStage,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:id/reject',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.rejectApplication,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:id/withdraw',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.withdrawApplication,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:id/recruiter',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.assignRecruiter,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:applicationId/notes',
  requirePermission('hrms.recruitment.applications_manage'),
  controller.addNote,
);

recruitmentRouter.get(
  '/hrms/recruitment/applications/:applicationId/activities',
  requirePermission('hrms.recruitment.view'),
  controller.listActivities,
);

// -----------------------------------------------------------------------------
// Pipeline Stages
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/stages',
  requirePermission('hrms.recruitment.view'),
  controller.listStages,
);

// -----------------------------------------------------------------------------
// Interviews
// -----------------------------------------------------------------------------
recruitmentRouter.post(
  '/hrms/recruitment/interviews',
  requirePermission('hrms.recruitment.interviews_manage'),
  controller.scheduleInterview,
);

recruitmentRouter.get(
  '/hrms/recruitment/interviews',
  requirePermission('hrms.recruitment.view'),
  controller.listInterviews,
);

recruitmentRouter.get(
  '/hrms/recruitment/interviews/:id',
  requirePermission('hrms.recruitment.view'),
  controller.getInterviewById,
);

recruitmentRouter.post(
  '/hrms/recruitment/interviews/:id/reschedule',
  requirePermission('hrms.recruitment.interviews_manage'),
  controller.rescheduleInterview,
);

recruitmentRouter.post(
  '/hrms/recruitment/interviews/:id/cancel',
  requirePermission('hrms.recruitment.interviews_manage'),
  controller.cancelInterview,
);

recruitmentRouter.post(
  '/hrms/recruitment/interviews/:id/feedback',
  requirePermission('hrms.recruitment.interviews_manage'),
  controller.recordFeedback,
);

// -----------------------------------------------------------------------------
// Workforce Onboarding Handoff
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/onboarding',
  requirePermission('hrms.recruitment.onboarding_view'),
  onboardingController.listOnboardings,
);

recruitmentRouter.get(
  '/hrms/recruitment/onboarding/:id',
  requirePermission('hrms.recruitment.onboarding_view'),
  onboardingController.getOnboardingById,
);

recruitmentRouter.post(
  '/hrms/recruitment/applications/:applicationId/initiate-onboarding',
  requirePermission('hrms.recruitment.onboarding_manage'),
  onboardingController.initiateOnboarding,
);

recruitmentRouter.put(
  '/hrms/recruitment/onboarding/:id',
  requirePermission('hrms.recruitment.onboarding_manage'),
  onboardingController.reviewOnboarding,
);

recruitmentRouter.post(
  '/hrms/recruitment/onboarding/:id/confirm',
  requirePermission('hrms.recruitment.onboarding_confirm'),
  onboardingController.confirmOnboarding,
);

recruitmentRouter.post(
  '/hrms/recruitment/onboarding/:id/cancel',
  requirePermission('hrms.recruitment.onboarding_manage'),
  onboardingController.cancelOnboarding,
);

// -----------------------------------------------------------------------------
// Job Offers
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/offers',
  requirePermission('hrms.recruitment.view'),
  extendedController.listOffers,
);

recruitmentRouter.get(
  '/hrms/recruitment/offers/:id',
  requirePermission('hrms.recruitment.view'),
  extendedController.getOfferById,
);

recruitmentRouter.post(
  '/hrms/recruitment/offers',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.createOffer,
);

// Approving an offer is a separate grant from managing applications (separation of duties).
recruitmentRouter.post(
  '/hrms/recruitment/offers/:id/approve',
  requirePermission('hrms.recruitment.offers_approve'),
  extendedController.approveOffer,
);

recruitmentRouter.post(
  '/hrms/recruitment/offers/:id/submit',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.submitOffer,
);

recruitmentRouter.post(
  '/hrms/recruitment/offers/:id/send',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.sendOffer,
);

recruitmentRouter.post(
  '/hrms/recruitment/offers/:id/accept',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.acceptOffer,
);

recruitmentRouter.post(
  '/hrms/recruitment/offers/:id/decline',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.declineOffer,
);

// -----------------------------------------------------------------------------
// Assessments
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/assessments',
  requirePermission('hrms.recruitment.view'),
  extendedController.listAssessments,
);

recruitmentRouter.get(
  '/hrms/recruitment/assessments/:id',
  requirePermission('hrms.recruitment.view'),
  extendedController.getAssessmentById,
);

recruitmentRouter.post(
  '/hrms/recruitment/assessments',
  requirePermission('hrms.recruitment.interviews_manage'),
  extendedController.assignAssessment,
);

recruitmentRouter.patch(
  '/hrms/recruitment/assessments/:id/submit',
  requirePermission('hrms.recruitment.interviews_manage'),
  extendedController.submitAssessment,
);

recruitmentRouter.post(
  '/hrms/recruitment/assessments/:id/grade',
  requirePermission('hrms.recruitment.interviews_manage'),
  extendedController.gradeAssessment,
);

// -----------------------------------------------------------------------------
// Talent Pool
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/talent-pool',
  requirePermission('hrms.recruitment.candidates_view'),
  extendedController.listTalentPool,
);

recruitmentRouter.get(
  '/hrms/recruitment/talent-pool/:id',
  requirePermission('hrms.recruitment.candidates_view'),
  extendedController.getTalentPoolById,
);

recruitmentRouter.post(
  '/hrms/recruitment/talent-pool',
  requirePermission('hrms.recruitment.candidates_manage'),
  extendedController.createTalentProfile,
);

recruitmentRouter.post(
  '/hrms/recruitment/talent-pool/:id/re-engage',
  requirePermission('hrms.recruitment.applications_manage'),
  extendedController.reEngageTalent,
);

recruitmentRouter.post(
  '/hrms/recruitment/talent-pool/:id/touchpoints',
  requirePermission('hrms.recruitment.candidates_manage'),
  extendedController.addTouchpoint,
);

recruitmentRouter.patch(
  '/hrms/recruitment/talent-pool/:id/consent',
  requirePermission('hrms.recruitment.candidates_manage'),
  extendedController.updateConsent,
);

// -----------------------------------------------------------------------------
// Hiring Overview & Reports
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/overview',
  requirePermission('hrms.recruitment.view'),
  extendedController.getOverview,
);

recruitmentRouter.get(
  '/hrms/recruitment/reports',
  requirePermission('hrms.recruitment.view'),
  extendedController.getReports,
);

// -----------------------------------------------------------------------------
// Recruitment Settings & Pipeline Stage Configuration
// -----------------------------------------------------------------------------
recruitmentRouter.get(
  '/hrms/recruitment/settings',
  requirePermission('hrms.recruitment.view'),
  extendedController.getSettings,
);

recruitmentRouter.put(
  '/hrms/recruitment/settings',
  requirePermission('hrms.recruitment.settings_manage'),
  extendedController.updateSettings,
);

recruitmentRouter.patch(
  '/hrms/recruitment/stages/:id',
  requirePermission('hrms.recruitment.settings_manage'),
  extendedController.updateStage,
);
