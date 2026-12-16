export interface PublicCareersPortalMeta {
  companyName: string;
  logoUrl: string | null;
  retentionMonths: number;
  aiProcessingEnabled: boolean;
  consentVersion: string;
  captchaRequired: boolean;
  /** Widget to render when captchaRequired. */
  captchaProvider?: 'turnstile' | 'recaptcha' | null;
  captchaSiteKey?: string | null;
}

export interface PublicJobView {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  workplaceType: string;
  employmentType: string;
  experienceLevel: string;
  description: string;
  requirements: string[];
  responsibilities: string[];
  skills: string[];
  publishedAt: string | null;
  compensation: { currency: string; min: string | null; max: string | null } | null;
}

export interface PublicJobsListResponse {
  portal: PublicCareersPortalMeta;
  jobs: PublicJobView[];
}

export interface PublicStageResumeResponse {
  stagingToken: string;
  fileName: string;
  sizeBytes: number;
}

export interface PublicApplyResponse {
  received: true;
  message: string;
}

async function parsePublicResponse<T>(res: Response, fallbackMsg: string): Promise<T> {
  const json = (await res.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  if (!res.ok) {
    throw new Error(json?.error?.message || fallbackMsg);
  }
  if (!json || json.data === undefined) {
    throw new Error(fallbackMsg);
  }
  return json.data;
}

export async function fetchPublicCareersJobs(companySlug: string): Promise<PublicJobsListResponse> {
  const res = await fetch(`/api/v1/public/careers/${encodeURIComponent(companySlug)}/jobs`);
  return parsePublicResponse<PublicJobsListResponse>(res, 'Careers portal not found');
}

export async function stagePublicCareersResume(
  companySlug: string,
  input: { fileName: string; contentBase64: string; sessionNonce: string },
): Promise<PublicStageResumeResponse> {
  const res = await fetch(
    `/api/v1/public/careers/${encodeURIComponent(companySlug)}/resumes/upload`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return parsePublicResponse<PublicStageResumeResponse>(res, 'Failed to upload resume');
}

export async function submitPublicCareersApplication(
  companySlug: string,
  jobId: string,
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    coverNote?: string;
    consentAccepted: boolean;
    aiConsentAccepted?: boolean;
    stagingToken?: string;
    sessionNonce?: string;
    honeypot?: string;
    captchaToken?: string;
  },
): Promise<PublicApplyResponse> {
  const res = await fetch(
    `/api/v1/public/careers/${encodeURIComponent(companySlug)}/jobs/${encodeURIComponent(jobId)}/apply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return parsePublicResponse<PublicApplyResponse>(res, 'Failed to submit application');
}
