import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';
import {
  cachedRecruitmentFetch,
  getRecruitmentCacheKey,
  invalidateRecruitmentCache,
  peekRecruitmentCache,
} from './recruitmentCache';
import type { JobOffer, OfferApprovalStep, OfferStatus, SalaryBreakdown } from '../types/offer';
import type {
  AssessmentAssignment,
  AssessmentCriteriaScore,
  AssessmentDecision,
  AssessmentStatus,
  AssessmentType,
} from '../types/assessment';
import type {
  ConsentStatus,
  EngagementTouchpoint,
  ReEngageInput,
  TalentProfile,
  TalentSourceType,
  TalentStatus,
} from '../types/talentPool';

async function handleResponse<T>(res: Response, defaultErrorMsg: string): Promise<T> {
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    const message = errorJson.error?.message || defaultErrorMsg;
    throw new Error(message);
  }
  const json = await res.json();
  return (json.data !== undefined ? json.data : json) as T;
}

// -----------------------------------------------------------------------------
// Job Offers API
// -----------------------------------------------------------------------------

interface BackendOffer {
  id: string;
  offerNumber: string;
  candidateId: string;
  applicationId?: string | null;
  candidateName: string;
  candidateEmail: string;
  candidateNumber?: string;
  jobRequisitionId?: string | null;
  jobTitle: string;
  jobCode?: string;
  department: string;
  designationLevel?: string | null;
  workLocation?: string | null;
  employmentType: string;
  currency: string;
  compensation: {
    basePay?: number;
    houseRentAllowance?: number;
    hra?: number;
    specialAllowance?: number;
    statutoryBonus?: number;
    providentFundEmployer?: number;
    performanceBonus?: number;
    stockOptionsValue?: number;
    signingBonus?: number;
    equityGrantValue?: number;
    totalCtc?: number;
  };
  approvalChain: OfferApprovalStep[];
  status: OfferStatus;
  offeredDate?: string | null;
  expiryDate: string;
  targetJoiningDate: string;
  acceptedDate?: string | null;
  declinedReason?: string | null;
  notes?: string | null;
}

function adaptOffer(b: BackendOffer): JobOffer {
  return {
    id: b.id,
    offerNumber: b.offerNumber,
    candidateId: b.candidateId,
    applicationId: b.applicationId ?? undefined,
    candidateName: b.candidateName || 'Candidate',
    candidateEmail: b.candidateEmail || '',
    candidateNumber: b.candidateNumber || b.offerNumber,
    candidateAvatarColor: 'blue',
    jobId: b.jobRequisitionId || '',
    jobTitle: b.jobTitle,
    jobCode: b.jobCode || '',
    department: b.department,
    location: b.workLocation || 'Remote',
    designationLevel: b.designationLevel || 'Standard',
    currency: b.currency || 'INR',
    compensation: {
      basePay: b.compensation?.basePay ?? 0,
      houseRentAllowance: b.compensation?.houseRentAllowance ?? b.compensation?.hra ?? 0,
      specialAllowance: b.compensation?.specialAllowance ?? 0,
      statutoryBonus: b.compensation?.statutoryBonus ?? 0,
      providentFundEmployer: b.compensation?.providentFundEmployer ?? 0,
      performanceBonus: b.compensation?.performanceBonus ?? 0,
      stockOptionsValue: b.compensation?.stockOptionsValue ?? b.compensation?.equityGrantValue ?? 0,
      totalCtc: b.compensation?.totalCtc ?? 0,
    },
    approvalChain: b.approvalChain ?? [],
    status: b.status,
    offeredDate: b.offeredDate || undefined,
    expiryDate: b.expiryDate,
    targetJoiningDate: b.targetJoiningDate,
    notes: b.notes || undefined,
  };
}

function buildOffersQs(params?: { status?: string; department?: string; search?: string }): string {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.department) qs.set('department', params.department);
  if (params?.search) qs.set('search', params.search);
  return qs.toString();
}

export function peekOffers(params?: {
  status?: string;
  department?: string;
  search?: string;
}): JobOffer[] | null {
  return peekRecruitmentCache<JobOffer[]>(getRecruitmentCacheKey('offers', buildOffersQs(params)));
}

export async function fetchOffers(params?: {
  status?: string;
  department?: string;
  search?: string;
}): Promise<JobOffer[]> {
  const query = buildOffersQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('offers', query), async () => {
    const res = await authorizedFetch(
      `${appConfig.apiBaseUrl}/hrms/recruitment/offers${query ? `?${query}` : ''}`,
    );
    const data = await handleResponse<BackendOffer[]>(res, 'Failed to fetch offers');
    return data.map(adaptOffer);
  });
}

export async function createOffer(payload: {
  candidateId: string;
  applicationId?: string;
  jobRequisitionId?: string;
  jobTitle: string;
  department: string;
  designationLevel?: string;
  workLocation?: string;
  employmentType?: string;
  currency: string;
  compensation: SalaryBreakdown;
  expiryDate: string;
  targetJoiningDate: string;
  notes?: string;
}): Promise<JobOffer> {
  const { compensation, ...rest } = payload;
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/offers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...rest,
      compensation: {
        ...compensation,
        hra: compensation.houseRentAllowance,
        equityGrantValue: compensation.stockOptionsValue ?? 0,
      },
    }),
  });
  const data = await handleResponse<BackendOffer>(res, 'Failed to create offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

export async function approveOffer(
  offerId: string,
  decision: 'approved' | 'rejected',
  comments?: string,
): Promise<JobOffer> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/offers/${offerId}/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, comments }),
    },
  );
  const data = await handleResponse<BackendOffer>(res, 'Failed to review offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

/** Puts a draft (returned) offer back through a fresh approval chain. */
export async function submitOfferForApproval(offerId: string): Promise<JobOffer> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/offers/${offerId}/submit`,
    { method: 'POST' },
  );
  const data = await handleResponse<BackendOffer>(res, 'Failed to resubmit offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

export async function sendOffer(offerId: string): Promise<JobOffer> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/offers/${offerId}/send`,
    { method: 'POST' },
  );
  const data = await handleResponse<BackendOffer>(res, 'Failed to send offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

export async function acceptOffer(offerId: string): Promise<JobOffer> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/offers/${offerId}/accept`,
    { method: 'POST' },
  );
  const data = await handleResponse<BackendOffer>(res, 'Failed to accept offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

export async function declineOffer(offerId: string, reason?: string): Promise<JobOffer> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/offers/${offerId}/decline`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  );
  const data = await handleResponse<BackendOffer>(res, 'Failed to decline offer');
  invalidateRecruitmentCache();
  return adaptOffer(data);
}

// -----------------------------------------------------------------------------
// Assessments API
// -----------------------------------------------------------------------------

interface BackendAssessment {
  id: string;
  candidateId: string;
  candidateName: string;
  candidateNumber: string;
  candidateEmail: string;
  jobRequisitionId?: string | null;
  jobTitle: string;
  jobCode: string;
  title: string;
  type: AssessmentType;
  status: AssessmentStatus;
  platform: string;
  testLink?: string | null;
  assignedDate: string;
  dueDate: string;
  submittedDate?: string | null;
  submissionUrl?: string | null;
  submissionNotes?: string | null;
  evaluatorName?: string | null;
  evaluatorRole?: string | null;
  score?: number | null;
  maxScore: number;
  decision?: AssessmentDecision | null;
  criteriaScores?: AssessmentCriteriaScore[] | null;
  evaluatorFeedback?: string | null;
  evaluatedDate?: string | null;
}

function adaptAssessment(b: BackendAssessment): AssessmentAssignment {
  return {
    id: b.id,
    candidateId: b.candidateId,
    candidateName: b.candidateName || 'Candidate',
    candidateNumber: b.candidateNumber || '',
    candidateEmail: b.candidateEmail || '',
    jobId: b.jobRequisitionId || '',
    jobTitle: b.jobTitle || 'Open Role',
    jobCode: b.jobCode || '',
    title: b.title,
    type: b.type,
    status: b.status,
    platform: b.platform,
    testLink: b.testLink || undefined,
    assignedDate: b.assignedDate,
    dueDate: b.dueDate,
    submittedDate: b.submittedDate || undefined,
    submissionUrl: b.submissionUrl || undefined,
    submissionNotes: b.submissionNotes || undefined,
    evaluatorName: b.evaluatorName || undefined,
    evaluatorRole: b.evaluatorRole || undefined,
    score: b.score ?? undefined,
    maxScore: b.maxScore ?? 100,
    decision: b.decision || undefined,
    criteriaScores: b.criteriaScores || undefined,
    evaluatorFeedback: b.evaluatorFeedback || undefined,
    evaluatedDate: b.evaluatedDate || undefined,
  };
}

function buildAssessmentsQs(params?: {
  status?: string;
  type?: string;
  jobRequisitionId?: string;
  search?: string;
}): string {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.type) qs.set('type', params.type);
  if (params?.jobRequisitionId) qs.set('jobRequisitionId', params.jobRequisitionId);
  if (params?.search) qs.set('search', params.search);
  return qs.toString();
}

export function peekAssessments(params?: {
  status?: string;
  type?: string;
  jobRequisitionId?: string;
  search?: string;
}): AssessmentAssignment[] | null {
  return peekRecruitmentCache<AssessmentAssignment[]>(
    getRecruitmentCacheKey('assessments', buildAssessmentsQs(params)),
  );
}

export async function fetchAssessments(params?: {
  status?: string;
  type?: string;
  jobRequisitionId?: string;
  search?: string;
}): Promise<AssessmentAssignment[]> {
  const query = buildAssessmentsQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('assessments', query), async () => {
    const res = await authorizedFetch(
      `${appConfig.apiBaseUrl}/hrms/recruitment/assessments${query ? `?${query}` : ''}`,
    );
    const data = await handleResponse<BackendAssessment[]>(res, 'Failed to fetch assessments');
    return data.map(adaptAssessment);
  });
}

export async function assignAssessment(payload: {
  candidateId: string;
  applicationId?: string;
  jobRequisitionId?: string;
  title: string;
  type: AssessmentType;
  platform: string;
  testLink?: string;
  instructions?: string;
  dueDate: string;
  evaluatorName?: string;
  evaluatorRole?: string;
  maxScore?: number;
}): Promise<AssessmentAssignment> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<BackendAssessment>(res, 'Failed to assign assessment');
  invalidateRecruitmentCache();
  return adaptAssessment(data);
}

export async function gradeAssessment(
  assessmentId: string,
  payload: {
    score: number;
    decision: AssessmentDecision;
    feedback?: string;
    criteriaScores?: AssessmentCriteriaScore[];
  },
): Promise<AssessmentAssignment> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/assessments/${assessmentId}/grade`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  const data = await handleResponse<BackendAssessment>(res, 'Failed to grade assessment');
  invalidateRecruitmentCache();
  return adaptAssessment(data);
}

// -----------------------------------------------------------------------------
// Talent Pool API
// -----------------------------------------------------------------------------

interface BackendTalentProfile {
  id: string;
  talentNumber: string;
  fullName: string;
  email: string;
  phone?: string | null;
  currentTitle?: string | null;
  currentCompany?: string | null;
  location?: string | null;
  experienceYears: number;
  source: TalentSourceType;
  status: TalentStatus;
  primaryRole: string;
  skills: string[];
  tags: string[];
  previousApplication?: {
    jobId: string;
    jobTitle: string;
    appliedDate: string;
    lastStageReached: string;
    notes?: string;
  } | null;
  consentStatus: ConsentStatus;
  consentGrantedDate: string;
  consentExpiryDate: string;
  consentSource?: string | null;
  engagementHistory: EngagementTouchpoint[];
  notes?: string | null;
}

function adaptTalent(b: BackendTalentProfile): TalentProfile {
  return {
    id: b.id,
    talentNumber: b.talentNumber,
    fullName: b.fullName,
    email: b.email,
    phone: b.phone || '',
    avatarColor: 'blue',
    currentTitle: b.currentTitle || b.primaryRole,
    currentCompany: b.currentCompany || '—',
    location: b.location || 'Remote',
    experienceYears: b.experienceYears ?? 0,
    source: b.source,
    status: b.status,
    primaryRole: b.primaryRole,
    skills: b.skills ?? [],
    tags: b.tags ?? [],
    rating: 4,
    previousApplication: b.previousApplication ?? {
      jobId: '',
      jobTitle: b.primaryRole,
      appliedDate: b.consentGrantedDate,
      lastStageReached: 'Talent Pool',
    },
    consentStatus: b.consentStatus,
    consentExpiryDate: b.consentExpiryDate,
    retentionPolicy: b.consentSource || 'DPDP 12-Month Consent',
    engagementHistory: b.engagementHistory ?? [],
    notes: b.notes || undefined,
  };
}

function buildTalentPoolQs(params?: {
  status?: string;
  source?: string;
  skill?: string;
  search?: string;
}): string {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.source) qs.set('source', params.source);
  if (params?.skill) qs.set('skill', params.skill);
  if (params?.search) qs.set('search', params.search);
  return qs.toString();
}

export function peekTalentPool(params?: {
  status?: string;
  source?: string;
  skill?: string;
  search?: string;
}): TalentProfile[] | null {
  return peekRecruitmentCache<TalentProfile[]>(
    getRecruitmentCacheKey('talent-pool', buildTalentPoolQs(params)),
  );
}

export async function fetchTalentPool(params?: {
  status?: string;
  source?: string;
  skill?: string;
  search?: string;
}): Promise<TalentProfile[]> {
  const query = buildTalentPoolQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('talent-pool', query), async () => {
    const res = await authorizedFetch(
      `${appConfig.apiBaseUrl}/hrms/recruitment/talent-pool${query ? `?${query}` : ''}`,
    );
    const data = await handleResponse<BackendTalentProfile[]>(res, 'Failed to fetch talent pool');
    return data.map(adaptTalent);
  });
}

export async function reEngageTalentProfile(input: ReEngageInput): Promise<TalentProfile> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/talent-pool/${input.talentId}/re-engage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetJobId: input.targetJobId,
        fastTrackStage: input.fastTrackStage,
        outreachChannel: input.outreachChannel,
        outreachMessage: input.message,
      }),
    },
  );
  const data = await handleResponse<BackendTalentProfile>(res, 'Failed to re-engage talent');
  invalidateRecruitmentCache();
  return adaptTalent(data);
}

export async function addTalentTouchpoint(
  talentId: string,
  payload: { type: 'email' | 'call' | 'linkedin' | 'note'; summary: string },
): Promise<TalentProfile> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/recruitment/talent-pool/${talentId}/touchpoints`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  const data = await handleResponse<BackendTalentProfile>(res, 'Failed to log touchpoint');
  invalidateRecruitmentCache();
  return adaptTalent(data);
}

// -----------------------------------------------------------------------------
// Hiring Overview & Reports API
// -----------------------------------------------------------------------------

export interface HiringOverviewData {
  kpis: {
    openRequisitions: number;
    totalOpenings: number;
    filledPositions: number;
    activeCandidates: number;
    totalCandidates: number;
    interviewsToday: number;
    pendingAssessments: number;
    pendingOffers: number;
    pendingOfferApprovals?: number;
    offerAcceptanceRate: number;
    readyForHandoff: number;
    feedbackOverdue?: number;
  };
  healthAlerts?: {
    overduePositions: number;
    feedbackOverdue: number;
    pendingOfferApprovals: number;
    staleCandidates: number;
  };
  trends?: {
    openings: Array<{ date: string; formattedDate: string; value: number }>;
    candidates: Array<{ date: string; formattedDate: string; value: number }>;
    interviews: Array<{ date: string; formattedDate: string; value: number }>;
    offersHandoffs: Array<{ date: string; formattedDate: string; value: number }>;
  };
  departments?: Array<{ id: string; name: string }>;
  funnel: Array<{
    stageId: string;
    code: string;
    name: string;
    count: number;
    conversionPct?: number;
    dropOffPct?: number;
    avgDays?: number;
    stageType: string;
  }>;
  todayInterviews: Array<{
    id: string;
    candidateName: string;
    roundName: string;
    startTime: string;
    endTime: string;
    interviewType: string;
    status: string;
  }>;
  activeJobs: Array<{
    id: string;
    jobCode: string;
    title: string;
    department: string;
    location: string;
    openings: number;
    filledCount: number;
    applicants: number;
    daysOpen?: number;
    recruiterName?: string;
    healthStatus?: 'on_track' | 'at_risk';
    priority: string;
  }>;
  recentActivities: Array<{
    id: string;
    type: string;
    summary: string;
    candidateName: string;
    actorName: string;
    createdAt: string;
  }>;
  departmentCount: number;
  requisitionCount: number;
}

function buildOverviewQs(params?: { departmentId?: string; from?: string; to?: string }): string {
  const qs = new URLSearchParams();
  if (params?.departmentId) qs.set('departmentId', params.departmentId);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  return qs.toString();
}

export function peekHiringOverview(params?: {
  departmentId?: string;
  from?: string;
  to?: string;
}): HiringOverviewData | null {
  return peekRecruitmentCache<HiringOverviewData>(
    getRecruitmentCacheKey('overview', buildOverviewQs(params)),
  );
}

export async function fetchHiringOverview(params?: {
  departmentId?: string;
  from?: string;
  to?: string;
}): Promise<HiringOverviewData> {
  const query = buildOverviewQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('overview', query), async () => {
    const res = await authorizedFetch(
      `${appConfig.apiBaseUrl}/hrms/recruitment/overview${query ? `?${query}` : ''}`,
    );
    return handleResponse<HiringOverviewData>(res, 'Failed to fetch hiring overview');
  });
}

export interface HiringReportsData {
  summary: {
    totalRequisitions: number;
    openRequisitions: number;
    totalCandidates: number;
    totalApplications: number;
    totalInterviews: number;
    totalAssessments: number;
    totalOffers: number;
    offerAcceptanceRate: number;
    totalHired: number;
  };
  stageFunnel: Array<{
    stage: string;
    code: string;
    count: number;
    conversionRate: number;
  }>;
  sourceEffectiveness: Array<{
    source: string;
    applicants: number;
    hired: number;
    interviews: number;
    hireRate: number;
  }>;
  departmentBreakdown: Array<{
    department: string;
    openRoles: number;
    openings: number;
    filled: number;
  }>;
  recruiterWorkload: Array<{
    recruiter: string;
    activeReqs: number;
    candidates: number;
    offersSent: number;
  }>;
}

export function peekHiringReports(): HiringReportsData | null {
  return peekRecruitmentCache<HiringReportsData>(getRecruitmentCacheKey('reports'));
}

export async function fetchHiringReports(): Promise<HiringReportsData> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey('reports'), async () => {
    const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/reports`);
    return handleResponse<HiringReportsData>(res, 'Failed to fetch hiring reports');
  });
}

// ============================================================================
// Recruitment Settings & Stage Configuration
// ============================================================================

export interface RecruitmentSettings {
  id: string;
  requisitionCodePrefix: string;
  requisitionSlaDays: number;
  duplicateWindowDays: number;
  defaultCurrency: string;
  publicCareersEnabled: boolean;
  publicDailyApplicationCap?: number;
  dailyCapNotifiedDate?: string | null;
  companySlug?: string | null;
  stageInactivityDays: number;
  requireScorecardBeforeMove: boolean;
  requireRejectionReason: boolean;
  requisitionApprovalRequired: boolean;
  requireSalaryBandOnRequisition: boolean;
  autoCloseFilledRequisition: boolean;
  interviewFeedbackSlaHours: number;
  defaultInterviewDurationMins: number;
  defaultInterviewMode: 'video' | 'in_person' | 'phone';
  blindFeedbackEnabled: boolean;
  assessmentExpiryDays: number;
  assessmentPassScorePct: number;
  assessmentAutoReminder: boolean;
  offerCodePrefix: string;
  offerValidityDays: number;
  offerApprovalRequired: boolean;
  offerEsignRequired: boolean;
  talentPoolConsentMonths: number;
  consentRenewalReminderDays: number;
  reapplicationCooldownDays: number;
  autoSuggestSilverMedalists: boolean;
  autoCreateOnboardingOnOfferAccept: boolean;
  notifyOnNewApplication: boolean;
  notifyOnInterviewScheduled: boolean;
  notifyOnFeedbackOverdue: boolean;
  notifyOnOfferStatusChange: boolean;
}

export interface RecruitmentStageConfig {
  id: string;
  code: string;
  name: string;
  stageType: string;
  stageOrder: number;
  badgeVariant: StageBadgeVariant;
  isSystem: boolean;
}

export type StageBadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function peekRecruitmentSettings(): RecruitmentSettings | null {
  return peekRecruitmentCache<RecruitmentSettings>(getRecruitmentCacheKey('settings'));
}

export async function fetchRecruitmentSettings(options?: {
  force?: boolean;
}): Promise<RecruitmentSettings> {
  return cachedRecruitmentFetch(
    getRecruitmentCacheKey('settings'),
    async () => {
      const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/settings`);
      return handleResponse<RecruitmentSettings>(res, 'Failed to fetch hiring settings');
    },
    { force: options?.force },
  );
}

export async function updateRecruitmentSettings(
  payload: Partial<RecruitmentSettings>,
): Promise<RecruitmentSettings> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<RecruitmentSettings>(res, 'Failed to save hiring settings');
  invalidateRecruitmentCache();
  return data;
}

export function peekHiringStageConfigs(): RecruitmentStageConfig[] | null {
  return peekRecruitmentCache<RecruitmentStageConfig[]>(getRecruitmentCacheKey('stages-config'));
}

export async function fetchHiringStageConfigs(options?: {
  force?: boolean;
}): Promise<RecruitmentStageConfig[]> {
  return cachedRecruitmentFetch(
    getRecruitmentCacheKey('stages-config'),
    async () => {
      const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/stages`);
      return handleResponse<RecruitmentStageConfig[]>(res, 'Failed to fetch pipeline stages');
    },
    { force: options?.force },
  );
}

export async function updateRecruitmentStage(
  stageId: string,
  payload: { name?: string; stageOrder?: number; badgeVariant?: StageBadgeVariant },
): Promise<RecruitmentStageConfig[]> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/recruitment/stages/${stageId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<RecruitmentStageConfig[]>(
    res,
    'Failed to update pipeline stage',
  );
  invalidateRecruitmentCache();
  return data;
}
