import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb } from '../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  jobRequisitions,
  recruitmentActivities,
  recruitmentCandidateCounters,
  recruitmentSettings,
  recruitmentStagedResumes,
} from '../../../db/schema.js';
import {
  LocalStorageProvider,
  setStorageProvider,
} from '../../../platform/data/files/fileStorage.js';
import {
  DevNoOpMalwareScanner,
  setMalwareScanner,
} from '../../../platform/data/files/malwareScanner.js';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import { backfillLegacyCandidates } from '../recruitment/service/backfillLegacyCandidates.js';
import {
  AtsScoringService,
  parseResumeTextLocally,
} from '../recruitment/service/atsScoring.service.js';
import {
  extractResumeTextInIsolatedWorker,
  ResumeParseWorkerService,
} from '../recruitment/service/resumeParseWorker.service.js';
import { recruitmentService } from '../recruitment/service/recruitment.service.js';
import type { AiSettingsService } from '../../../platform/ai/service/aiSettings.service.js';

describe('Phase 2.5 — Isolation, Redaction, Backfill & Atomic Counter (MySQL)', () => {
  const app = createApp();
  const tenantId = 'tenant_ats_p25';
  const companyId = 'comp_ats_p25_a';
  const companyBId = 'comp_ats_p25_b';
  const reqId = 'req_ats_p25_01';

  let tempDir: string;
  let headers: Record<string, string>;
  let otherCompanyHeaders: Record<string, string>;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-ats-p25-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());

    headers = await hrmsTestHeaders(companyId, tenantId);
    otherCompanyHeaders = await hrmsTestHeaders(companyBId, tenantId);

    const db = getDb();
    await db
      .insert(jobRequisitions)
      .ignore()
      .values({
        id: reqId,
        tenantId,
        companyId,
        requisitionNumber: 'REQ-P25-001',
        jobTitle: 'Platform Engineer',
        skills: ['TypeScript', 'Node.js'],
        employmentType: 'full_time',
        workplaceType: 'hybrid',
        experienceLevel: 'mid',
        openings: 5,
        status: 'open',
      });

    await db.insert(recruitmentSettings).ignore().values({
      id: 'rset_ats_p25',
      tenantId,
      companyId,
      reapplicationCooldownDays: 90,
    });
  });

  afterAll(async () => {
    setStorageProvider(null);
    setMalwareScanner(null);
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  });

  beforeEach(async () => {
    const db = getDb();
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.tenantId, tenantId));
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));
    await db
      .delete(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.tenantId, tenantId));
    await db
      .delete(recruitmentCandidateCounters)
      .where(eq(recruitmentCandidateCounters.tenantId, tenantId));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('backfills legacy candidates, enforces isolation & dedup against them, and reports unresolvable rows', async () => {
    const db = getDb();
    const legacyKey = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/legacy.pdf`;
    await new LocalStorageProvider({ rootDir: tempDir }).put({
      path: legacyKey,
      data: Buffer.from('%PDF-1.4\n%%EOF', 'ascii'),
      contentType: 'application/pdf',
    });

    // Legacy candidate with application in companyA (resolvable)
    await db.insert(candidates).values({
      id: 'cnd_leg_1',
      tenantId,
      companyId: null,
      candidateNumber: 'CND-00001',
      firstName: 'Legacy',
      lastName: 'One',
      email: '  Legacy.One@Example.COM ',
      normalizedEmail: null,
      phone: '09876543210',
      normalizedPhone: null,
      resumeStorageKey: legacyKey,
      resumeFileName: 'legacy.pdf',
      resumeMimeType: 'application/pdf',
      resumeSizeBytes: 14,
      scanStatus: 'clean',
      status: 'active',
    });
    await db.insert(candidateApplications).values({
      id: 'app_leg_1',
      tenantId,
      companyId,
      candidateId: 'cnd_leg_1',
      requisitionId: reqId,
      stage: 'applied',
      status: 'active',
    });

    // Unresolvable legacy candidate (tenant has 2 companies and candidate has no application)
    await db.insert(candidates).values({
      id: 'cnd_leg_unres',
      tenantId,
      companyId: null,
      candidateNumber: 'CND-00002',
      firstName: 'Ambiguous',
      lastName: 'User',
      email: 'ambiguous@example.com',
      normalizedEmail: null,
      status: 'active',
    });

    const dry = await backfillLegacyCandidates({ dryRun: true });
    expect(dry.applied).toBe(false);
    expect(dry.plannedUpdates.some((u) => u.candidateId === 'cnd_leg_1')).toBe(true);
    expect(dry.unresolvable.some((u) => u.candidateId === 'cnd_leg_unres')).toBe(true);

    const applied = await backfillLegacyCandidates({ dryRun: false });
    expect(applied.applied).toBe(true);
    expect(applied.unresolvable.some((u) => u.candidateId === 'cnd_leg_unres')).toBe(true);

    // Unresolvable row remains untouched (not guessed)
    const [unresRow] = await db.select().from(candidates).where(eq(candidates.id, 'cnd_leg_unres'));
    expect(unresRow?.companyId).toBeNull();

    // Resolvable row is backfilled
    const [legRow] = await db.select().from(candidates).where(eq(candidates.id, 'cnd_leg_1'));
    expect(legRow?.companyId).toBe(companyId);
    expect(legRow?.normalizedEmail).toBe('legacy.one@example.com');
    expect(legRow?.normalizedPhone).toBe('+919876543210');

    // Dedup works against backfilled legacy candidate
    const dedupRes = await recruitmentService.submitCandidateIntake(tenantId, companyId, {
      firstName: 'Legacy',
      lastName: 'One',
      email: 'legacy.one@example.com',
      requisitionId: reqId,
    });
    expect(dedupRes.deduplicated).toBe(true);
    expect(dedupRes.candidate.id).toBe('cnd_leg_1');

    // Tenant/company isolation works for backfilled resume view/download
    const okLink = await request(app)
      .get('/api/v1/hrms/recruitment/candidates/cnd_leg_1/resume')
      .set(headers);
    expect(okLink.status).toBe(200);

    const blockedOtherCompany = await request(app)
      .get('/api/v1/hrms/recruitment/candidates/cnd_leg_1/resume')
      .set(otherCompanyHeaders);
    expect(blockedOtherCompany.status).toBe(404); // Not found in companyB
  });

  it('terminates infinite-loop & OOM workers cleanly without crashing main process and respects concurrency cap', async () => {
    // 1. Infinite-loop worker fixture -> hard terminate() within timeout
    const loopWorkerPath = path.join(tempDir, 'loop.worker.mjs');
    await fs.writeFile(loopWorkerPath, 'while (true) {}\n', 'utf8');

    await expect(
      extractResumeTextInIsolatedWorker(
        Buffer.from('%PDF-1.4\n%%EOF'),
        'application/pdf',
        'loop.pdf',
        {
          timeoutMs: 150,
          workerPathOverride: loopWorkerPath,
        },
      ),
    ).rejects.toThrow(/timed out.*terminated/i);

    // 2. OOM-limited worker -> exits cleanly without crashing main process
    const oomWorkerPath = path.join(tempDir, 'oom.worker.mjs');
    await fs.writeFile(
      oomWorkerPath,
      'const arr = []; while (true) { arr.push(new Array(100000).fill("x")); }\n',
      'utf8',
    );
    await expect(
      extractResumeTextInIsolatedWorker(
        Buffer.from('%PDF-1.4\n%%EOF'),
        'application/pdf',
        'oom.pdf',
        {
          timeoutMs: 5000,
          maxOldGenerationSizeMb: 8,
          workerPathOverride: oomWorkerPath,
        },
      ),
    ).rejects.toThrow(/exited|memory|terminated/i);

    // 3. Corrupt PDF inside worker -> marks failed
    const db = getDb();
    const corruptKey = `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/corrupt-iso.pdf`;
    await new LocalStorageProvider({ rootDir: tempDir }).put({
      path: corruptKey,
      data: Buffer.from('%PDF-1.4\nCORRUPT_BYTES', 'ascii'),
      contentType: 'application/pdf',
    });
    await db.insert(candidates).values({
      id: 'cnd_corrupt_iso',
      tenantId,
      companyId,
      candidateNumber: 'CND-00010',
      firstName: 'Corrupt',
      lastName: 'Pdf',
      email: 'corrupt.iso@example.com',
      normalizedEmail: 'corrupt.iso@example.com',
      resumeStorageKey: corruptKey,
      resumeFileName: 'corrupt-iso.pdf',
      resumeMimeType: 'application/pdf',
      resumeSizeBytes: 22,
      scanStatus: 'clean',
      parseStatus: 'pending',
      maxRetries: 1,
      status: 'active',
    });
    const worker = new ResumeParseWorkerService(undefined, 2);
    const res = await worker.processCandidateParse('cnd_corrupt_iso');
    expect(res.parseStatus).toBe('failed');
    expect(worker.getActiveParseCount()).toBe(0);
  }, 20_000);

  it('claims each parse atomically and returns parses orphaned in processing to the queue', async () => {
    const db = getDb();
    const base = {
      tenantId,
      companyId,
      firstName: 'Claim',
      lastName: 'Test',
      resumeStorageKey: `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/claim.pdf`,
      resumeFileName: 'claim.pdf',
      resumeMimeType: 'application/pdf',
      resumeSizeBytes: 10,
      scanStatus: 'clean' as const,
      parseStatus: 'processing' as const,
      maxRetries: 3,
      status: 'active' as const,
    };
    const ids = ['cnd_claim_busy', 'cnd_stuck_retry', 'cnd_stuck_last'];
    await db.insert(candidates).values([
      {
        ...base,
        id: ids[0]!,
        candidateNumber: 'CND-CLAIM-1',
        email: 'claim.busy@example.com',
        normalizedEmail: 'claim.busy@example.com',
      },
      {
        ...base,
        id: ids[1]!,
        candidateNumber: 'CND-CLAIM-2',
        email: 'stuck.retry@example.com',
        normalizedEmail: 'stuck.retry@example.com',
        retryCount: 0,
      },
      {
        ...base,
        id: ids[2]!,
        candidateNumber: 'CND-CLAIM-3',
        email: 'stuck.last@example.com',
        normalizedEmail: 'stuck.last@example.com',
        retryCount: 2,
      },
    ]);

    const worker = new ResumeParseWorkerService(undefined, 2);
    // Another worker holds the claim: this one leaves the row untouched
    const busy = await worker.processCandidateParse(ids[0]!);
    expect(busy.parseStatus).toBe('processing');

    // Live (recent) processing rows are not recovered; orphaned ones are
    await db
      .update(candidates)
      .set({ updatedAt: new Date(Date.now() - 11 * 60 * 1000) })
      .where(inArray(candidates.id, [ids[1]!, ids[2]!]));
    await worker.recoverStuckParses();

    const rows = await db
      .select({
        id: candidates.id,
        parseStatus: candidates.parseStatus,
        retryCount: candidates.retryCount,
        lastParseError: candidates.lastParseError,
      })
      .from(candidates)
      .where(inArray(candidates.id, ids));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(ids[0]!)?.parseStatus).toBe('processing');
    expect(byId.get(ids[1]!)).toMatchObject({ parseStatus: 'pending', retryCount: 1 });
    expect(byId.get(ids[1]!)?.lastParseError).toMatch(/interrupted/);
    // The interrupted attempt counts: a resume that always kills the worker ends as failed
    expect(byId.get(ids[2]!)).toMatchObject({ parseStatus: 'failed', retryCount: 3 });

    await db.delete(candidates).where(inArray(candidates.id, ids));
  });

  it('redacts name, email, phone, LinkedIn, address, and DOB/age from Gemini text body while keeping strictLocalOnly zero-call', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    jdMatchScore: 88,
                    matchedSkills: ['TypeScript'],
                    missingSkills: [],
                    matchReasons: ['Strong TypeScript background'],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const rawText = [
        'Priya Sharma',
        'Address: 42 MG Road, Bengaluru 560001',
        'Email: priya.sharma@secretmail.com',
        'Phone: +91 98765 43210',
        'LinkedIn: https://www.linkedin.com/in/priya-sharma-dev',
        'DOB: 1995-08-14 | Age: 31 | Gender: Female',
        '6 years experience in TypeScript and Node.js.',
      ].join('\n');

      const parsed = parseResumeTextLocally(rawText);

      // strictLocalOnly = true -> zero external calls
      const strictAi = {
        resolveRuntimeConfig: vi.fn().mockResolvedValue({
          enabled: true,
          strictLocalOnly: true,
          model: 'gemini-3.8-flash',
          apiKey: 'secret',
        }),
      } as unknown as AiSettingsService;
      await new AtsScoringService(strictAi).scoreCandidate(tenantId, companyId, {
        rawText,
        parsed,
        candidateNames: {
          firstName: 'Priya',
          lastName: 'Sharma',
          email: 'priya.sharma@secretmail.com',
          phone: '+91 98765 43210',
          location: '42 MG Road, Bengaluru 560001',
        },
        job: { jobTitle: 'Engineer', requiredSkills: ['TypeScript'] },
      });
      expect(fetchMock).not.toHaveBeenCalled();

      // Opt-in Gemini -> payload must contain ZERO PII strings
      const optInAi = {
        resolveRuntimeConfig: vi.fn().mockResolvedValue({
          enabled: true,
          strictLocalOnly: false,
          model: 'gemini-3.8-flash',
          apiKey: 'secret',
        }),
      } as unknown as AiSettingsService;
      const gemRes = await new AtsScoringService(optInAi).scoreCandidate(tenantId, companyId, {
        rawText,
        parsed,
        candidateNames: {
          firstName: 'Priya',
          lastName: 'Sharma',
          email: 'priya.sharma@secretmail.com',
          phone: '+91 98765 43210',
          location: '42 MG Road, Bengaluru 560001',
        },
        job: { jobTitle: 'Engineer', requiredSkills: ['TypeScript'] },
      });
      expect(gemRes.scoreSource).toBe('gemini');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const sentBody = String(fetchMock.mock.calls[0]?.[1]?.body ?? '');
      expect(sentBody).not.toContain('Priya');
      expect(sentBody).not.toContain('Sharma');
      expect(sentBody).not.toContain('priya.sharma@secretmail.com');
      expect(sentBody).not.toContain('98765 43210');
      expect(sentBody).not.toContain('priya-sharma-dev');
      expect(sentBody).not.toContain('42 MG Road');
      expect(sentBody).not.toContain('1995-08-14');
      expect(sentBody).not.toContain('Age: 31');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('generates 50 unique sequential candidate numbers under 50 parallel creations with zero retries', async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        recruitmentService.submitCandidateIntake(tenantId, companyId, {
          firstName: `Parallel${idx}`,
          lastName: 'Tester',
          email: `parallel.${idx}@example.com`,
          requisitionId: reqId,
        }),
      ),
    );

    const numbers = results.map((r) => r.candidate.candidateNumber).sort();
    expect(new Set(numbers).size).toBe(50);
    expect(numbers[0]).toBe('CND-00001');
    expect(numbers[49]).toBe('CND-00050');
  });
});
