import { ValidationError } from '../../../../app/errors/AppError.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ASSESSMENT_TYPES = [
  'coding_challenge',
  'design_project',
  'take_home_assignment',
  'aptitude_cognitive',
  'domain_case_study',
] as const;

const ASSESSMENT_DECISIONS = ['passed', 'failed', 'needs_follow_up'] as const;

const TALENT_SOURCES = [
  'silver_medalist',
  'past_applicant',
  'referral',
  'sourced',
  'executive_network',
] as const;

const CONSENT_STATUSES = [
  'active_consent',
  'consent_expiring_soon',
  'consent_expired',
  'revoked',
] as const;

function asRecord(body: unknown, label = 'Request body'): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError(`${label} must be a JSON object.`);
  }
  return body as Record<string, unknown>;
}

function requireNonEmptyString(val: unknown, field: string): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new ValidationError(`${field} is required.`);
  }
  return val.trim();
}

function optionalString(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed : undefined;
}

function requireDateString(val: unknown, field: string): string {
  const s = requireNonEmptyString(val, field);
  if (!DATE_REGEX.test(s)) {
    throw new ValidationError(`${field} must be in YYYY-MM-DD format.`);
  }
  return s;
}

function requireNonNegativeNumber(val: unknown, field: string): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new ValidationError(`${field} must be a non-negative number.`);
  }
  return num;
}

function optionalNonNegativeNumber(val: unknown): number {
  if (val === undefined || val === null || val === '') return 0;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export interface CreateOfferInput {
  candidateId: string;
  applicationId?: string;
  jobRequisitionId?: string;
  jobTitle: string;
  department: string;
  designationLevel?: string;
  workLocation?: string;
  employmentType?: string;
  currency?: string;
  compensation: {
    basePay: number;
    hra?: number;
    specialAllowance?: number;
    performanceBonus?: number;
    signingBonus?: number;
    equityGrantValue?: number;
    totalCtc: number;
  };
  expiryDate?: string;
  targetJoiningDate: string;
  notes?: string;
}

export function validateCreateOffer(body: unknown): CreateOfferInput {
  const r = asRecord(body);
  const candidateId = requireNonEmptyString(r.candidateId, 'candidateId');
  const jobTitle = requireNonEmptyString(r.jobTitle, 'jobTitle');
  const department = optionalString(r.department) ?? 'General';
  // Unset currency/expiry: the company's hiring settings supply the defaults.
  const currency = optionalString(r.currency);
  const expiryDate =
    r.expiryDate === undefined || r.expiryDate === null || r.expiryDate === ''
      ? undefined
      : requireDateString(r.expiryDate, 'expiryDate');
  const targetJoiningDate = requireDateString(r.targetJoiningDate, 'targetJoiningDate');

  const compRaw = asRecord(r.compensation, 'compensation');
  const basePay = requireNonNegativeNumber(compRaw.basePay, 'compensation.basePay');
  const hra = optionalNonNegativeNumber(compRaw.hra ?? compRaw.houseRentAllowance);
  const specialAllowance = optionalNonNegativeNumber(compRaw.specialAllowance);
  const performanceBonus = optionalNonNegativeNumber(compRaw.performanceBonus);
  const signingBonus = optionalNonNegativeNumber(compRaw.signingBonus);
  const equityGrantValue = optionalNonNegativeNumber(
    compRaw.equityGrantValue ?? compRaw.stockOptionsValue,
  );
  const computedTotal =
    basePay + hra + specialAllowance + performanceBonus + signingBonus + equityGrantValue;
  const totalCtc =
    compRaw.totalCtc !== undefined
      ? requireNonNegativeNumber(compRaw.totalCtc, 'compensation.totalCtc')
      : computedTotal;

  return {
    candidateId,
    applicationId: optionalString(r.applicationId),
    jobRequisitionId: optionalString(r.jobRequisitionId),
    jobTitle,
    department,
    designationLevel: optionalString(r.designationLevel),
    workLocation: optionalString(r.workLocation),
    employmentType: optionalString(r.employmentType) ?? 'full_time',
    currency,
    compensation: {
      basePay,
      hra,
      specialAllowance,
      performanceBonus,
      signingBonus,
      equityGrantValue,
      totalCtc,
    },
    expiryDate,
    targetJoiningDate,
    notes: optionalString(r.notes),
  };
}

export function validateApproveOffer(body: unknown): {
  decision: 'approved' | 'rejected';
  comments?: string;
} {
  const r = asRecord(body);
  const decision = r.decision;
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new ValidationError("decision must be 'approved' or 'rejected'.");
  }
  return {
    decision,
    comments: optionalString(r.comments),
  };
}

export function validateDeclineOffer(body: unknown): { reason?: string } {
  if (!body || typeof body !== 'object') return {};
  const r = body as Record<string, unknown>;
  return { reason: optionalString(r.reason) };
}

export interface CreateAssessmentInput {
  candidateId: string;
  applicationId?: string;
  jobRequisitionId?: string;
  title: string;
  type: (typeof ASSESSMENT_TYPES)[number];
  platform: string;
  testLink?: string;
  instructions?: string;
  dueDate?: string;
  evaluatorName?: string;
  evaluatorRole?: string;
  maxScore: number;
}

export function validateCreateAssessment(body: unknown): CreateAssessmentInput {
  const r = asRecord(body);
  const candidateId = requireNonEmptyString(r.candidateId, 'candidateId');
  const title = requireNonEmptyString(r.title, 'title');
  const type = requireNonEmptyString(r.type, 'type') as (typeof ASSESSMENT_TYPES)[number];
  if (!ASSESSMENT_TYPES.includes(type)) {
    throw new ValidationError(`Invalid assessment type: ${type}`);
  }
  const platform = requireNonEmptyString(r.platform, 'platform');
  // Unset: due after the company's assessment expiry days.
  const dueDate =
    r.dueDate === undefined || r.dueDate === null || r.dueDate === ''
      ? undefined
      : requireDateString(r.dueDate, 'dueDate');
  const maxScore =
    r.maxScore !== undefined ? requireNonNegativeNumber(r.maxScore, 'maxScore') : 100;

  return {
    candidateId,
    applicationId: optionalString(r.applicationId),
    jobRequisitionId: optionalString(r.jobRequisitionId),
    title,
    type,
    platform,
    testLink: optionalString(r.testLink),
    instructions: optionalString(r.instructions),
    dueDate,
    evaluatorName: optionalString(r.evaluatorName),
    evaluatorRole: optionalString(r.evaluatorRole),
    maxScore: maxScore > 0 ? maxScore : 100,
  };
}

export function validateSubmitAssessment(body: unknown): {
  submissionUrl?: string;
  submissionNotes?: string;
} {
  const r = asRecord(body);
  return {
    submissionUrl: optionalString(r.submissionUrl),
    submissionNotes: optionalString(r.submissionNotes),
  };
}

export function validateGradeAssessment(body: unknown): {
  score: number;
  decision?: (typeof ASSESSMENT_DECISIONS)[number];
  feedback?: string;
  criteriaScores?: Array<{
    id: string;
    name: string;
    score: number;
    maxScore: number;
    notes?: string;
  }>;
} {
  const r = asRecord(body);
  const score = requireNonNegativeNumber(r.score, 'score');
  // Optional: without one, the company's pass mark decides passed/failed.
  const decision =
    r.decision === undefined || r.decision === null || r.decision === ''
      ? undefined
      : (requireNonEmptyString(r.decision, 'decision') as (typeof ASSESSMENT_DECISIONS)[number]);
  if (decision !== undefined && !ASSESSMENT_DECISIONS.includes(decision)) {
    throw new ValidationError(`Invalid decision: ${decision}`);
  }

  let criteriaScores:
    | Array<{ id: string; name: string; score: number; maxScore: number; notes?: string }>
    | undefined;
  if (Array.isArray(r.criteriaScores)) {
    criteriaScores = r.criteriaScores.map((c, idx) => {
      const cr = asRecord(c, `criteriaScores[${idx}]`);
      return {
        id: optionalString(cr.id) ?? `crit-${idx + 1}`,
        name: requireNonEmptyString(cr.name, `criteriaScores[${idx}].name`),
        score: requireNonNegativeNumber(cr.score, `criteriaScores[${idx}].score`),
        maxScore: requireNonNegativeNumber(cr.maxScore, `criteriaScores[${idx}].maxScore`),
        notes: optionalString(cr.notes),
      };
    });
  }

  return {
    score,
    decision,
    feedback: optionalString(r.feedback),
    criteriaScores,
  };
}

export interface CreateTalentPoolInput {
  candidateId?: string;
  fullName: string;
  email: string;
  phone?: string;
  currentTitle?: string;
  currentCompany?: string;
  location?: string;
  experienceYears: number;
  source: (typeof TALENT_SOURCES)[number];
  primaryRole: string;
  skills: string[];
  tags: string[];
  consentExpiryDate: string;
  consentSource?: string;
  notes?: string;
}

export function validateCreateTalentPool(body: unknown): CreateTalentPoolInput {
  const r = asRecord(body);
  const fullName = requireNonEmptyString(r.fullName, 'fullName');
  const email = requireNonEmptyString(r.email, 'email');
  if (!EMAIL_REGEX.test(email)) {
    throw new ValidationError('Invalid email address.');
  }
  const source = (optionalString(r.source) ?? 'past_applicant') as (typeof TALENT_SOURCES)[number];
  if (!TALENT_SOURCES.includes(source)) {
    throw new ValidationError(`Invalid talent source: ${source}`);
  }
  const primaryRole = optionalString(r.primaryRole) ?? 'General';
  const experienceYears = optionalNonNegativeNumber(r.experienceYears);
  const defaultExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const consentExpiryDate = r.consentExpiryDate
    ? requireDateString(r.consentExpiryDate, 'consentExpiryDate')
    : defaultExpiry;

  return {
    candidateId: optionalString(r.candidateId),
    fullName,
    email,
    phone: optionalString(r.phone),
    currentTitle: optionalString(r.currentTitle),
    currentCompany: optionalString(r.currentCompany),
    location: optionalString(r.location),
    experienceYears,
    source,
    primaryRole,
    skills: Array.isArray(r.skills)
      ? r.skills.filter((s): s is string => typeof s === 'string')
      : [],
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : [],
    consentExpiryDate,
    consentSource: optionalString(r.consentSource),
    notes: optionalString(r.notes),
  };
}

export function validateReEngageTalent(body: unknown): {
  targetJobId: string;
  fastTrackStage: string;
  outreachChannel: 'email' | 'phone' | 'linkedin';
  outreachMessage: string;
} {
  const r = asRecord(body);
  const targetJobId = requireNonEmptyString(r.targetJobId, 'targetJobId');
  const fastTrackStage = optionalString(r.fastTrackStage) ?? 'screening';
  const channel = optionalString(r.outreachChannel) ?? 'email';
  if (channel !== 'email' && channel !== 'phone' && channel !== 'linkedin') {
    throw new ValidationError("outreachChannel must be 'email', 'phone', or 'linkedin'.");
  }
  const outreachMessage = requireNonEmptyString(r.outreachMessage, 'outreachMessage');
  return {
    targetJobId,
    fastTrackStage,
    outreachChannel: channel,
    outreachMessage,
  };
}

export function validateAddTouchpoint(body: unknown): {
  type: 'email' | 'call' | 'linkedin' | 'note';
  summary: string;
} {
  const r = asRecord(body);
  const type = (optionalString(r.type) ?? 'note') as 'email' | 'call' | 'linkedin' | 'note';
  if (!['email', 'call', 'linkedin', 'note'].includes(type)) {
    throw new ValidationError("type must be 'email', 'call', 'linkedin', or 'note'.");
  }
  const summary = requireNonEmptyString(r.summary, 'summary');
  return { type, summary };
}

export function validateUpdateConsent(body: unknown): {
  consentStatus: (typeof CONSENT_STATUSES)[number];
  consentExpiryDate?: string;
} {
  const r = asRecord(body);
  const consentStatus = requireNonEmptyString(
    r.consentStatus,
    'consentStatus',
  ) as (typeof CONSENT_STATUSES)[number];
  if (!CONSENT_STATUSES.includes(consentStatus)) {
    throw new ValidationError(`Invalid consentStatus: ${consentStatus}`);
  }
  const consentExpiryDate = r.consentExpiryDate
    ? requireDateString(r.consentExpiryDate, 'consentExpiryDate')
    : undefined;
  return { consentStatus, consentExpiryDate };
}

export interface UpdateRecruitmentSettingsInput {
  requisitionCodePrefix?: string;
  requisitionSlaDays?: number;
  duplicateWindowDays?: number;
  defaultCurrency?: string;
  publicCareersEnabled?: boolean;
  publicDailyApplicationCap?: number;
  companySlug?: string | null;
  stageInactivityDays?: number;
  requireScorecardBeforeMove?: boolean;
  requireRejectionReason?: boolean;
  requisitionApprovalRequired?: boolean;
  requireSalaryBandOnRequisition?: boolean;
  autoCloseFilledRequisition?: boolean;
  interviewFeedbackSlaHours?: number;
  defaultInterviewDurationMins?: number;
  defaultInterviewMode?: 'video' | 'in_person' | 'phone';
  blindFeedbackEnabled?: boolean;
  assessmentExpiryDays?: number;
  assessmentPassScorePct?: number;
  assessmentAutoReminder?: boolean;
  offerCodePrefix?: string;
  offerValidityDays?: number;
  offerApprovalRequired?: boolean;
  offerEsignRequired?: boolean;
  talentPoolConsentMonths?: number;
  consentRenewalReminderDays?: number;
  reapplicationCooldownDays?: number;
  autoSuggestSilverMedalists?: boolean;
  autoCreateOnboardingOnOfferAccept?: boolean;
  notifyOnNewApplication?: boolean;
  notifyOnInterviewScheduled?: boolean;
  notifyOnFeedbackOverdue?: boolean;
  notifyOnOfferStatusChange?: boolean;
}

function optionalBool(val: unknown, field: string): boolean | undefined {
  if (val === undefined) return undefined;
  if (typeof val !== 'boolean') {
    throw new ValidationError(`${field} must be a boolean.`);
  }
  return val;
}

function optionalIntRange(
  val: unknown,
  field: string,
  min: number,
  max: number,
): number | undefined {
  if (val === undefined) return undefined;
  if (typeof val !== 'number' || !Number.isInteger(val) || val < min || val > max) {
    throw new ValidationError(`${field} must be an integer between ${min} and ${max}.`);
  }
  return val;
}

export function validateUpdateRecruitmentSettings(body: unknown): UpdateRecruitmentSettingsInput {
  const r = asRecord(body);
  const mode = optionalString(r.defaultInterviewMode);
  if (mode !== undefined && mode !== 'video' && mode !== 'in_person' && mode !== 'phone') {
    throw new ValidationError("defaultInterviewMode must be 'video', 'in_person', or 'phone'.");
  }
  if (typeof r.requisitionCodePrefix === 'string' && r.requisitionCodePrefix.trim() === '') {
    throw new ValidationError('requisitionCodePrefix cannot be empty.');
  }
  const reqPrefix = optionalString(r.requisitionCodePrefix);
  if (reqPrefix !== undefined && reqPrefix.length > 16) {
    throw new ValidationError('requisitionCodePrefix must be at most 16 characters.');
  }
  if (typeof r.offerCodePrefix === 'string' && r.offerCodePrefix.trim() === '') {
    throw new ValidationError('offerCodePrefix cannot be empty.');
  }
  const offerPrefix = optionalString(r.offerCodePrefix);
  if (offerPrefix !== undefined && offerPrefix.length > 16) {
    throw new ValidationError('offerCodePrefix must be at most 16 characters.');
  }
  if (typeof r.defaultCurrency === 'string' && r.defaultCurrency.trim() === '') {
    throw new ValidationError('defaultCurrency cannot be empty.');
  }
  const currency = optionalString(r.defaultCurrency);
  if (currency !== undefined && currency.length > 8) {
    throw new ValidationError('defaultCurrency must be at most 8 characters.');
  }

  let normalizedSlug: string | null | undefined = undefined;
  if (r.companySlug !== undefined) {
    if (
      r.companySlug === null ||
      (typeof r.companySlug === 'string' && r.companySlug.trim() === '')
    ) {
      normalizedSlug = null;
    } else if (typeof r.companySlug === 'string') {
      const cleaned = r.companySlug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100);
      if (!cleaned) {
        throw new ValidationError(
          'Public Careers URL Slug must contain at least one letter or number.',
        );
      }
      normalizedSlug = cleaned;
    } else {
      throw new ValidationError('companySlug must be a string or null.');
    }
  }

  return {
    requisitionCodePrefix: reqPrefix,
    requisitionSlaDays: optionalIntRange(r.requisitionSlaDays, 'requisitionSlaDays', 1, 365),
    duplicateWindowDays: optionalIntRange(r.duplicateWindowDays, 'duplicateWindowDays', 1, 730),
    defaultCurrency: currency,
    publicCareersEnabled: optionalBool(r.publicCareersEnabled, 'publicCareersEnabled'),
    publicDailyApplicationCap: optionalIntRange(
      r.publicDailyApplicationCap,
      'publicDailyApplicationCap',
      1,
      5000,
    ),
    companySlug: normalizedSlug,
    stageInactivityDays: optionalIntRange(r.stageInactivityDays, 'stageInactivityDays', 1, 180),
    requireScorecardBeforeMove: optionalBool(
      r.requireScorecardBeforeMove,
      'requireScorecardBeforeMove',
    ),
    requireRejectionReason: optionalBool(r.requireRejectionReason, 'requireRejectionReason'),
    requisitionApprovalRequired: optionalBool(
      r.requisitionApprovalRequired,
      'requisitionApprovalRequired',
    ),
    requireSalaryBandOnRequisition: optionalBool(
      r.requireSalaryBandOnRequisition,
      'requireSalaryBandOnRequisition',
    ),
    autoCloseFilledRequisition: optionalBool(
      r.autoCloseFilledRequisition,
      'autoCloseFilledRequisition',
    ),
    interviewFeedbackSlaHours: optionalIntRange(
      r.interviewFeedbackSlaHours,
      'interviewFeedbackSlaHours',
      1,
      240,
    ),
    defaultInterviewDurationMins: optionalIntRange(
      r.defaultInterviewDurationMins,
      'defaultInterviewDurationMins',
      15,
      240,
    ),
    defaultInterviewMode: mode as 'video' | 'in_person' | 'phone' | undefined,
    blindFeedbackEnabled: optionalBool(r.blindFeedbackEnabled, 'blindFeedbackEnabled'),
    assessmentExpiryDays: optionalIntRange(r.assessmentExpiryDays, 'assessmentExpiryDays', 1, 90),
    assessmentPassScorePct: optionalIntRange(
      r.assessmentPassScorePct,
      'assessmentPassScorePct',
      1,
      100,
    ),
    assessmentAutoReminder: optionalBool(r.assessmentAutoReminder, 'assessmentAutoReminder'),
    offerCodePrefix: offerPrefix,
    offerValidityDays: optionalIntRange(r.offerValidityDays, 'offerValidityDays', 1, 90),
    offerApprovalRequired: optionalBool(r.offerApprovalRequired, 'offerApprovalRequired'),
    offerEsignRequired: optionalBool(r.offerEsignRequired, 'offerEsignRequired'),
    talentPoolConsentMonths: optionalIntRange(
      r.talentPoolConsentMonths,
      'talentPoolConsentMonths',
      1,
      60,
    ),
    consentRenewalReminderDays: optionalIntRange(
      r.consentRenewalReminderDays,
      'consentRenewalReminderDays',
      1,
      180,
    ),
    reapplicationCooldownDays: optionalIntRange(
      r.reapplicationCooldownDays,
      'reapplicationCooldownDays',
      0,
      365,
    ),
    autoSuggestSilverMedalists: optionalBool(
      r.autoSuggestSilverMedalists,
      'autoSuggestSilverMedalists',
    ),
    autoCreateOnboardingOnOfferAccept: optionalBool(
      r.autoCreateOnboardingOnOfferAccept,
      'autoCreateOnboardingOnOfferAccept',
    ),
    notifyOnNewApplication: optionalBool(r.notifyOnNewApplication, 'notifyOnNewApplication'),
    notifyOnInterviewScheduled: optionalBool(
      r.notifyOnInterviewScheduled,
      'notifyOnInterviewScheduled',
    ),
    notifyOnFeedbackOverdue: optionalBool(r.notifyOnFeedbackOverdue, 'notifyOnFeedbackOverdue'),
    notifyOnOfferStatusChange: optionalBool(
      r.notifyOnOfferStatusChange,
      'notifyOnOfferStatusChange',
    ),
  };
}

const STAGE_BADGE_VARIANTS = ['neutral', 'success', 'warning', 'danger', 'info'] as const;
export type StageBadgeVariant = (typeof STAGE_BADGE_VARIANTS)[number];

/**
 * Pipeline stage edits: display name, board position and badge colour. Stages are
 * never deactivated (applications reference them), so isActive is refused.
 * orderIndex/colorToken are accepted as older names for stageOrder/badgeVariant.
 */
export function validateUpdateStage(body: unknown): {
  name?: string;
  stageOrder?: number;
  badgeVariant?: StageBadgeVariant;
} {
  const r = asRecord(body);
  if (r.isActive !== undefined) {
    throw new ValidationError('Pipeline stages cannot be deactivated.', {
      isActive: 'Pipeline stages cannot be deactivated',
    });
  }
  const name = optionalString(r.name);
  if (name !== undefined && (name.length === 0 || name.length > 100)) {
    throw new ValidationError('Stage name must be 1-100 characters.', {
      name: 'Stage name must be 1-100 characters',
    });
  }
  const badge = optionalString(r.badgeVariant ?? r.colorToken);
  if (badge !== undefined && !(STAGE_BADGE_VARIANTS as readonly string[]).includes(badge)) {
    throw new ValidationError(`badgeVariant must be one of: ${STAGE_BADGE_VARIANTS.join(', ')}.`, {
      badgeVariant: `Must be one of: ${STAGE_BADGE_VARIANTS.join(', ')}`,
    });
  }
  return {
    name,
    stageOrder: optionalIntRange(r.stageOrder ?? r.orderIndex, 'stageOrder', 0, 100),
    badgeVariant: badge as StageBadgeVariant | undefined,
  };
}
