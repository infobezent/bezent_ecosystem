import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';
import {
  cachedRecruitmentFetch,
  getRecruitmentCacheKey,
  invalidateRecruitmentCache,
  peekRecruitmentCache,
} from './recruitmentCache';

// -----------------------------------------------------------------------------
// Backend Models & DTO Interfaces
// -----------------------------------------------------------------------------

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface BackendJobRequisition {
  id: string;
  tenantId: string;
  companyId: string;
  requisitionNumber: string;
  requisitionCode: string;
  jobTitle: string;
  departmentId?: string | null;
  departmentName?: string | null;
  designationId?: string | null;
  designationName?: string | null;
  locationId?: string | null;
  locationName?: string | null;
  workplaceType: 'on_site' | 'hybrid' | 'remote';
  employmentType: 'full_time' | 'part_time' | 'contract' | 'internship';
  experienceLevel: 'entry' | 'mid' | 'senior' | 'lead' | 'executive';
  openings: number;
  filledCount: number;
  description?: string | null;
  requirements?: string[];
  responsibilities?: string[];
  skills?: string[];
  experienceMin?: number | null;
  experienceMax?: number | null;
  salaryMin?: string | null;
  salaryMax?: string | null;
  currency: string;
  hiringManagerId?: string | null;
  hiringManagerName?: string | null;
  recruiterId?: string | null;
  recruiterName?: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'draft' | 'pending_approval' | 'open' | 'on_hold' | 'filled' | 'closed' | 'cancelled';
  targetCloseDate?: string | null;
  closedAt?: string | null;
  closedReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateJobRequisitionDto {
  jobTitle: string;
  departmentId?: string | null;
  departmentName?: string | null;
  designationId?: string | null;
  designationName?: string | null;
  locationId?: string | null;
  locationName?: string | null;
  workplaceType?: 'on_site' | 'hybrid' | 'remote';
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'internship';
  experienceLevel?: 'entry' | 'mid' | 'senior' | 'lead' | 'executive';
  openings?: number;
  description?: string | null;
  requirements?: string[];
  responsibilities?: string[];
  skills?: string[];
  experienceMin?: number | null;
  experienceMax?: number | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string;
  hiringManagerId?: string | null;
  hiringManagerName?: string | null;
  recruiterId?: string | null;
  recruiterName?: string | null;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  status?: 'draft' | 'pending_approval' | 'open' | 'on_hold' | 'closed';
  targetCloseDate?: string | null;
}

export interface UpdateJobRequisitionDto extends Partial<CreateJobRequisitionDto> {
  closedReason?: string | null;
}

export interface BackendJobPosting {
  id: string;
  tenantId: string;
  companyId: string;
  requisitionId: string;
  postingCode: string;
  title: string;
  description: string;
  location: string;
  workplaceType: 'on_site' | 'hybrid' | 'remote';
  employmentType: 'full_time' | 'part_time' | 'contract' | 'internship';
  publishedAt?: string | null;
  expiresAt?: string | null;
  status: 'draft' | 'published' | 'paused' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface CreateJobPostingDto {
  requisitionId: string;
  postingCode?: string;
  title: string;
  description: string;
  location: string;
  workplaceType?: 'on_site' | 'hybrid' | 'remote';
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'internship';
  publishedAt?: string | null;
  expiresAt?: string | null;
  status?: 'draft' | 'published' | 'paused' | 'closed';
}

export interface BackendCandidate {
  id: string;
  tenantId: string;
  candidateNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  currentCompany?: string | null;
  currentDesignation?: string | null;
  totalExperienceYears: number;
  relevantExperienceYears: number;
  noticePeriodDays: number;
  currentCtcLpa?: string | null;
  expectedCtcLpa?: string | null;
  skills?: string[];
  tags?: string[];
  source?: string;
  referredBy?: string | null;
  resumeUrl?: string | null;
  resumeFileName?: string | null;
  resumeStorageKey?: string | null;
  resumeMimeType?: string | null;
  resumeSizeBytes?: number | null;
  scanStatus?: 'pending' | 'clean' | 'infected' | 'scan_failed';
  parseStatus?: 'pending' | 'processing' | 'done' | 'failed' | 'failed_no_text' | 'skipped';
  lastParseError?: string | null;
  needsReview?: boolean;
  parsedResumeData?: {
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
    experienceYears?: number | null;
    skills?: string[];
    education?: string[];
    summary?: string | null;
  } | null;
  summary?: string | null;
  legalHold?: boolean;
  anonymizedAt?: string | null;
  status: 'active' | 'archived' | 'blacklisted';
  createdAt: string;
  updatedAt: string;
}

export interface CreateCandidateDto {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  currentCompany?: string | null;
  currentDesignation?: string | null;
  totalExperienceYears?: number;
  relevantExperienceYears?: number;
  noticePeriodDays?: number;
  currentCtcLpa?: number | null;
  expectedCtcLpa?: number | null;
  skills?: string[];
  tags?: string[];
  source?: string;
  referredBy?: string | null;
  resumeUrl?: string | null;
  resumeFileName?: string | null;
  resumeStorageKey?: string | null;
  resumeMimeType?: string | null;
  resumeSizeBytes?: number | null;
  scanStatus?: 'pending' | 'clean' | 'infected' | 'scan_failed';
  parseStatus?: 'pending' | 'processing' | 'done' | 'failed' | 'failed_no_text' | 'skipped';
  lastParseError?: string | null;
  needsReview?: boolean;
  parsedResumeData?: {
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
    experienceYears?: number | null;
    skills?: string[];
    education?: string[];
    summary?: string | null;
  } | null;
  summary?: string | null;
}

export interface UpdateCandidateDto extends Partial<CreateCandidateDto> {
  status?: 'active' | 'archived' | 'blacklisted';
}

export interface BackendApplication {
  id: string;
  tenantId: string;
  companyId: string;
  applicationNumber: string;
  candidateId: string;
  requisitionId: string;
  jobPostingId?: string | null;
  currentStageId?: string | null;
  stage: string;
  status: 'active' | 'hired' | 'rejected' | 'withdrawn';
  rating: number;
  rejectionReason?: string | null;
  appliedAt: string;
  hiredAt?: string | null;
  rejectedAt?: string | null;
  withdrawnAt?: string | null;
  assignedRecruiterId?: string | null;
  candidate?: BackendCandidate | null;
  requisition?: BackendJobRequisition | null;
  posting?: BackendJobPosting | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateApplicationDto {
  candidateId: string;
  requisitionId: string;
  jobPostingId?: string | null;
  assignedRecruiterId?: string | null;
  initialStage?: string;
}

export interface BackendInterviewInterviewer {
  id: string;
  interviewId: string;
  employeeId?: string | null;
  interviewerName: string;
  interviewerEmail?: string | null;
  interviewerRole?: string | null;
}

export interface BackendInterview {
  id: string;
  tenantId: string;
  companyId: string;
  interviewNumber: string;
  applicationId: string;
  roundName: string;
  interviewType: 'screening' | 'technical' | 'system_design' | 'managerial' | 'cultural_fit' | 'hr';
  status: 'scheduled' | 'in_progress' | 'completed' | 'rescheduled' | 'cancelled';
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  timezone?: string;
  locationOrLink?: string | null;
  rescheduleReason?: string | null;
  cancellationReason?: string | null;
  feedbackStatus?: 'pending' | 'submitted';
  feedbackRecommendation?: 'strong_hire' | 'hire' | 'lean_hire' | 'lean_no_hire' | 'no_hire' | null;
  feedbackScore?: number | null;
  feedbackNotes?: string | null;
  feedbackSubmittedAt?: string | null;
  panel?: BackendInterviewInterviewer[];
  application?: BackendApplication | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleInterviewDto {
  applicationId: string;
  roundName: string;
  interviewType?:
    'screening' | 'technical' | 'system_design' | 'managerial' | 'cultural_fit' | 'hr';
  scheduledDate: string;
  startTime: string;
  endTime: string;
  timezone?: string;
  locationOrLink?: string | null;
  panel: Array<{
    employeeId?: string | null;
    interviewerName: string;
    interviewerEmail?: string | null;
    interviewerRole?: string | null;
  }>;
  notes?: string;
}

export interface RescheduleInterviewDto {
  scheduledDate: string;
  startTime: string;
  endTime: string;
  timezone?: string;
  locationOrLink?: string | null;
  reason: string;
}

export interface RecordInterviewFeedbackDto {
  recommendation: 'strong_hire' | 'hire' | 'lean_hire' | 'lean_no_hire' | 'no_hire';
  score?: number;
  notes: string;
}

export interface BackendStage {
  id: string;
  code: string;
  name: string;
  stageType: 'active' | 'terminal_success' | 'terminal_rejection' | 'terminal_withdrawal';
  displayOrder: number;
  isSystem: boolean;
}

export interface BackendActivity {
  id: string;
  applicationId: string;
  candidateId: string;
  actorUserId?: string | null;
  actorName: string;
  type: string;
  title: string;
  content: string;
  createdAt: string;
}

// -----------------------------------------------------------------------------
// Helper Handler
// -----------------------------------------------------------------------------

async function handleResponse<T>(res: Response, defaultErrorMsg: string): Promise<T> {
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    const message = errorJson.error?.message || defaultErrorMsg;
    throw new Error(message);
  }
  const json = await res.json();
  if (json && typeof json === 'object') {
    // 1. Paginated response at root: { items: [...], pagination: {...} }
    if (Array.isArray(json.items)) {
      return json as T;
    }
    // 2. Paginated response with data array: { data: [...], pagination: {...} }
    if (Array.isArray(json.data) && json.pagination) {
      return {
        items: json.data,
        pagination: json.pagination,
      } as unknown as T;
    }
    // 3. Paginated response wrapped in data: { data: { items: [...], pagination: {...} } }
    if (json.data && typeof json.data === 'object' && Array.isArray((json.data as any).items)) {
      return json.data as T;
    }
    // 4. Standard data envelope: { data: ... }
    if (json.data !== undefined) {
      return json.data as T;
    }
  }
  return json as T;
}

const API_BASE = `${appConfig.apiBaseUrl}/hrms/recruitment`;

// -----------------------------------------------------------------------------
// API Client Methods
// -----------------------------------------------------------------------------

// Pipeline Stages
export async function fetchRecruitmentStages(): Promise<BackendStage[]> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey('stages'), async () => {
    const res = await authorizedFetch(`${API_BASE}/stages`);
    return handleResponse<BackendStage[]>(res, 'Failed to fetch recruitment stages');
  });
}

// Job Requisitions
function buildJobRequisitionsQs(params?: {
  page?: number;
  limit?: number;
  status?: string;
  departmentId?: string;
  workplaceType?: string;
  search?: string;
}): string {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.departmentId && params.departmentId !== 'all')
    query.set('departmentId', params.departmentId);
  if (params?.workplaceType && params.workplaceType !== 'all')
    query.set('workplaceType', params.workplaceType);
  if (params?.search) query.set('search', params.search);
  return query.toString();
}

export function peekJobRequisitions(params?: {
  page?: number;
  limit?: number;
  status?: string;
  departmentId?: string;
  workplaceType?: string;
  search?: string;
}): PaginatedResponse<BackendJobRequisition> | null {
  return peekRecruitmentCache<PaginatedResponse<BackendJobRequisition>>(
    getRecruitmentCacheKey('requisitions', buildJobRequisitionsQs(params)),
  );
}

export async function fetchJobRequisitions(params?: {
  page?: number;
  limit?: number;
  status?: string;
  departmentId?: string;
  workplaceType?: string;
  search?: string;
}): Promise<PaginatedResponse<BackendJobRequisition>> {
  const qs = buildJobRequisitionsQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('requisitions', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/requisitions${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendJobRequisition>>(
      res,
      'Failed to fetch job requisitions',
    );
  });
}

export async function fetchJobRequisitionById(id: string): Promise<BackendJobRequisition> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey(`requisitions/${id}`), async () => {
    const res = await authorizedFetch(`${API_BASE}/requisitions/${encodeURIComponent(id)}`);
    return handleResponse<BackendJobRequisition>(res, 'Failed to fetch requisition details');
  });
}

export async function createJobRequisition(
  dto: CreateJobRequisitionDto,
): Promise<BackendJobRequisition> {
  const res = await authorizedFetch(`${API_BASE}/requisitions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendJobRequisition>(res, 'Failed to create job requisition');
  invalidateRecruitmentCache();
  return data;
}

export async function updateJobRequisition(
  id: string,
  dto: UpdateJobRequisitionDto,
): Promise<BackendJobRequisition> {
  const res = await authorizedFetch(`${API_BASE}/requisitions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendJobRequisition>(res, 'Failed to update job requisition');
  invalidateRecruitmentCache();
  return data;
}

export async function closeJobRequisition(
  id: string,
  reason?: string,
): Promise<BackendJobRequisition> {
  const res = await authorizedFetch(`${API_BASE}/requisitions/${encodeURIComponent(id)}/close`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason || 'Requisition closed' }),
  });
  const data = await handleResponse<BackendJobRequisition>(res, 'Failed to close job requisition');
  invalidateRecruitmentCache();
  return data;
}

/** An approver's decision on a requisition pending approval (approved opens it). */
export async function decideJobRequisitionApproval(
  id: string,
  decision: 'approved' | 'rejected',
  comments?: string,
): Promise<BackendJobRequisition> {
  const res = await authorizedFetch(`${API_BASE}/requisitions/${encodeURIComponent(id)}/approval`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, comments }),
  });
  const data = await handleResponse<BackendJobRequisition>(
    res,
    'Failed to record the approval decision',
  );
  invalidateRecruitmentCache();
  return data;
}

// Job Postings
export async function fetchJobPostings(params?: {
  page?: number;
  limit?: number;
  status?: string;
  requisitionId?: string;
}): Promise<PaginatedResponse<BackendJobPosting>> {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.requisitionId) query.set('requisitionId', params.requisitionId);

  const qs = query.toString();
  return cachedRecruitmentFetch(getRecruitmentCacheKey('postings', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/postings${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendJobPosting>>(
      res,
      'Failed to fetch job postings',
    );
  });
}

export async function createJobPosting(dto: CreateJobPostingDto): Promise<BackendJobPosting> {
  const res = await authorizedFetch(`${API_BASE}/postings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendJobPosting>(res, 'Failed to create job posting');
  invalidateRecruitmentCache();
  return data;
}

export async function publishJobPosting(id: string): Promise<BackendJobPosting> {
  const res = await authorizedFetch(`${API_BASE}/postings/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
  });
  const data = await handleResponse<BackendJobPosting>(res, 'Failed to publish job posting');
  invalidateRecruitmentCache();
  return data;
}

export async function closeJobPosting(id: string): Promise<BackendJobPosting> {
  const res = await authorizedFetch(`${API_BASE}/postings/${encodeURIComponent(id)}/close`, {
    method: 'POST',
  });
  const data = await handleResponse<BackendJobPosting>(res, 'Failed to close job posting');
  invalidateRecruitmentCache();
  return data;
}

// Candidates
function buildCandidatesQs(params?: {
  page?: number;
  limit?: number;
  search?: string;
  source?: string;
  status?: string;
  skill?: string;
}): string {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.search) query.set('search', params.search);
  if (params?.source && params.source !== 'all') query.set('source', params.source);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.skill) query.set('skill', params.skill);
  return query.toString();
}

export function peekCandidates(params?: {
  page?: number;
  limit?: number;
  search?: string;
  source?: string;
  status?: string;
  skill?: string;
}): PaginatedResponse<BackendCandidate> | null {
  return peekRecruitmentCache<PaginatedResponse<BackendCandidate>>(
    getRecruitmentCacheKey('candidates', buildCandidatesQs(params)),
  );
}

export async function fetchCandidates(params?: {
  page?: number;
  limit?: number;
  search?: string;
  source?: string;
  status?: string;
  skill?: string;
}): Promise<PaginatedResponse<BackendCandidate>> {
  const qs = buildCandidatesQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('candidates', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/candidates${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendCandidate>>(res, 'Failed to fetch candidates');
  });
}

export interface AtsHealthResponse {
  scannerEngine: string;
  scanCounts: {
    pending: number;
    clean: number;
    infected: number;
    scan_failed: number;
  };
  parseCounts: {
    pending: number;
    processing: number;
    done: number;
    failed: number;
    failed_no_text: number;
    skipped: number;
  };
  needsReviewCount: number;
  parseWorker: {
    activeCount: number;
    maxConcurrency: number;
  };
  retentionScheduler: {
    running: boolean;
    lastScheduledRunAt: string | null;
  };
  aiMode: {
    enabled: boolean;
    strictLocalOnly: boolean;
    model: string | null;
  };
}

export function peekAtsHealth(): AtsHealthResponse | null {
  return peekRecruitmentCache<AtsHealthResponse>(getRecruitmentCacheKey('ats-health'));
}

export async function fetchAtsHealth(options?: { force?: boolean }): Promise<AtsHealthResponse> {
  return cachedRecruitmentFetch(
    getRecruitmentCacheKey('ats-health'),
    async () => {
      const res = await authorizedFetch(`${API_BASE}/ats-health`);
      return handleResponse<AtsHealthResponse>(res, 'Failed to fetch ATS health');
    },
    { ttlMs: 10_000, force: options?.force },
  );
}

export async function fetchCandidateById(id: string): Promise<BackendCandidate> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey(`candidates/${id}`), async () => {
    const res = await authorizedFetch(`${API_BASE}/candidates/${encodeURIComponent(id)}`);
    return handleResponse<BackendCandidate>(res, 'Failed to fetch candidate details');
  });
}

export async function createCandidate(dto: CreateCandidateDto): Promise<BackendCandidate> {
  const res = await authorizedFetch(`${API_BASE}/candidates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendCandidate>(res, 'Failed to create candidate');
  invalidateRecruitmentCache();
  return data;
}

export async function updateCandidate(
  id: string,
  dto: UpdateCandidateDto,
): Promise<BackendCandidate> {
  const res = await authorizedFetch(`${API_BASE}/candidates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendCandidate>(res, 'Failed to update candidate');
  invalidateRecruitmentCache();
  return data;
}

export async function setCandidateLegalHold(
  id: string,
  legalHold: boolean,
): Promise<{ candidateId: string; legalHold: boolean }> {
  const res = await authorizedFetch(`${API_BASE}/candidates/${encodeURIComponent(id)}/legal-hold`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ legalHold }),
  });
  const data = await handleResponse<{ candidateId: string; legalHold: boolean }>(
    res,
    'Failed to update candidate legal hold',
  );
  invalidateRecruitmentCache();
  return data;
}

export async function eraseCandidateData(
  id: string,
): Promise<{ anonymized: boolean; candidateId: string; anonymizedAt: string }> {
  const res = await authorizedFetch(`${API_BASE}/candidates/${encodeURIComponent(id)}/erase`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
  const data = await handleResponse<{
    anonymized: boolean;
    candidateId: string;
    anonymizedAt: string;
  }>(res, 'Failed to erase candidate data');
  invalidateRecruitmentCache();
  return data;
}

// Candidate Applications
function buildApplicationsQs(params?: {
  page?: number;
  limit?: number;
  requisitionId?: string;
  candidateId?: string;
  stage?: string;
  status?: string;
  includeDetails?: boolean;
}): string {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.requisitionId && params.requisitionId !== 'all')
    query.set('requisitionId', params.requisitionId);
  if (params?.candidateId) query.set('candidateId', params.candidateId);
  if (params?.stage && params.stage !== 'all') query.set('stage', params.stage);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.includeDetails === false) query.set('includeDetails', 'false');
  return query.toString();
}

export function peekApplications(params?: {
  page?: number;
  limit?: number;
  requisitionId?: string;
  candidateId?: string;
  stage?: string;
  status?: string;
  includeDetails?: boolean;
}): PaginatedResponse<BackendApplication> | null {
  return peekRecruitmentCache<PaginatedResponse<BackendApplication>>(
    getRecruitmentCacheKey('applications', buildApplicationsQs(params)),
  );
}

export async function fetchApplications(params?: {
  page?: number;
  limit?: number;
  requisitionId?: string;
  candidateId?: string;
  stage?: string;
  status?: string;
  includeDetails?: boolean;
}): Promise<PaginatedResponse<BackendApplication>> {
  const qs = buildApplicationsQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('applications', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/applications${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendApplication>>(
      res,
      'Failed to fetch candidate applications',
    );
  });
}

export async function fetchApplicationById(id: string): Promise<BackendApplication> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey(`applications/${id}`), async () => {
    const res = await authorizedFetch(`${API_BASE}/applications/${encodeURIComponent(id)}`);
    return handleResponse<BackendApplication>(res, 'Failed to fetch application details');
  });
}

export async function createApplication(dto: CreateApplicationDto): Promise<BackendApplication> {
  const res = await authorizedFetch(`${API_BASE}/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendApplication>(res, 'Failed to create application');
  invalidateRecruitmentCache();
  return data;
}

export async function changeApplicationStage(
  id: string,
  stage: string,
  notes?: string,
  /** Required by the API when `stage` is a rejection stage. */
  reason?: string,
): Promise<BackendApplication> {
  const res = await authorizedFetch(`${API_BASE}/applications/${encodeURIComponent(id)}/stage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stage, notes, reason }),
  });
  const data = await handleResponse<BackendApplication>(res, 'Failed to change application stage');
  invalidateRecruitmentCache();
  return data;
}

export async function rejectApplication(
  id: string,
  reason: string,
  notes?: string,
): Promise<BackendApplication> {
  const res = await authorizedFetch(`${API_BASE}/applications/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason, notes }),
  });
  const data = await handleResponse<BackendApplication>(res, 'Failed to reject application');
  invalidateRecruitmentCache();
  return data;
}

export async function withdrawApplication(
  id: string,
  reason?: string,
  notes?: string,
): Promise<BackendApplication> {
  const res = await authorizedFetch(`${API_BASE}/applications/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason, notes }),
  });
  const data = await handleResponse<BackendApplication>(res, 'Failed to withdraw application');
  invalidateRecruitmentCache();
  return data;
}

export async function assignRecruiter(
  id: string,
  recruiterId: string,
): Promise<BackendApplication> {
  const res = await authorizedFetch(
    `${API_BASE}/applications/${encodeURIComponent(id)}/recruiter`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recruiterId }),
    },
  );
  const data = await handleResponse<BackendApplication>(res, 'Failed to assign recruiter');
  invalidateRecruitmentCache();
  return data;
}

export async function addApplicationNote(
  applicationId: string,
  content: string,
  title?: string,
): Promise<BackendActivity> {
  const res = await authorizedFetch(
    `${API_BASE}/applications/${encodeURIComponent(applicationId)}/notes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, title }),
    },
  );
  const data = await handleResponse<BackendActivity>(res, 'Failed to add application note');
  invalidateRecruitmentCache();
  return data;
}

export async function fetchApplicationActivities(
  applicationId: string,
): Promise<BackendActivity[]> {
  return cachedRecruitmentFetch(
    getRecruitmentCacheKey(`applications/${applicationId}/activities`),
    async () => {
      const res = await authorizedFetch(
        `${API_BASE}/applications/${encodeURIComponent(applicationId)}/activities`,
      );
      return handleResponse<BackendActivity[]>(res, 'Failed to fetch application activities');
    },
  );
}

// Interviews
function buildInterviewsQs(params?: {
  page?: number;
  limit?: number;
  applicationId?: string;
  candidateId?: string;
  status?: string;
  scheduledDate?: string;
}): string {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.applicationId) query.set('applicationId', params.applicationId);
  if (params?.candidateId) query.set('candidateId', params.candidateId);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.scheduledDate) query.set('scheduledDate', params.scheduledDate);
  return query.toString();
}

export function peekInterviews(params?: {
  page?: number;
  limit?: number;
  applicationId?: string;
  candidateId?: string;
  status?: string;
  scheduledDate?: string;
}): PaginatedResponse<BackendInterview> | null {
  return peekRecruitmentCache<PaginatedResponse<BackendInterview>>(
    getRecruitmentCacheKey('interviews', buildInterviewsQs(params)),
  );
}

export async function fetchInterviews(params?: {
  page?: number;
  limit?: number;
  applicationId?: string;
  candidateId?: string;
  status?: string;
  scheduledDate?: string;
}): Promise<PaginatedResponse<BackendInterview>> {
  const qs = buildInterviewsQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('interviews', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/interviews${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendInterview>>(res, 'Failed to fetch interviews');
  });
}

export async function fetchInterviewById(id: string): Promise<BackendInterview> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey(`interviews/${id}`), async () => {
    const res = await authorizedFetch(`${API_BASE}/interviews/${encodeURIComponent(id)}`);
    return handleResponse<BackendInterview>(res, 'Failed to fetch interview details');
  });
}

export async function scheduleInterview(dto: ScheduleInterviewDto): Promise<BackendInterview> {
  const res = await authorizedFetch(`${API_BASE}/interviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendInterview>(res, 'Failed to schedule interview');
  invalidateRecruitmentCache();
  return data;
}

export async function rescheduleInterview(
  id: string,
  dto: RescheduleInterviewDto,
): Promise<BackendInterview> {
  const res = await authorizedFetch(`${API_BASE}/interviews/${encodeURIComponent(id)}/reschedule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendInterview>(res, 'Failed to reschedule interview');
  invalidateRecruitmentCache();
  return data;
}

export async function cancelInterview(id: string, reason: string): Promise<BackendInterview> {
  const res = await authorizedFetch(`${API_BASE}/interviews/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  const data = await handleResponse<BackendInterview>(res, 'Failed to cancel interview');
  invalidateRecruitmentCache();
  return data;
}

export async function recordInterviewFeedback(
  id: string,
  dto: RecordInterviewFeedbackDto,
): Promise<BackendInterview> {
  const res = await authorizedFetch(`${API_BASE}/interviews/${encodeURIComponent(id)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendInterview>(res, 'Failed to record interview feedback');
  invalidateRecruitmentCache();
  return data;
}

// -----------------------------------------------------------------------------
// Onboarding Handoff API Types
// -----------------------------------------------------------------------------

export interface BackendOnboardingItem {
  id: string;
  tenantId: string;
  companyId: string;
  candidateId: string;
  applicationId: string;
  createdEmployeeId: string | null;
  status: 'pending_review' | 'ready_for_confirmation' | 'completed' | 'cancelled';
  targetJoiningDate: string | null;
  departmentId: string | null;
  designationId: string | null;
  locationId: string | null;
  reportingManagerId: string | null;
  employmentType: 'full_time' | 'part_time' | 'contract' | 'intern';
  workflowTemplate: string | null;
  assignedPartner: string | null;
  notes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  confirmedByUserId: string | null;
  confirmedAt: string | null;
  cancelledByUserId: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
  candidate: {
    id: string;
    candidateNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    location: string | null;
    currentCompany: string | null;
    currentDesignation: string | null;
  };
  application: {
    id: string;
    stage: string;
    status: string;
    appliedAt: string;
    hiredAt: string | null;
    requisitionId: string;
  };
  requisition?: {
    id: string;
    requisitionNumber: string;
    jobTitle: string;
    departmentId: string | null;
    designationId: string | null;
    locationId: string | null;
    locationName: string | null;
    employmentType: string;
  } | null;
  createdEmployee?: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string | null;
    email: string;
  } | null;
  duplicateCheck?: {
    hasConflict: boolean;
    conflictSeverity: 'none' | 'warning' | 'blocking';
    conflictType?: 'email_exists' | 'phone_exists' | 'name_match' | 'already_onboarded' | null;
    conflictingEmployeeId?: string | null;
    conflictingEmployeeNumber?: string | null;
    conflictingEmployeeName?: string | null;
    message?: string | null;
  };
}

export interface InitiateOnboardingDto {
  targetJoiningDate?: string;
  departmentId?: string;
  designationId?: string;
  locationId?: string;
  reportingManagerId?: string;
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'intern';
  workflowTemplate?: string;
  assignedPartner?: string;
  notes?: string;
}

export interface ReviewOnboardingDto extends InitiateOnboardingDto {
  status?: 'pending_review' | 'ready_for_confirmation';
}

export interface ConfirmOnboardingDto {
  notes?: string;
}

// -----------------------------------------------------------------------------
// Onboarding Handoff API Functions
// -----------------------------------------------------------------------------

function buildOnboardingsQs(
  params: {
    status?: string;
    departmentId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {},
): string {
  const query = new URLSearchParams();
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.departmentId && params.departmentId !== 'all')
    query.set('departmentId', params.departmentId);
  if (params?.search) query.set('search', params.search);
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.offset) query.set('offset', String(params.offset));
  return query.toString();
}

export function peekOnboardings(
  params: {
    status?: string;
    departmentId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {},
): PaginatedResponse<BackendOnboardingItem> | null {
  return peekRecruitmentCache<PaginatedResponse<BackendOnboardingItem>>(
    getRecruitmentCacheKey('onboarding', buildOnboardingsQs(params)),
  );
}

export async function fetchOnboardings(
  params: {
    status?: string;
    departmentId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<PaginatedResponse<BackendOnboardingItem>> {
  const qs = buildOnboardingsQs(params);
  return cachedRecruitmentFetch(getRecruitmentCacheKey('onboarding', qs), async () => {
    const res = await authorizedFetch(`${API_BASE}/onboarding${qs ? `?${qs}` : ''}`);
    return handleResponse<PaginatedResponse<BackendOnboardingItem>>(
      res,
      'Failed to fetch onboarding handoff items',
    );
  });
}

export async function fetchOnboardingById(id: string): Promise<BackendOnboardingItem> {
  return cachedRecruitmentFetch(getRecruitmentCacheKey(`onboarding/${id}`), async () => {
    const res = await authorizedFetch(`${API_BASE}/onboarding/${encodeURIComponent(id)}`);
    return handleResponse<BackendOnboardingItem>(res, 'Failed to fetch onboarding item');
  });
}

export async function initiateOnboarding(
  applicationId: string,
  dto: InitiateOnboardingDto = {},
): Promise<BackendOnboardingItem> {
  const res = await authorizedFetch(
    `${API_BASE}/applications/${encodeURIComponent(applicationId)}/initiate-onboarding`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dto),
    },
  );
  const data = await handleResponse<BackendOnboardingItem>(
    res,
    'Failed to initiate onboarding handoff',
  );
  invalidateRecruitmentCache();
  return data;
}

export async function updateOnboarding(
  id: string,
  dto: ReviewOnboardingDto,
): Promise<BackendOnboardingItem> {
  const res = await authorizedFetch(`${API_BASE}/onboarding/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendOnboardingItem>(
    res,
    'Failed to review onboarding handoff',
  );
  invalidateRecruitmentCache();
  return data;
}

export async function confirmOnboarding(
  id: string,
  dto: ConfirmOnboardingDto = {},
): Promise<BackendOnboardingItem> {
  const res = await authorizedFetch(`${API_BASE}/onboarding/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  const data = await handleResponse<BackendOnboardingItem>(
    res,
    'Failed to confirm onboarding to employee',
  );
  invalidateRecruitmentCache();
  return data;
}

export async function cancelOnboarding(id: string, reason: string): Promise<BackendOnboardingItem> {
  const res = await authorizedFetch(`${API_BASE}/onboarding/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  const data = await handleResponse<BackendOnboardingItem>(
    res,
    'Failed to cancel onboarding handoff',
  );
  invalidateRecruitmentCache();
  return data;
}

export interface StagedResumeUploadResponse {
  uploadId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: 'pending' | 'clean' | 'infected' | 'scan_failed';
}

export interface SignedResumeLinksResponse {
  downloadUrl: string;
  inlineUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds: number;
}

export async function stageResumeUpload(
  fileName: string,
  contentBase64: string,
): Promise<StagedResumeUploadResponse> {
  const res = await authorizedFetch(`${API_BASE}/resumes/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, contentBase64 }),
  });
  return handleResponse<StagedResumeUploadResponse>(res, 'Failed to upload resume');
}

export async function getCandidateResumeLinks(
  candidateId: string,
): Promise<SignedResumeLinksResponse> {
  const res = await authorizedFetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/resume`,
  );
  return handleResponse<SignedResumeLinksResponse>(res, 'Failed to fetch resume link');
}

export async function rescanCandidateResume(
  candidateId: string,
): Promise<{ scanStatus: string; engine: string }> {
  const res = await authorizedFetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/resume/scan`,
    { method: 'POST' },
  );
  const data = await handleResponse<{ scanStatus: string; engine: string }>(
    res,
    'Failed to re-scan resume',
  );
  invalidateRecruitmentCache();
  return data;
}

export async function retryCandidateParse(
  candidateId: string,
): Promise<{ candidateId: string; parseStatus: string }> {
  const res = await authorizedFetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/parse/retry`,
    { method: 'POST' },
  );
  const data = await handleResponse<{ candidateId: string; parseStatus: string }>(
    res,
    'Failed to retry resume parse',
  );
  invalidateRecruitmentCache();
  return data;
}

export interface BulkResumeItemResponse {
  candidate: BackendCandidate;
  application: BackendApplication;
  deduplicated: boolean;
  needsReview: boolean;
}

export async function submitBulkResumeItem(input: {
  stagedResumeUploadId: string;
  requisitionId: string;
  email?: string | null;
  source?: string;
}): Promise<BulkResumeItemResponse> {
  const res = await authorizedFetch(`${API_BASE}/candidates/bulk-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await handleResponse<BulkResumeItemResponse>(
    res,
    'Failed to process bulk resume item',
  );
  invalidateRecruitmentCache();
  return data;
}
