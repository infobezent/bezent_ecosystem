import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb } from '../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  companies,
  companyAiSettings,
  jobPostings,
  jobRequisitions,
  recruitmentActivities,
  recruitmentCandidateCounters,
  recruitmentSettings,
  recruitmentStagedResumes,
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
  DevNoOpCaptchaVerifier,
  assertProductionCaptchaConfigured,
  getCaptchaVerifier,
  setCaptchaVerifier,
} from '../../../platform/security/captchaVerifier.js';
import { publicRateLimiter } from '../../../platform/security/publicRateLimiter.js';
import { PUBLIC_CONSENT_VERSION } from '../recruitment/service/publicCareers.service.js';
import { RESUME_MAX_SIZE_BYTES } from '../recruitment/service/resumeStorage.service.js';

describe('Phase 3 — Public Careers Portal, Abuse Protection & Consent (MySQL)', () => {
  const app = createApp();
  const tenantId = 'tenant_pub_p3';
  const companyId = 'comp_pub_p3';
  const companySlug = 'acme-pub-p3';
  const reqOpenId = 'req_pub_open';
  const reqDraftId = 'req_pub_draft';
  const postOpenId = 'post_pub_open';
  const postDraftId = 'post_pub_draft';

  let tempDir: string;
  const origNodeEnv = process.env.NODE_ENV;
  const origCaptchaProv = process.env.CAPTCHA_PROVIDER;
  const origCaptchaSecret = process.env.CAPTCHA_SECRET_KEY;
  const origAllowDevCaptcha = process.env.CAPTCHA_ALLOW_DEV_NOOP;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-pub-p3-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());

    const db = getDb();
    await db.insert(tenants).ignore().values({
      id: tenantId,
      name: 'Acme Public Tenant',
    });
    await db.insert(companies).ignore().values({
      id: companyId,
      tenantId,
      name: 'Acme Public Corp',
      code: 'ACME-P3',
      slug: companySlug,
      logoUrl: 'https://cdn.example.com/acme-logo.png',
      status: 'active',
    });

    await db
      .insert(jobRequisitions)
      .ignore()
      .values([
        {
          id: reqOpenId,
          tenantId,
          companyId,
          requisitionNumber: 'REQ-PUB-001',
          jobTitle: 'Staff Backend Engineer',
          description: 'Build distributed services',
          skills: ['TypeScript', 'MySQL'],
          employmentType: 'full_time',
          workplaceType: 'remote',
          experienceLevel: 'senior',
          openings: 2,
          isCompensationPublic: false,
          salaryMin: '30.00',
          salaryMax: '45.00',
          status: 'open',
        },
        {
          id: reqDraftId,
          tenantId,
          companyId,
          requisitionNumber: 'REQ-PUB-002',
          jobTitle: 'Secret Internal Role',
          description: 'Draft role',
          employmentType: 'full_time',
          workplaceType: 'on_site',
          experienceLevel: 'mid',
          openings: 1,
          status: 'draft',
        },
      ]);

    await db
      .insert(jobPostings)
      .ignore()
      .values([
        {
          id: postOpenId,
          tenantId,
          companyId,
          requisitionId: reqOpenId,
          postingCode: 'POST-PUB-001',
          title: 'Staff Backend Engineer',
          description: 'Build distributed services',
          location: 'Remote - India',
          workplaceType: 'remote',
          employmentType: 'full_time',
          publishedAt: new Date(),
          status: 'published',
        },
        {
          id: postDraftId,
          tenantId,
          companyId,
          requisitionId: reqDraftId,
          postingCode: 'POST-PUB-002',
          title: 'Secret Internal Role',
          description: 'Draft',
          location: 'HQ',
          workplaceType: 'on_site',
          employmentType: 'full_time',
          status: 'draft',
        },
      ]);
  });

  afterAll(async () => {
    setStorageProvider(null);
    setMalwareScanner(null);
    setCaptchaVerifier(null);
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  });

  beforeEach(async () => {
    publicRateLimiter.reset();
    const db = getDb();
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.tenantId, tenantId));
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));
    await db
      .delete(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.tenantId, tenantId));
    await db.delete(companyAiSettings).where(eq(companyAiSettings.companyId, companyId));
    await db.delete(recruitmentSettings).where(eq(recruitmentSettings.companyId, companyId));
    await db
      .delete(recruitmentCandidateCounters)
      .where(eq(recruitmentCandidateCounters.tenantId, tenantId));

    await db.insert(recruitmentSettings).values({
      id: 'rset_pub_p3',
      tenantId,
      companyId,
      publicCareersEnabled: true,
      publicDailyApplicationCap: 25,
      reapplicationCooldownDays: 90,
      talentPoolConsentMonths: 18,
    });
  });

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    process.env.CAPTCHA_PROVIDER = origCaptchaProv;
    process.env.CAPTCHA_SECRET_KEY = origCaptchaSecret;
    process.env.CAPTCHA_ALLOW_DEV_NOOP = origAllowDevCaptcha;
    setCaptchaVerifier(null);
  });

  it('returns identical 404 for unknown slug and disabled portal, and enforces strict allow-list job serialization', async () => {
    const unknownRes = await request(app).get('/api/v1/public/careers/no-such-company-xyz/jobs');
    expect(unknownRes.status).toBe(404);

    await getDb()
      .update(recruitmentSettings)
      .set({ publicCareersEnabled: false })
      .where(eq(recruitmentSettings.companyId, companyId));

    const disabledRes = await request(app).get(`/api/v1/public/careers/${companySlug}/jobs`);
    expect(disabledRes.status).toBe(404);
    expect(disabledRes.body.error.message).toBe(unknownRes.body.error.message);

    // Re-enable and verify allow-list keys
    await getDb()
      .update(recruitmentSettings)
      .set({ publicCareersEnabled: true })
      .where(eq(recruitmentSettings.companyId, companyId));

    const listRes = await request(app).get(`/api/v1/public/careers/${companySlug}/jobs`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.jobs).toHaveLength(1);
    const job = listRes.body.data.jobs[0];
    expect(job.id).toBe(postOpenId);
    expect(job.compensation).toBeNull(); // isCompensationPublic is false

    // Snapshot allow-list keys — zero internal IDs or private fields
    expect(Object.keys(job).sort()).toEqual([
      'compensation',
      'department',
      'description',
      'employmentType',
      'experienceLevel',
      'id',
      'location',
      'publishedAt',
      'requirements',
      'responsibilities',
      'skills',
      'title',
      'workplaceType',
    ]);
  });

  it('returns identical generic receipt for new, existing-email, cooldown, and honeypot submissions, and handles parallel race', async () => {
    // 1. New applicant
    const r1 = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Neha',
        lastName: 'Kulkarni',
        email: 'neha.kulkarni@example.com',
        phone: '+91 98765 11111',
        consentAccepted: true,
      });
    expect(r1.status).toBe(202);
    expect(r1.body.data).toEqual({
      received: true,
      message: 'Application received. Thank you for applying.',
    });

    // 2. Existing email / cooldown re-apply -> IDENTICAL status & body
    const r2 = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Neha',
        lastName: 'Kulkarni',
        email: 'NEHA.KULKARNI@example.com',
        consentAccepted: true,
      });
    expect(r2.status).toBe(r1.status);
    expect(r2.body).toEqual(r1.body);

    // 3. Honeypot bot submission -> IDENTICAL receipt, NOT stored in DB
    const rBot = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Bot',
        lastName: 'Spammer',
        email: 'bot@spam.example.com',
        honeypot: 'http://spam.example.com',
        consentAccepted: true,
      });
    expect(rBot.status).toBe(r1.status);
    expect(rBot.body).toEqual(r1.body);

    const botRows = await getDb()
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'bot@spam.example.com'),
        ),
      );
    expect(botRows).toHaveLength(0);

    // 4. Parallel duplicate submissions -> exactly 1 candidate
    const parallel = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app).post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`).send({
          firstName: 'Race',
          lastName: 'Applicant',
          email: 'race.pub@example.com',
          consentAccepted: true,
        }),
      ),
    );
    expect(parallel.every((res) => res.status === 202)).toBe(true);
    const raceRows = await getDb()
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'race.pub@example.com'),
        ),
      );
    expect(raceRows).toHaveLength(1);
  });

  it('enforces rate limits, daily company cap, CAPTCHA prod guard, and public upload validation + EICAR quarantine', async () => {
    // 1. Dev CAPTCHA blocked in production
    process.env.NODE_ENV = 'production';
    delete process.env.CAPTCHA_PROVIDER;
    delete process.env.CAPTCHA_ALLOW_DEV_NOOP;
    expect(() => getCaptchaVerifier()).toThrow(/CAPTCHA_PROVIDER/i);
    expect(() => setCaptchaVerifier(new DevNoOpCaptchaVerifier())).toThrow(/blocked/i);

    // The no-op escape hatch is ignored on a production deployment, honoured on UAT
    process.env.CAPTCHA_ALLOW_DEV_NOOP = 'true';
    process.env.BEZENT_DEPLOYMENT_ENV = 'production';
    expect(() => getCaptchaVerifier()).toThrow(/CAPTCHA_PROVIDER/i);
    expect(() => assertProductionCaptchaConfigured()).toThrow(/CAPTCHA_SITE_KEY/);
    process.env.BEZENT_DEPLOYMENT_ENV = 'uat';
    expect(getCaptchaVerifier().name).toBe('dev-noop-captcha');
    expect(() => assertProductionCaptchaConfigured()).not.toThrow();
    delete process.env.CAPTCHA_ALLOW_DEV_NOOP;
    delete process.env.BEZENT_DEPLOYMENT_ENV;

    // Startup assertion requires provider, secret and the widget's site key
    process.env.CAPTCHA_PROVIDER = 'turnstile';
    process.env.CAPTCHA_SECRET_KEY = 'secret';
    expect(() => assertProductionCaptchaConfigured()).toThrow(/CAPTCHA_SITE_KEY/);
    process.env.CAPTCHA_SITE_KEY = 'site-key-public';
    expect(() => assertProductionCaptchaConfigured()).not.toThrow();
    delete process.env.CAPTCHA_PROVIDER;
    delete process.env.CAPTCHA_SECRET_KEY;
    delete process.env.CAPTCHA_SITE_KEY;

    // Restore test env
    process.env.NODE_ENV = 'test';

    // 2. CAPTCHA required when configured; the portal tells the browser which widget to render
    process.env.CAPTCHA_PROVIDER = 'turnstile';
    process.env.CAPTCHA_SECRET_KEY = 'secret';
    process.env.CAPTCHA_SITE_KEY = 'site-key-public';
    const portalRes = await request(app).get(`/api/v1/public/careers/${companySlug}/jobs`);
    expect(portalRes.status).toBe(200);
    expect(portalRes.body.data.portal).toMatchObject({
      captchaRequired: true,
      captchaProvider: 'turnstile',
      captchaSiteKey: 'site-key-public',
    });
    expect(JSON.stringify(portalRes.body)).not.toContain('"secret"');
    delete process.env.CAPTCHA_SITE_KEY;
    const noCaptchaRes = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Cap',
        lastName: 'Test',
        email: 'cap@example.com',
        consentAccepted: true,
      });
    expect(noCaptchaRes.status).toBe(400);
    delete process.env.CAPTCHA_PROVIDER;
    delete process.env.CAPTCHA_SECRET_KEY;

    // 3. Bad magic bytes & oversized file rejected
    const badMagic = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'bad.pdf',
        contentBase64: Buffer.from('NOT_PDF').toString('base64'),
        sessionNonce: 'nonce_12345678',
      });
    expect(badMagic.status).toBe(400);

    const oversized = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'big.pdf',
        contentBase64: Buffer.concat([
          Buffer.from('%PDF-1.4\n'),
          Buffer.alloc(RESUME_MAX_SIZE_BYTES + 1),
        ]).toString('base64'),
        sessionNonce: 'nonce_12345678',
      });
    expect(oversized.status).toBe(400);

    // A request body over the public 8mb limit is refused by the public parser (413),
    // not accepted under the API-wide 10mb limit.
    const overLimitBody = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'huge.pdf',
        contentBase64: 'A'.repeat(9 * 1024 * 1024),
        sessionNonce: 'nonce_12345678',
      });
    expect(overLimitBody.status).toBe(413);
    expect(overLimitBody.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    // 4. Infected EICAR file via public upload -> quarantined, flagged for HR, applicant gets generic 202
    const eicarPdf = Buffer.from(
      '%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF',
      'ascii',
    );
    const stageEicar = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'eicar.pdf',
        contentBase64: eicarPdf.toString('base64'),
        sessionNonce: 'nonce_eicar_1234',
      });
    expect(stageEicar.status).toBe(201);

    const applyEicar = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Eicar',
        lastName: 'Sender',
        email: 'eicar.pub@example.com',
        consentAccepted: true,
        stagingToken: stageEicar.body.data.stagingToken,
        sessionNonce: 'nonce_eicar_1234',
      });
    expect(applyEicar.status).toBe(202);
    expect(applyEicar.body.data.received).toBe(true);

    const [eicarCand] = await getDb()
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'eicar.pub@example.com'),
        ),
      );
    expect(eicarCand?.scanStatus).toBe('infected');

    // 5. Daily cap enforcement
    await getDb()
      .update(recruitmentSettings)
      .set({ publicDailyApplicationCap: 1 })
      .where(eq(recruitmentSettings.companyId, companyId));

    const capHit = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Cap',
        lastName: 'Hit',
        email: 'caphit@example.com',
        consentAccepted: true,
      });
    expect(capHit.status).toBe(429);
    expect(capHit.body.error.code).toBe('APPLICATION_LIMIT_EXCEEDED');

    // Invalid submissions are rejected on their merits before the cap is consulted
    const invalidAtCap = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Cap',
        lastName: 'Invalid',
        email: 'capinvalid@example.com',
        consentAccepted: true,
        stagingToken: 'stg_forged.0000000000000000',
        sessionNonce: 'nonce_12345678',
      });
    expect(invalidAtCap.status).toBe(400);

    // 6. Per-email rate limit (5 per hour)
    await getDb()
      .update(recruitmentSettings)
      .set({ publicDailyApplicationCap: 100 })
      .where(eq(recruitmentSettings.companyId, companyId));
    publicRateLimiter.reset();

    for (let i = 0; i < 5; i++) {
      const ok = await request(app)
        .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
        .send({
          firstName: 'Rate',
          lastName: 'Email',
          email: 'ratelimit.email@example.com',
          consentAccepted: true,
        });
      expect(ok.status).toBe(202);
    }
    const blockedEmail = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Rate',
        lastName: 'Email',
        email: 'ratelimit.email@example.com',
        consentAccepted: true,
      });
    expect(blockedEmail.status).toBe(429);
  });

  it('requires consent and AI consent when Gemini is enabled, and stores consentVersion', async () => {
    await getDb()
      .insert(companyAiSettings)
      .values({
        id: 'ai_pub_p3',
        tenantId,
        companyId,
        enabled: true,
        strictLocalOnly: false,
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        features: { smartEmployeeImport: true },
      });

    // Missing consentAccepted -> 400
    const noConsent = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Con',
        lastName: 'Sent',
        email: 'consent@example.com',
        consentAccepted: false,
      });
    expect(noConsent.status).toBe(400);

    // Missing aiConsentAccepted while Gemini enabled -> 400
    const noAiConsent = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Con',
        lastName: 'Sent',
        email: 'consent@example.com',
        consentAccepted: true,
        aiConsentAccepted: false,
      });
    expect(noAiConsent.status).toBe(400);

    // Both accepted -> stored with consentVersion
    const ok = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/jobs/${postOpenId}/apply`)
      .send({
        firstName: 'Con',
        lastName: 'Sent',
        email: 'consent@example.com',
        consentAccepted: true,
        aiConsentAccepted: true,
      });
    expect(ok.status).toBe(202);

    const [cand] = await getDb()
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'consent@example.com'),
        ),
      );
    const [appRow] = await getDb()
      .select()
      .from(candidateApplications)
      .where(eq(candidateApplications.candidateId, cand!.id));
    expect(appRow?.consentVersion).toBe(PUBLIC_CONSENT_VERSION);
    expect(appRow?.aiConsentAccepted).toBe(true);
    expect(appRow?.consentAcceptedAt).toBeTruthy();
  });
});
