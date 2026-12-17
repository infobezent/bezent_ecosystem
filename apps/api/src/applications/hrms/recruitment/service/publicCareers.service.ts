import crypto from 'node:crypto';
import { and, desc, eq, gte, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  candidateApplications,
  companies,
  companyAiSettings,
  departments,
  employeeNotifications,
  jobPostings,
  jobRequisitions,
  locations,
  recruitmentActivities,
  recruitmentSettings,
  recruitmentStagedResumes,
} from '../../../../db/schema.js';
import { AppError, NotFoundError, ValidationError } from '../../../../app/errors/AppError.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';
import { resolveFileSigningSecret } from '../../../../platform/data/files/signedFileToken.js';
import {
  getCaptchaPublicConfig,
  getCaptchaVerifier,
  isCaptchaConfigured,
} from '../../../../platform/security/captchaVerifier.js';
import { getRateLimitStore } from '../../../../platform/security/publicRateLimiter.js';
import {
  buildStagedResumeKey,
  resumeStorageService,
  trackRecruitmentBackgroundJob,
  validateResumeUpload,
} from './resumeStorage.service.js';
import { normalizeEmail } from './candidateNormalization.js';
import { recruitmentService } from './recruitment.service.js';

export const PUBLIC_CONSENT_VERSION = '2026-12-v1';
export const PUBLIC_TMP_TTL_MS = 60 * 60 * 1000; // 1 hour

export const PUBLIC_CAREERS_RATE_LIMITS = {
  jobsListingPerIp: { windowMs: 60_000, maxRequests: 60 },
  resumeUploadPerIp: { windowMs: 15 * 60_000, maxRequests: 10 },
  applyPerIp: { windowMs: 15 * 60_000, maxRequests: 10 },
  applyPerEmail: { windowMs: 60 * 60_000, maxRequests: 5 },
} as const;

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

export interface PublicCareersPortalMeta {
  companyName: string;
  logoUrl: string | null;
  retentionMonths: number;
  aiProcessingEnabled: boolean;
  consentVersion: string;
  captchaRequired: boolean;
  /** Widget to render when captchaRequired; null when none is configured. */
  captchaProvider: 'turnstile' | 'recaptcha' | null;
  captchaSiteKey: string | null;
}

export interface PublicApplyReceipt {
  received: true;
  message: string;
}

const GENERIC_RECEIPT: PublicApplyReceipt = {
  received: true,
  message: 'Application received. Thank you for applying.',
};

function hashForLog(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function createStagingToken(uploadId: string, sessionNonce: string): string {
  // Same deployment secret as signed resume URLs (required in production, random per
  // process in development); the purpose prefix keeps the two token types apart.
  const mac = crypto
    .createHmac('sha256', resolveFileSigningSecret())
    .update(`public-stage:${uploadId}:${sessionNonce}`)
    .digest('hex')
    .slice(0, 32);
  return `${uploadId}.${mac}`;
}

function verifyStagingToken(token: string, sessionNonce: string): string {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new ValidationError('Invalid resume staging token');
  }
  const expected = createStagingToken(parts[0], sessionNonce);
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ValidationError('Invalid or mismatched resume staging token');
  }
  return parts[0];
}

export class PublicCareersService {
  private async resolveEnabledPortal(companySlug: string) {
    const cleanSlug = companySlug.trim().toLowerCase();
    if (!cleanSlug) {
      throw new NotFoundError('Careers portal not found');
    }

    const db = getDb();
    const [company] = await db
      .select()
      .from(companies)
      .where(and(eq(companies.slug, cleanSlug), eq(companies.status, 'active')))
      .limit(1);

    if (!company) {
      throw new NotFoundError('Careers portal not found');
    }

    const [settings] = await db
      .select()
      .from(recruitmentSettings)
      .where(
        and(
          eq(recruitmentSettings.tenantId, company.tenantId),
          eq(recruitmentSettings.companyId, company.id),
        ),
      )
      .limit(1);

    // Identical 404 whether slug is unknown or publicCareersEnabled === false
    if (settings && settings.publicCareersEnabled === false) {
      throw new NotFoundError('Careers portal not found');
    }

    const [aiCfg] = await db
      .select({
        enabled: companyAiSettings.enabled,
        strictLocalOnly: companyAiSettings.strictLocalOnly,
      })
      .from(companyAiSettings)
      .where(
        and(
          eq(companyAiSettings.tenantId, company.tenantId),
          eq(companyAiSettings.companyId, company.id),
        ),
      )
      .limit(1);

    const aiProcessingEnabled = Boolean(aiCfg && aiCfg.enabled && !aiCfg.strictLocalOnly);

    const meta: PublicCareersPortalMeta = {
      companyName: company.displayName || company.name,
      logoUrl: company.logoUrl ?? null,
      retentionMonths: settings?.talentPoolConsentMonths ?? 12,
      aiProcessingEnabled,
      consentVersion: PUBLIC_CONSENT_VERSION,
      captchaRequired: isCaptchaConfigured(),
      captchaProvider: getCaptchaPublicConfig().provider,
      captchaSiteKey: getCaptchaPublicConfig().siteKey,
    };

    return {
      company,
      settings,
      meta,
      dailyCap: settings?.publicDailyApplicationCap ?? 100,
    };
  }

  /**
   * Explicit allow-list serializer for public job openings.
   * Never exposes internal notes, hiring manager emails, candidate counts, or tenant/company IDs.
   */
  private serializePublicJob(row: {
    posting: typeof jobPostings.$inferSelect;
    req: typeof jobRequisitions.$inferSelect;
    departmentName: string | null;
    locationName: string | null;
  }): PublicJobView {
    const { posting, req, departmentName, locationName } = row;
    return {
      id: posting.id,
      title: posting.title || req.jobTitle,
      department: departmentName ?? null,
      location: posting.location || locationName || null,
      workplaceType: posting.workplaceType,
      employmentType: posting.employmentType,
      experienceLevel: req.experienceLevel,
      description: posting.description || req.description || '',
      requirements: Array.isArray(req.requirements) ? req.requirements : [],
      responsibilities: Array.isArray(req.responsibilities) ? req.responsibilities : [],
      skills: Array.isArray(req.skills) ? req.skills : [],
      publishedAt: posting.publishedAt ? new Date(posting.publishedAt).toISOString() : null,
      compensation: req.isCompensationPublic
        ? {
            currency: req.currency,
            min: req.salaryMin ?? null,
            max: req.salaryMax ?? null,
          }
        : null,
    };
  }

  async listPublicJobs(companySlug: string): Promise<{
    portal: PublicCareersPortalMeta;
    jobs: PublicJobView[];
  }> {
    const { company, meta } = await this.resolveEnabledPortal(companySlug);
    const db = getDb();

    const rows = await db
      .select({
        posting: jobPostings,
        req: jobRequisitions,
        departmentName: departments.name,
        locationName: locations.name,
      })
      .from(jobPostings)
      .innerJoin(jobRequisitions, eq(jobPostings.requisitionId, jobRequisitions.id))
      .leftJoin(departments, eq(jobRequisitions.departmentId, departments.id))
      .leftJoin(locations, eq(jobRequisitions.locationId, locations.id))
      .where(
        and(
          eq(jobPostings.tenantId, company.tenantId),
          eq(jobPostings.companyId, company.id),
          eq(jobPostings.status, 'published'),
          eq(jobRequisitions.status, 'open'),
        ),
      )
      .orderBy(desc(jobPostings.publishedAt));

    return {
      portal: meta,
      jobs: rows.map((r) => this.serializePublicJob(r)),
    };
  }

  async getPublicJobById(
    companySlug: string,
    jobId: string,
  ): Promise<{ portal: PublicCareersPortalMeta; job: PublicJobView }> {
    const { company, meta } = await this.resolveEnabledPortal(companySlug);
    const db = getDb();

    const [row] = await db
      .select({
        posting: jobPostings,
        req: jobRequisitions,
        departmentName: departments.name,
        locationName: locations.name,
      })
      .from(jobPostings)
      .innerJoin(jobRequisitions, eq(jobPostings.requisitionId, jobRequisitions.id))
      .leftJoin(departments, eq(jobRequisitions.departmentId, departments.id))
      .leftJoin(locations, eq(jobRequisitions.locationId, locations.id))
      .where(
        and(
          eq(jobPostings.id, jobId),
          eq(jobPostings.tenantId, company.tenantId),
          eq(jobPostings.companyId, company.id),
          eq(jobPostings.status, 'published'),
          eq(jobRequisitions.status, 'open'),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundError('Job opening not found');
    }

    return {
      portal: meta,
      job: this.serializePublicJob(row),
    };
  }

  async stagePublicResume(
    companySlug: string,
    input: { fileName: string; contentBase64: string; sessionNonce: string },
  ): Promise<{ stagingToken: string; fileName: string; sizeBytes: number }> {
    const { company } = await this.resolveEnabledPortal(companySlug);

    if (!input.sessionNonce || input.sessionNonce.trim().length < 8) {
      throw new ValidationError('Valid sessionNonce is required');
    }
    if (!input.contentBase64 || typeof input.contentBase64 !== 'string') {
      throw new ValidationError('contentBase64 is required');
    }

    const cleanBase64 = input.contentBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const validated = validateResumeUpload({ buffer, fileName: input.fileName });

    const storageKey = buildStagedResumeKey(company.tenantId, company.id, validated.safeFileName);
    const storage = getStorageProvider();
    await storage.put({
      path: storageKey,
      data: validated.buffer,
      contentType: validated.mimeType,
    });

    const uploadId = generateSurrogateId('stg');
    const stagingToken = createStagingToken(uploadId, input.sessionNonce.trim());
    const expiresAt = new Date(Date.now() + PUBLIC_TMP_TTL_MS);

    const db = getDb();
    await db.insert(recruitmentStagedResumes).values({
      id: uploadId,
      tenantId: company.tenantId,
      companyId: company.id,
      storageKey,
      fileName: validated.safeFileName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      scanStatus: 'pending',
      stagingToken,
      expiresAt,
    });

    return {
      stagingToken,
      fileName: validated.safeFileName,
      sizeBytes: validated.sizeBytes,
    };
  }

  async submitPublicApplication(
    companySlug: string,
    jobId: string,
    input: {
      firstName?: unknown;
      lastName?: unknown;
      email?: unknown;
      phone?: unknown;
      coverNote?: unknown;
      consentAccepted?: unknown;
      aiConsentAccepted?: unknown;
      stagingToken?: unknown;
      sessionNonce?: unknown;
      honeypot?: unknown;
      captchaToken?: unknown;
    },
    clientIp: string,
  ): Promise<PublicApplyReceipt> {
    const { company, settings, meta, dailyCap } = await this.resolveEnabledPortal(companySlug);

    // 1. Honeypot: silently accept-and-discard bot submissions with identical generic receipt
    if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
      return GENERIC_RECEIPT;
    }

    // 2. Validate fields
    const firstName = typeof input.firstName === 'string' ? input.firstName.trim() : '';
    const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
    const coverNote = typeof input.coverNote === 'string' ? input.coverNote.trim() : '';

    if (!firstName || firstName.length > 100) {
      throw new ValidationError('First name is required (max 100 chars)');
    }
    if (!lastName || lastName.length > 100) {
      throw new ValidationError('Last name is required (max 100 chars)');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ValidationError('Valid email address is required');
    }
    if (coverNote.length > 2000) {
      throw new ValidationError('Cover note cannot exceed 2000 characters');
    }
    if (input.consentAccepted !== true) {
      throw new ValidationError('Privacy consent acceptance is required');
    }
    if (meta.aiProcessingEnabled && input.aiConsentAccepted !== true) {
      throw new ValidationError('AI-processing consent is required for this company portal');
    }

    // 3. Per-normalized-email rate limit
    const normEmail = normalizeEmail(email);
    const emailLimit = await getRateLimitStore().consume(
      `apply:email:${company.id}:${normEmail}`,
      PUBLIC_CAREERS_RATE_LIMITS.applyPerEmail,
    );
    if (!emailLimit.allowed) {
      throw new AppError(
        'Unable to accept applications right now. Please try again later.',
        429,
        'APPLICATION_LIMIT_EXCEEDED',
      );
    }

    // 4. CAPTCHA verification when configured or in production
    if (isCaptchaConfigured() || process.env.NODE_ENV === 'production') {
      const captchaToken = typeof input.captchaToken === 'string' ? input.captchaToken : undefined;
      const captchaRes = await getCaptchaVerifier().verify(captchaToken, clientIp);
      if (!captchaRes.ok) {
        throw new AppError(
          captchaRes.reason || 'CAPTCHA verification failed',
          400,
          'CAPTCHA_FAILED',
        );
      }
    }

    // 5. Verify job posting + requisition exist and are published/open
    const db = getDb();
    const [jobRow] = await db
      .select({ posting: jobPostings, req: jobRequisitions })
      .from(jobPostings)
      .innerJoin(jobRequisitions, eq(jobPostings.requisitionId, jobRequisitions.id))
      .where(
        and(
          eq(jobPostings.id, jobId),
          eq(jobPostings.tenantId, company.tenantId),
          eq(jobPostings.companyId, company.id),
          eq(jobPostings.status, 'published'),
          eq(jobRequisitions.status, 'open'),
        ),
      )
      .limit(1);

    if (!jobRow) {
      throw new NotFoundError('Job opening not found');
    }

    // 6. Verify & atomically consume single-use, TTL-bound stagingToken
    let stagedUploadId: string | null = null;
    let consumingLock: string | null = null;
    if (typeof input.stagingToken === 'string' && input.stagingToken.trim()) {
      const nonce = typeof input.sessionNonce === 'string' ? input.sessionNonce.trim() : '';
      if (!nonce) {
        throw new ValidationError('sessionNonce is required when submitting a staged resume');
      }
      const candidateUploadId = verifyStagingToken(input.stagingToken.trim(), nonce);
      const now = new Date();
      const [stagedRow] = await db
        .select()
        .from(recruitmentStagedResumes)
        .where(
          and(
            eq(recruitmentStagedResumes.id, candidateUploadId),
            eq(recruitmentStagedResumes.companyId, company.id),
            isNull(recruitmentStagedResumes.attachedCandidateId),
            or(
              isNull(recruitmentStagedResumes.expiresAt),
              gte(recruitmentStagedResumes.expiresAt, now),
            ),
          ),
        )
        .limit(1);

      if (!stagedRow) {
        throw new ValidationError('Staging token is invalid, expired, or already used');
      }
      // Mark consumed immediately with timestamped lock for TTL recovery on crash
      consumingLock = `CONSUMING:${Date.now()}`;
      const [updResult] = (await db.execute(
        sql`UPDATE recruitment_staged_resumes
            SET attached_candidate_id = ${consumingLock}
            WHERE id = ${candidateUploadId}
              AND attached_candidate_id IS NULL`,
      )) as unknown as [{ affectedRows?: number }, unknown];
      if (!updResult?.affectedRows) {
        throw new ValidationError('Staging token has already been used');
      }
      stagedUploadId = candidateUploadId;
    }

    const releaseStagingLock = async () => {
      if (!stagedUploadId || !consumingLock) return;
      await db
        .execute(
          sql`UPDATE recruitment_staged_resumes
              SET attached_candidate_id = NULL
              WHERE id = ${stagedUploadId}
                AND attached_candidate_id = ${consumingLock}`,
        )
        .catch(() => {});
    };

    // 7. Per-company daily application cap (atomic store gate + DB count fallback).
    // Checked last, after every validation, so rejected submissions do not use up slots.
    const todayStr = new Date().toISOString().slice(0, 10);
    const capGate = await getRateLimitStore().consume(`pub:dailyCap:${company.id}:${todayStr}`, {
      windowMs: 24 * 60 * 60 * 1000,
      maxRequests: dailyCap,
    });
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    // Only portal applications count: they are the only ones recorded with the
    // applicant's consent (HR-entered and bulk-uploaded applications have none).
    const [countRow] = await db
      .select({ cnt: sql<number>`COUNT(*)` })
      .from(candidateApplications)
      .where(
        and(
          eq(candidateApplications.companyId, company.id),
          gte(candidateApplications.appliedAt, dayStart),
          isNotNull(candidateApplications.consentAcceptedAt),
        ),
      );
    if (!capGate.allowed || Number(countRow?.cnt ?? 0) >= dailyCap) {
      await releaseStagingLock();
      if (settings && settings.dailyCapNotifiedDate !== todayStr) {
        await db
          .update(recruitmentSettings)
          .set({ dailyCapNotifiedDate: todayStr })
          .where(eq(recruitmentSettings.id, settings.id));
        if (jobRow.req.recruiterId) {
          void db
            .insert(employeeNotifications)
            .values({
              id: generateSurrogateId('notif'),
              tenantId: company.tenantId,
              companyId: company.id,
              employeeId: jobRow.req.recruiterId,
              type: 'warning',
              title: 'Public Careers Daily Application Cap Reached',
              message: `Daily public application cap (${dailyCap}) was reached for ${company.name}.`,
            })
            .catch(() => {});
        }
      }
      throw new AppError(
        'Unable to accept applications right now. Please try again later.',
        429,
        'APPLICATION_LIMIT_EXCEEDED',
      );
    }

    // 8. Reuse Phase 1 race-safe intake (dedup, unique index, cooldown)
    let intake;
    try {
      intake = await recruitmentService.submitCandidateIntake(
        company.tenantId,
        company.id,
        {
          firstName,
          lastName,
          email,
          phone: phone || null,
          requisitionId: jobRow.req.id,
          jobPostingId: jobRow.posting.id,
          source: 'career_page',
          stagedResumeUploadId: stagedUploadId,
          summary: coverNote || null,
          consentAcceptedAt: new Date(),
          consentVersion: PUBLIC_CONSENT_VERSION,
          aiConsentAccepted: Boolean(input.aiConsentAccepted),
        },
        { name: 'Public Careers Portal', companyId: company.id },
      );
    } catch (err) {
      await releaseStagingLock();
      throw err;
    }

    // 9. Defer malware scan + recruiter notification asynchronously so new, existing, and cooldown paths have timing parity
    setImmediate(() => {
      if (stagedUploadId) {
        void trackRecruitmentBackgroundJob(
          resumeStorageService
            .scanCandidateResume(company.tenantId, company.id, intake.candidate.id)
            .then(async (scanRes) => {
              if (scanRes?.scanStatus === 'infected') {
                await db.insert(recruitmentActivities).values({
                  id: generateSurrogateId('act'),
                  tenantId: company.tenantId,
                  companyId: company.id,
                  applicationId: intake.application.id,
                  candidateId: intake.candidate.id,
                  actorName: 'Security Scanner',
                  type: 'note',
                  title: 'Resume Quarantined (Malware Detected)',
                  content:
                    'Public careers upload was quarantined by malware scanning. Application flagged for HR review.',
                  metadata: { scanStatus: 'infected', engine: scanRes.engine },
                });
              }
            })
            .catch(() => {}),
        );
      }
      if (jobRow.req.recruiterId && settings?.notifyOnNewApplication !== false) {
        void db
          .insert(employeeNotifications)
          .values({
            id: generateSurrogateId('notif'),
            tenantId: company.tenantId,
            companyId: company.id,
            employeeId: jobRow.req.recruiterId,
            type: 'info',
            title: 'New Public Career Application',
            message: `A new application was received for ${jobRow.req.jobTitle} (${jobRow.req.requisitionNumber}).`,
          })
          .catch(() => {});
      }
    });

    // Log only opaque IDs and hashed email — never raw PII
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        JSON.stringify({
          type: 'public_career_apply',
          jobId: jobRow.posting.id,
          emailHash: hashForLog(normEmail),
          referenceId: intake.application.id,
        }),
      );
    }

    return GENERIC_RECEIPT;
  }
}

export const publicCareersService = new PublicCareersService();
