import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { and, eq, inArray } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { parseTrustProxy } from '../../../app/config/env.js';
import { getDb } from '../../../db/connection.js';
import {
  auditLogs,
  candidateApplications,
  candidates,
  companies,
  jobPostings,
  jobRequisitions,
  rateLimitBuckets,
  recruitmentActivities,
  recruitmentAssessments,
  recruitmentCandidateCounters,
  recruitmentInterviews,
  recruitmentOffers,
  recruitmentOnboardings,
  recruitmentSettings,
  recruitmentStagedResumes,
  recruitmentTalentPool,
  tenants,
} from '../../../db/schema.js';
import {
  LocalStorageProvider,
  setStorageProvider,
} from '../../../platform/data/files/fileStorage.js';
import {
  DevNoOpMalwareScanner,
  setMalwareScanner,
} from '../../../platform/data/files/malwareScanner.js';
import {
  DbRateLimitStore,
  InMemoryRateLimitStore,
  setRateLimitStore,
  warnIfMemoryRateLimiterInProduction,
} from '../../../platform/security/publicRateLimiter.js';
import { candidateRetentionService } from '../recruitment/service/candidateRetention.service.js';
import { RETENTION_PII_FIELDS } from '../recruitment/service/atsScoring.service.js';
import {
  extractResumeTextInIsolatedWorker,
  ResumeParseWorkerService,
} from '../recruitment/service/resumeParseWorker.service.js';
import {
  drainRecruitmentBackgroundJobs,
  resumeStorageService,
} from '../recruitment/service/resumeStorage.service.js';
import { backfillCompanySlugs } from '../recruitment/service/backfillCompanySlugs.js';

const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

describe('Phase 4 — Step 0 Hardening, Retention Sweep & Manual Erasure (MySQL)', () => {
  const app = createApp({ trustProxy: false });
  const tenantId = 'tenant_p4_ret';
  const companyId = 'comp_p4_ret';
  const companySlug = 'acme-p4-ret';
  const reqId = 'req_p4_ret';
  const postId = 'post_p4_ret';
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-p4-ret-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());

    const db = getDb();
    await db
      .insert(tenants)
      .values({ id: tenantId, name: 'P4 Tenant', status: 'active' })
      .onDuplicateKeyUpdate({ set: { name: 'P4 Tenant' } });

    await db
      .insert(companies)
      .values({
        id: companyId,
        tenantId,
        name: 'Acme P4 Co',
        code: 'ACMEP4',
        slug: companySlug,
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { slug: companySlug } });

    await db
      .insert(recruitmentSettings)
      .values({
        id: 'set_p4_ret',
        tenantId,
        companyId,
        publicCareersEnabled: true,
        reapplicationCooldownDays: 30,
        talentPoolConsentMonths: 12,
        publicDailyApplicationCap: 500,
      })
      .onDuplicateKeyUpdate({
        set: {
          publicCareersEnabled: true,
          talentPoolConsentMonths: 12,
          reapplicationCooldownDays: 30,
        },
      });

    await db
      .insert(jobRequisitions)
      .values({
        id: reqId,
        tenantId,
        companyId,
        requisitionNumber: 'REQ-P4-001',
        jobTitle: 'Staff Engineer',
        openings: 2,
        status: 'open',
      })
      .onDuplicateKeyUpdate({ set: { status: 'open' } });

    await db
      .insert(jobPostings)
      .values({
        id: postId,
        tenantId,
        companyId,
        requisitionId: reqId,
        postingCode: 'POST-P4-001',
        title: 'Staff Engineer',
        description: 'Build reliable systems.',
        location: 'Remote',
        workplaceType: 'remote',
        employmentType: 'full_time',
        status: 'published',
      })
      .onDuplicateKeyUpdate({ set: { status: 'published' } });
  });

  afterAll(async () => {
    await drainRecruitmentBackgroundJobs();
    setRateLimitStore(new InMemoryRateLimitStore());
    const db = getDb();
    await db.delete(auditLogs).where(eq(auditLogs.tenantId, tenantId));
    await db.delete(recruitmentTalentPool).where(eq(recruitmentTalentPool.tenantId, tenantId));
    await db.delete(recruitmentAssessments).where(eq(recruitmentAssessments.tenantId, tenantId));
    await db.delete(recruitmentOffers).where(eq(recruitmentOffers.tenantId, tenantId));
    await db.delete(recruitmentOnboardings).where(eq(recruitmentOnboardings.tenantId, tenantId));
    await db.delete(recruitmentInterviews).where(eq(recruitmentInterviews.tenantId, tenantId));
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.tenantId, tenantId));
    await db
      .delete(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.tenantId, tenantId));
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));
    await db
      .delete(recruitmentCandidateCounters)
      .where(eq(recruitmentCandidateCounters.tenantId, tenantId));
    await db.delete(jobPostings).where(eq(jobPostings.tenantId, tenantId));
    await db.delete(jobRequisitions).where(eq(jobRequisitions.tenantId, tenantId));
    await db.delete(recruitmentSettings).where(eq(recruitmentSettings.tenantId, tenantId));
    await db.delete(companies).where(eq(companies.tenantId, tenantId));
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    const db = getDb();
    await db.delete(rateLimitBuckets);
    setRateLimitStore(new InMemoryRateLimitStore());
  });

  // ---------------------------------------------------------------------------
  // Step 0 Fixes
  // ---------------------------------------------------------------------------

  it('Step 0: RateLimitStore supports both InMemoryRateLimitStore and DbRateLimitStore, and warns in production', async () => {
    const memStore = new InMemoryRateLimitStore();
    const rule = { windowMs: 60_000, maxRequests: 2 };
    expect((await memStore.consume('mem:k1', rule)).allowed).toBe(true);
    expect((await memStore.consume('mem:k1', rule)).allowed).toBe(true);
    expect((await memStore.consume('mem:k1', rule)).allowed).toBe(false);

    const dbStore = new DbRateLimitStore();
    expect((await dbStore.consume('db:k1', rule)).allowed).toBe(true);
    expect((await dbStore.consume('db:k1', rule)).allowed).toBe(true);
    const third = await dbStore.consume('db:k1', rule);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const prevEnv = process.env.NODE_ENV;
    const prevStore = process.env.RATE_LIMIT_STORE;
    process.env.NODE_ENV = 'production';
    process.env.RATE_LIMIT_STORE = 'memory';
    setRateLimitStore(memStore);
    warnIfMemoryRateLimiterInProduction();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('RATE_LIMIT_STORE=memory is active in production'),
    );
    process.env.NODE_ENV = prevEnv;
    if (prevStore === undefined) delete process.env.RATE_LIMIT_STORE;
    else process.env.RATE_LIMIT_STORE = prevStore;
    warnSpy.mockRestore();
  });

  it('Step 0: parseTrustProxy forbids blind "true" and spoofed X-Forwarded-For does not bypass IP rate limit', async () => {
    expect(() => parseTrustProxy('true')).toThrow(/TRUST_PROXY=true/);

    // Configure low limit via DbRateLimitStore or InMemoryRateLimitStore:
    // publicCareers apply IP limit is 10 per 15 min. Send 10 requests with different spoofed X-Forwarded-For.
    const results: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(app)
        .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
        .set('X-Forwarded-For', `203.0.113.${i + 1}`)
        .send({
          firstName: 'Spoof',
          lastName: 'Test',
          email: `spoof-${i}@example.com`,
          phone: '+919876543210',
          consentAccepted: true,
        });
      results.push(res.status);
    }
    expect(results.slice(0, 10).every((s) => s === 202)).toBe(true);
    expect(results[10]).toBe(429);
  });

  it('Step 0: staging token is random, single-use, and rejected on reuse', async () => {
    const sessionNonce = 'nonce-single-use-1';
    const uploadRes = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'resume.pdf',
        contentBase64: PDF_BYTES.toString('base64'),
        sessionNonce,
      });
    expect(uploadRes.status).toBe(201);
    const token = uploadRes.body.data.stagingToken;
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(20);

    // First apply succeeds
    const first = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
      .send({
        firstName: 'Single',
        lastName: 'Use',
        email: 'singleuse@example.com',
        phone: '+919876543211',
        consentAccepted: true,
        stagingToken: token,
        sessionNonce,
      });
    expect(first.status).toBe(202);

    // Second apply reusing the same stagingToken must be rejected
    const second = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
      .send({
        firstName: 'Single',
        lastName: 'Use2',
        email: 'singleuse2@example.com',
        phone: '+919876543212',
        consentAccepted: true,
        stagingToken: token,
        sessionNonce,
      });
    expect(second.status).toBe(400);
    expect(second.body.error?.code).toBe('VALIDATION_ERROR');
  });

  it('Step 0: public apply returns identical status/body and coarse timing parity for new, existing, and cooldown paths', async () => {
    const t0 = performance.now();
    const resNew = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
      .send({
        firstName: 'Parity',
        lastName: 'User',
        email: 'parity@example.com',
        phone: '+919876543213',
        consentAccepted: true,
      });
    const dNew = performance.now() - t0;

    const t1 = performance.now();
    const resCooldown = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
      .send({
        firstName: 'Parity',
        lastName: 'User',
        email: 'parity@example.com',
        phone: '+919876543213',
        consentAccepted: true,
      });
    const dCooldown = performance.now() - t1;

    expect(resNew.status).toBe(202);
    expect(resCooldown.status).toBe(202);
    expect(resCooldown.body).toEqual(resNew.body);
    // Coarse timing parity: neither path should be orders of magnitude slower (>500ms gap)
    expect(Math.abs(dNew - dCooldown)).toBeLessThan(500);
  });

  it('Step 0: backfillCompanySlugs is idempotent and collision-safe', async () => {
    const db = getDb();
    const c1 = 'comp_slug_bf_1';
    const c2 = 'comp_slug_bf_2';
    await db
      .insert(companies)
      .values([
        { id: c1, tenantId, name: 'Duplicate Slug Co', code: 'DS1', slug: null, status: 'active' },
        { id: c2, tenantId, name: 'Duplicate Slug Co', code: 'DS2', slug: null, status: 'active' },
      ])
      .onDuplicateKeyUpdate({ set: { slug: null } });

    const first = await backfillCompanySlugs({ dryRun: false });
    expect(first.updated).toBeGreaterThanOrEqual(2);

    const rows = await db
      .select({ id: companies.id, slug: companies.slug })
      .from(companies)
      .where(inArray(companies.id, [c1, c2]));
    expect(rows[0]!.slug).toBeTruthy();
    expect(rows[1]!.slug).toBeTruthy();
    expect(rows[0]!.slug).not.toBe(rows[1]!.slug);

    const second = await backfillCompanySlugs({ dryRun: false });
    expect(second.updated).toBe(0);

    // Two instances running the startup backfill at once neither fail nor collide
    await db
      .update(companies)
      .set({ slug: null })
      .where(inArray(companies.id, [c1, c2]));
    await expect(
      Promise.all([
        backfillCompanySlugs({ dryRun: false }),
        backfillCompanySlugs({ dryRun: false }),
      ]),
    ).resolves.toHaveLength(2);
    const raced = await db
      .select({ slug: companies.slug })
      .from(companies)
      .where(inArray(companies.id, [c1, c2]));
    expect(raced.every((r) => Boolean(r.slug))).toBe(true);
    expect(new Set(raced.map((r) => r.slug)).size).toBe(2);

    await db.delete(companies).where(inArray(companies.id, [c1, c2]));
  });

  // ---------------------------------------------------------------------------
  // Retention Sweep & Manual Erasure
  // ---------------------------------------------------------------------------

  it('Retention sweep: processes eligible terminal old candidates, skips hired/active/legalHold/within-retention, wipes all PII fields, deletes files, avoids unique collision, and logs no PII', async () => {
    const db = getDb();
    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000); // > 12 months
    const recentDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // < 12 months

    const storage = new LocalStorageProvider({ rootDir: tempDir });
    setStorageProvider(storage);

    const eligibleKey1 = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/elig1.pdf`;
    const eligibleKey2 = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/elig2.pdf`;
    await storage.put({ path: eligibleKey1, data: PDF_BYTES, contentType: 'application/pdf' });
    await storage.put({ path: eligibleKey2, data: PDF_BYTES, contentType: 'application/pdf' });

    const ids = {
      eligible1: 'cand_ret_elig_1',
      eligible2: 'cand_ret_elig_2',
      hired: 'cand_ret_hired',
      active: 'cand_ret_active',
      legalHold: 'cand_ret_hold',
      recent: 'cand_ret_recent',
    };

    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));

    await db.insert(candidates).values([
      {
        id: ids.eligible1,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-001',
        firstName: 'Alice',
        lastName: 'Secret',
        email: 'alice.secret@example.com',
        normalizedEmail: 'alice.secret@example.com',
        phone: '+919876500001',
        normalizedPhone: '+919876500001',
        location: 'Chennai',
        currentCompany: 'SecretCorp',
        currentDesignation: 'Lead',
        resumeStorageKey: eligibleKey1,
        resumeFileName: 'alice.pdf',
        resumeUrl: '/old/alice.pdf',
        parsedResumeData: {
          email: 'alice.secret@example.com',
          skills: ['TypeScript'],
          summary: 'Alice secret summary',
        },
        summary: 'Private note',
        referredBy: 'Bob',
        status: 'active',
        updatedAt: oldDate,
      },
      {
        id: ids.eligible2,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-002',
        firstName: 'Bob',
        lastName: 'Secret',
        email: 'bob.secret@example.com',
        normalizedEmail: 'bob.secret@example.com',
        phone: '+919876500002',
        normalizedPhone: '+919876500002',
        resumeStorageKey: eligibleKey2,
        resumeFileName: 'bob.pdf',
        status: 'active',
        updatedAt: oldDate,
      },
      {
        id: ids.hired,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-003',
        firstName: 'Hired',
        lastName: 'User',
        email: 'hired@example.com',
        normalizedEmail: 'hired@example.com',
        status: 'active',
        updatedAt: oldDate,
      },
      {
        id: ids.active,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-004',
        firstName: 'Active',
        lastName: 'User',
        email: 'active@example.com',
        normalizedEmail: 'active@example.com',
        status: 'active',
        updatedAt: oldDate,
      },
      {
        id: ids.legalHold,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-005',
        firstName: 'Hold',
        lastName: 'User',
        email: 'hold@example.com',
        normalizedEmail: 'hold@example.com',
        legalHold: true,
        status: 'active',
        updatedAt: oldDate,
      },
      {
        id: ids.recent,
        tenantId,
        companyId,
        candidateNumber: 'CAN-RET-006',
        firstName: 'Recent',
        lastName: 'User',
        email: 'recent@example.com',
        normalizedEmail: 'recent@example.com',
        status: 'active',
        updatedAt: recentDate,
      },
    ]);

    await db.insert(candidateApplications).values([
      {
        id: 'app_ret_elig_1',
        tenantId,
        companyId,
        candidateId: ids.eligible1,
        requisitionId: reqId,
        stage: 'rejected',
        status: 'rejected',
        matchReasons: ['Matched TypeScript for Alice Secret'],
        appliedAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: 'app_ret_elig_2',
        tenantId,
        companyId,
        candidateId: ids.eligible2,
        requisitionId: reqId,
        stage: 'withdrawn',
        status: 'withdrawn',
        appliedAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: 'app_ret_hired',
        tenantId,
        companyId,
        candidateId: ids.hired,
        requisitionId: reqId,
        stage: 'hired',
        status: 'hired',
        appliedAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: 'app_ret_active',
        tenantId,
        companyId,
        candidateId: ids.active,
        requisitionId: reqId,
        stage: 'interview',
        status: 'active',
        appliedAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: 'app_ret_hold',
        tenantId,
        companyId,
        candidateId: ids.legalHold,
        requisitionId: reqId,
        stage: 'rejected',
        status: 'rejected',
        appliedAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: 'app_ret_recent',
        tenantId,
        companyId,
        candidateId: ids.recent,
        requisitionId: reqId,
        stage: 'rejected',
        status: 'rejected',
        appliedAt: recentDate,
        updatedAt: recentDate,
      },
    ]);

    // 1. Dry-run changes nothing
    const dry = await candidateRetentionService.runRetentionSweep({
      dryRun: true,
      tenantId,
      companyId,
    });
    expect(dry.dryRun).toBe(true);
    expect(dry.eligibleCandidateIds.sort()).toEqual([ids.eligible1, ids.eligible2].sort());
    expect(dry.anonymizedCount).toBe(0);
    expect(await storage.get(eligibleKey1)).not.toBeNull();

    // 2. Live run anonymizes eligible1 and eligible2
    const live = await candidateRetentionService.runRetentionSweep({
      dryRun: false,
      tenantId,
      companyId,
    });
    expect(live.anonymizedCount).toBe(2);
    expect(await storage.get(eligibleKey1)).toBeNull();
    expect(await storage.get(eligibleKey2)).toBeNull();

    // 3. Assert every RETENTION_PII_FIELDS is wiped on eligible1
    expect(RETENTION_PII_FIELDS.length).toBeGreaterThan(10);
    const [elig1Row] = await db.select().from(candidates).where(eq(candidates.id, ids.eligible1));
    expect(elig1Row).toBeDefined();
    expect(elig1Row!.firstName).toBe('Anonymized');
    expect(elig1Row!.lastName).toBe('Candidate');
    expect(elig1Row!.email).toContain('anonymized+');
    expect(elig1Row!.normalizedEmail).toBeNull();
    expect(elig1Row!.phone).toBeNull();
    expect(elig1Row!.normalizedPhone).toBeNull();
    expect(elig1Row!.resumeStorageKey).toBeNull();
    expect(elig1Row!.resumeUrl).toBeNull();
    expect(elig1Row!.resumeFileName).toBeNull();
    expect(elig1Row!.parsedResumeData).toBeNull();
    expect(elig1Row!.summary).toBeNull();
    expect(elig1Row!.referredBy).toBeNull();
    expect(elig1Row!.location).toBeNull();
    expect(elig1Row!.currentCompany).toBeNull();
    expect(elig1Row!.currentDesignation).toBeNull();
    expect(elig1Row!.anonymizedAt).not.toBeNull();

    const [elig1App] = await db
      .select()
      .from(candidateApplications)
      .where(eq(candidateApplications.id, 'app_ret_elig_1'));
    expect(elig1App).toBeDefined();
    expect(elig1App!.matchReasons).toBeNull();

    // 4. Ineligible candidates remain untouched
    const untouched = await db
      .select()
      .from(candidates)
      .where(inArray(candidates.id, [ids.hired, ids.active, ids.legalHold, ids.recent]));
    expect(untouched.every((r) => r.anonymizedAt === null)).toBe(true);

    // 5. Idempotent second run processes 0
    const secondRun = await candidateRetentionService.runRetentionSweep({
      dryRun: false,
      tenantId,
      companyId,
    });
    expect(secondRun.eligibleCandidateIds).toEqual([]);
    expect(secondRun.anonymizedCount).toBe(0);

    // 6. Audit logs contain zero PII
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.tenantId, tenantId));
    const serializedAudits = JSON.stringify(audits);
    expect(serializedAudits).not.toContain('alice.secret@example.com');
    expect(serializedAudits).not.toContain('+919876500001');
    expect(serializedAudits).not.toContain('Alice');

    // 7. Manual erasure blocked by legalHold, succeeds once legalHold is removed
    await expect(
      candidateRetentionService.anonymizeCandidate(tenantId, companyId, ids.legalHold, {
        reason: 'manual_erasure',
      }),
    ).rejects.toMatchObject({ code: 'LEGAL_HOLD_ACTIVE' });

    await candidateRetentionService.setLegalHold(tenantId, companyId, ids.legalHold, false);
    const manualRes = await candidateRetentionService.anonymizeCandidate(
      tenantId,
      companyId,
      ids.legalHold,
      { reason: 'manual_erasure' },
    );
    expect(manualRes.anonymized).toBe(true);
  });

  it('Retention sweep: if file deletion fails, candidate is NOT marked anonymized and retries on next run', async () => {
    const db = getDb();
    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    const candId = 'cand_ret_delfail';
    const failKey = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/faildel.pdf`;

    const realStorage = new LocalStorageProvider({ rootDir: tempDir });
    await realStorage.put({ path: failKey, data: PDF_BYTES, contentType: 'application/pdf' });

    await db.insert(candidates).values({
      id: candId,
      tenantId,
      companyId,
      candidateNumber: 'CAN-RET-099',
      firstName: 'FailDel',
      lastName: 'User',
      email: 'faildel@example.com',
      normalizedEmail: 'faildel@example.com',
      resumeStorageKey: failKey,
      status: 'active',
      updatedAt: oldDate,
    });
    await db.insert(candidateApplications).values({
      id: 'app_ret_delfail',
      tenantId,
      companyId,
      candidateId: candId,
      requisitionId: reqId,
      stage: 'rejected',
      status: 'rejected',
      appliedAt: oldDate,
      updatedAt: oldDate,
    });

    // Mock delete to throw
    setStorageProvider({
      name: 'mock-fail-delete',
      put: (p) => realStorage.put(p),
      get: (k) => realStorage.get(k),
      getUrl: (k) => realStorage.getUrl(k),
      delete: async () => {
        throw new Error('EIO: simulated storage delete failure');
      },
    });

    const first = await candidateRetentionService.runRetentionSweep({
      dryRun: false,
      tenantId,
      companyId,
    });
    expect(first.failedFileDeletions).toBe(1);
    const [afterFail] = await db.select().from(candidates).where(eq(candidates.id, candId));
    expect(afterFail).toBeDefined();
    expect(afterFail!.anonymizedAt).toBeNull();

    // Restore real storage and retry
    setStorageProvider(realStorage);
    const retry = await candidateRetentionService.runRetentionSweep({
      dryRun: false,
      tenantId,
      companyId,
    });
    expect(retry.anonymizedCount).toBe(1);
    const [afterRetry] = await db.select().from(candidates).where(eq(candidates.id, candId));
    expect(afterRetry).toBeDefined();
    expect(afterRetry!.anonymizedAt).not.toBeNull();
    expect(await realStorage.get(failKey)).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // Phase 4.5 Final Fixes Tests
  // ---------------------------------------------------------------------------

  it('Phase 4.5: talentPoolConsentMonths controls retention eligibility and scheduled sweep defaults to dry-run', async () => {
    const db = getDb();
    const fifteenMonthsAgo = new Date(Date.now() - 455 * 24 * 60 * 60 * 1000);
    const candId = 'cand_p45_months';

    await db.delete(candidateApplications).where(eq(candidateApplications.candidateId, candId));
    await db.delete(candidates).where(eq(candidates.id, candId));

    await db.insert(candidates).values({
      id: candId,
      tenantId,
      companyId,
      candidateNumber: 'CAN-P45-001',
      firstName: 'Months',
      lastName: 'Check',
      email: 'months@example.com',
      normalizedEmail: 'months@example.com',
      status: 'active',
      updatedAt: fifteenMonthsAgo,
    });
    await db.insert(candidateApplications).values({
      id: 'app_p45_months',
      tenantId,
      companyId,
      candidateId: candId,
      requisitionId: reqId,
      stage: 'rejected',
      status: 'rejected',
      appliedAt: fifteenMonthsAgo,
      updatedAt: fifteenMonthsAgo,
    });

    // At 24 months: ineligible (within retention)
    await db
      .update(recruitmentSettings)
      .set({ talentPoolConsentMonths: 24 })
      .where(eq(recruitmentSettings.companyId, companyId));
    const at24 = await candidateRetentionService.runRetentionSweep({
      dryRun: true,
      tenantId,
      companyId,
    });
    expect(at24.eligibleCandidateIds).not.toContain(candId);

    // At 12 months: eligible, and scheduled sweep defaults to dry-run
    await db
      .update(recruitmentSettings)
      .set({ talentPoolConsentMonths: 12 })
      .where(eq(recruitmentSettings.companyId, companyId));
    const prevLive = process.env.RETENTION_SWEEP_LIVE;
    delete process.env.RETENTION_SWEEP_LIVE;

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const scheduledDry = await candidateRetentionService.runScheduledSweep({ tenantId, companyId });
    expect(scheduledDry.dryRun).toBe(true);
    expect(scheduledDry.eligibleCandidateIds).toContain(candId);
    expect(scheduledDry.anonymizedCount).toBe(0);
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('mode=dry_run'));
    infoSpy.mockRestore();

    candidateRetentionService.start(60_000);
    expect(candidateRetentionService.getSchedulerStatus().running).toBe(true);
    candidateRetentionService.stop();
    expect(candidateRetentionService.getSchedulerStatus().running).toBe(false);

    if (prevLive !== undefined) process.env.RETENTION_SWEEP_LIVE = prevLive;
  });

  it('Phase 4.5: real hang in isolated extraction worker terminates at timeout, main process survives, and candidate is marked failed', async () => {
    const hangScriptPath = path.join(tempDir, 'hang.worker.mjs');
    await fs.writeFile(hangScriptPath, 'setInterval(() => {}, 1000);\n', 'utf8');

    const t0 = performance.now();
    await expect(
      extractResumeTextInIsolatedWorker(PDF_BYTES, 'application/pdf', 'hang.pdf', {
        timeoutMs: 150,
        workerPathOverride: hangScriptPath,
      }),
    ).rejects.toThrow(/timed out after 150ms/i);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(2000);

    // Verify ResumeParseWorkerService marks candidate failed after maxRetries when extraction hangs
    const db = getDb();
    const candId = 'cand_p45_hang';
    const key = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/hang.pdf`;
    const storage = new LocalStorageProvider({ rootDir: tempDir });
    setStorageProvider(storage);
    await storage.put({ path: key, data: PDF_BYTES, contentType: 'application/pdf' });

    await db.delete(candidates).where(eq(candidates.id, candId));
    await db.insert(candidates).values({
      id: candId,
      tenantId,
      companyId,
      candidateNumber: 'CAN-P45-HANG',
      firstName: 'Hang',
      lastName: 'Test',
      email: 'hang@example.com',
      normalizedEmail: 'hang@example.com',
      resumeStorageKey: key,
      resumeMimeType: 'application/pdf',
      resumeFileName: 'hang.pdf',
      scanStatus: 'clean',
      parseStatus: 'pending',
      retryCount: 2,
      maxRetries: 3,
      status: 'active',
    });

    const parseWorker = new ResumeParseWorkerService();
    const res = await parseWorker.processCandidateParse(candId, {
      timeoutMs: 150,
      workerPathOverride: hangScriptPath,
    });
    expect(res.parseStatus).toBe('failed');
  });

  it('Phase 4.5: erasure wipes PII across all candidate-referencing tables and leaves zero PII in audit logs', async () => {
    const db = getDb();
    const candId = 'cand_p45_erase_all';
    const appId = 'app_p45_erase_all';
    const piiName = 'ZaraConfidential';
    const piiEmail = 'zara.confidential@example.com';
    const piiPhone = '+919876509999';

    await db.delete(recruitmentTalentPool).where(eq(recruitmentTalentPool.candidateId, candId));
    await db.delete(recruitmentAssessments).where(eq(recruitmentAssessments.candidateId, candId));
    await db.delete(recruitmentOffers).where(eq(recruitmentOffers.candidateId, candId));
    await db.delete(recruitmentOnboardings).where(eq(recruitmentOnboardings.candidateId, candId));
    await db.delete(recruitmentInterviews).where(eq(recruitmentInterviews.candidateId, candId));
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.candidateId, candId));
    await db.delete(candidateApplications).where(eq(candidateApplications.candidateId, candId));
    await db.delete(candidates).where(eq(candidates.id, candId));

    await db.insert(candidates).values({
      id: candId,
      tenantId,
      companyId,
      candidateNumber: 'CAN-P45-ERASE',
      firstName: piiName,
      lastName: 'LastPII',
      email: piiEmail,
      normalizedEmail: piiEmail,
      phone: piiPhone,
      normalizedPhone: piiPhone,
      summary: `Notes about ${piiName}`,
      status: 'active',
    });
    await db.insert(candidateApplications).values({
      id: appId,
      tenantId,
      companyId,
      candidateId: candId,
      requisitionId: reqId,
      stage: 'rejected',
      status: 'rejected',
      rejectionReason: `Rejected ${piiName}`,
      withdrawalReason: piiEmail,
      cooldownFlagReason: piiPhone,
      matchReasons: [`${piiName} matched`],
    });
    await db.insert(recruitmentActivities).values({
      id: 'act_p45_erase',
      tenantId,
      companyId,
      applicationId: appId,
      candidateId: candId,
      actorName: piiName,
      type: 'note',
      title: `Call with ${piiName}`,
      content: `Reached ${piiPhone} / ${piiEmail}`,
      metadata: { phone: piiPhone },
    });
    await db.insert(recruitmentInterviews).values({
      id: 'int_p45_erase',
      tenantId,
      companyId,
      applicationId: appId,
      candidateId: candId,
      roundName: 'Tech',
      scheduledDate: '2026-12-01',
      startTime: '10:00',
      endTime: '11:00',
      locationOrLink: `https://meet.example.com/${piiName}`,
      feedbackNotes: `Feedback for ${piiName} (${piiEmail})`,
    });
    await db.insert(recruitmentOffers).values({
      id: 'off_p45_erase',
      tenantId,
      companyId,
      offerNumber: 'OFR-P45-1',
      applicationId: appId,
      candidateId: candId,
      jobTitle: 'Engineer',
      compensation: { basePay: 1800000, totalCtc: 2000000 },
      approvalChain: [],
      expiryDate: '2026-12-31',
      targetJoiningDate: '2027-01-15',
      declinedReason: `${piiName} declined`,
      notes: `Offer notes for ${piiEmail}`,
    });
    await db.insert(recruitmentAssessments).values({
      id: 'asmt_p45_erase',
      tenantId,
      companyId,
      applicationId: appId,
      candidateId: candId,
      title: 'Coding',
      type: 'coding_challenge',
      platform: 'Internal',
      assignedDate: '2026-12-01',
      dueDate: '2026-12-07',
      submissionUrl: `https://git.example.com/${piiName}`,
      submissionNotes: `Submitted by ${piiEmail}`,
      evaluatorFeedback: `Strong work ${piiName}`,
    });
    await db.insert(recruitmentTalentPool).values({
      id: 'tp_p45_erase',
      tenantId,
      companyId,
      talentNumber: 'TP-P45-1',
      candidateId: candId,
      fullName: piiName,
      email: piiEmail,
      phone: piiPhone,
      primaryRole: 'Engineer',
      skills: ['TS'],
      tags: [],
      consentGrantedDate: '2026-01-01',
      consentExpiryDate: '2027-01-01',
      engagementHistory: [
        { id: 'e1', date: '2026-01-01', type: 'email', summary: piiEmail, contactedBy: 'HR' },
      ],
      notes: `Talent note ${piiPhone}`,
    });
    await db.insert(recruitmentOnboardings).values({
      id: 'onb_p45_erase',
      tenantId,
      companyId,
      candidateId: candId,
      applicationId: appId,
      notes: `Onboarding note ${piiName}`,
      cancellationReason: piiEmail,
    });
    await db.insert(recruitmentStagedResumes).values({
      id: 'stg_p45_erase',
      tenantId,
      companyId,
      fileName: `${piiName}.pdf`,
      storageKey: `tmp/${piiName}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 128,
      attachedCandidateId: candId,
    });

    await candidateRetentionService.anonymizeCandidate(tenantId, companyId, candId, {
      reason: 'manual_erasure',
    });

    const tablesToCheck = await Promise.all([
      db.select().from(candidates).where(eq(candidates.id, candId)),
      db.select().from(candidateApplications).where(eq(candidateApplications.candidateId, candId)),
      db.select().from(recruitmentActivities).where(eq(recruitmentActivities.candidateId, candId)),
      db.select().from(recruitmentInterviews).where(eq(recruitmentInterviews.candidateId, candId)),
      db.select().from(recruitmentOffers).where(eq(recruitmentOffers.candidateId, candId)),
      db
        .select()
        .from(recruitmentAssessments)
        .where(eq(recruitmentAssessments.candidateId, candId)),
      db.select().from(recruitmentTalentPool).where(eq(recruitmentTalentPool.candidateId, candId)),
      db
        .select()
        .from(recruitmentOnboardings)
        .where(eq(recruitmentOnboardings.candidateId, candId)),
      db
        .select()
        .from(recruitmentStagedResumes)
        .where(eq(recruitmentStagedResumes.attachedCandidateId, candId)),
      db.select().from(auditLogs).where(eq(auditLogs.targetId, candId)),
    ]);

    const serialized = JSON.stringify(tablesToCheck);
    expect(serialized).not.toContain(piiName);
    expect(serialized).not.toContain(piiEmail);
    expect(serialized).not.toContain(piiPhone);
  });

  it('Phase 4.5: DbRateLimitStore.cleanupExpiredBuckets removes expired rows and keeps active rows', async () => {
    const dbStore = new DbRateLimitStore();
    const now = Date.now();
    await dbStore.consume('exp:bucket', { windowMs: 1000, maxRequests: 5 }, now - 5000);
    await dbStore.consume('act:bucket', { windowMs: 60_000, maxRequests: 5 }, now);

    const deleted = await dbStore.cleanupExpiredBuckets(now);
    expect(deleted).toBeGreaterThanOrEqual(1);

    const db = getDb();
    const remaining = await db.select().from(rateLimitBuckets);
    expect(remaining.some((r) => r.bucketKey === 'exp:bucket')).toBe(false);
    expect(remaining.some((r) => r.bucketKey === 'act:bucket')).toBe(true);
  });

  it('Phase 4.5: releaseStaleConsumingStagingTokens recovers stuck CONSUMING locks and sweepStuckPendingScans scans stale pending resumes', async () => {
    const db = getDb();
    const stgId = 'stg_p45_recover';
    await db.delete(recruitmentStagedResumes).where(eq(recruitmentStagedResumes.id, stgId));
    await db.insert(recruitmentStagedResumes).values({
      id: stgId,
      tenantId,
      companyId,
      fileName: 'recover.pdf',
      storageKey: 'tmp/recover.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
      attachedCandidateId: `CONSUMING:${Date.now() - 300_000}`,
    });

    const released = await resumeStorageService.releaseStaleConsumingStagingTokens(120_000);
    expect(released).toBeGreaterThanOrEqual(1);
    const [stgRow] = await db
      .select()
      .from(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.id, stgId));
    expect(stgRow?.attachedCandidateId).toBeNull();

    // Stuck pending scan sweeper
    const candId = 'cand_p45_stuckscan';
    const key = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/stuck.pdf`;
    const storage = new LocalStorageProvider({ rootDir: tempDir });
    setStorageProvider(storage);
    setMalwareScanner(new DevNoOpMalwareScanner());
    await storage.put({ path: key, data: PDF_BYTES, contentType: 'application/pdf' });

    await db.delete(candidates).where(eq(candidates.id, candId));
    const staleTime = new Date(Date.now() - 10 * 60 * 1000);
    await db.insert(candidates).values({
      id: candId,
      tenantId,
      companyId,
      candidateNumber: 'CAN-P45-STUCK',
      firstName: 'Stuck',
      lastName: 'Scan',
      email: 'stuckscan@example.com',
      normalizedEmail: 'stuckscan@example.com',
      resumeStorageKey: key,
      resumeFileName: 'stuck.pdf',
      scanStatus: 'pending',
      status: 'active',
      updatedAt: staleTime,
    });

    const sweepRes = await resumeStorageService.sweepStuckPendingScans(5);
    expect(sweepRes.scannedCount).toBeGreaterThanOrEqual(1);
    const [scannedRow] = await db.select().from(candidates).where(eq(candidates.id, candId));
    expect(scannedRow?.scanStatus).toBe('clean');
  });
});
