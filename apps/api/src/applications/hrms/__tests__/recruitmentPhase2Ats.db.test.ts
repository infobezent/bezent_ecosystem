import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  jobRequisitions,
  recruitmentActivities,
  recruitmentSettings,
  recruitmentStagedResumes,
} from '../../../db/schema.js';
import {
  LocalStorageProvider,
  setStorageProvider,
} from '../../../platform/data/files/fileStorage.js';
import {
  assertProductionMalwareScannerConfigured,
  DevNoOpMalwareScanner,
  getMalwareScanner,
  setMalwareScanner,
} from '../../../platform/data/files/malwareScanner.js';
import { signFileToken } from '../../../platform/data/files/signedFileToken.js';
import {
  AtsScoringService,
  parseResumeTextLocally,
  redactPiiForGemini,
  scoreCandidateLocally,
} from '../recruitment/service/atsScoring.service.js';
import {
  extractDocxText,
  ResumeParseWorkerService,
} from '../recruitment/service/resumeParseWorker.service.js';
import {
  drainRecruitmentBackgroundJobs,
  resumeStorageService,
} from '../recruitment/service/resumeStorage.service.js';
import { recruitmentService } from '../recruitment/service/recruitment.service.js';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import type { AiSettingsService } from '../../../platform/ai/service/aiSettings.service.js';

function buildValidDocxBuffer(documentXmlBody: string): Buffer {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${documentXmlBody}</w:t></w:r></w:p></w:body></w:document>`;
  const compressed = deflateRawSync(Buffer.from(xml, 'utf8'));
  const nameBuf = Buffer.from('word/document.xml', 'utf8');

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(Buffer.byteLength(xml, 'utf8'), 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localHeader, 30);

  const cdOffset = localHeader.length + compressed.length;
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(8, 10); // deflate
  cd.writeUInt32LE(compressed.length, 20);
  cd.writeUInt32LE(Buffer.byteLength(xml, 'utf8'), 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 42); // local header offset
  nameBuf.copy(cd, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([localHeader, compressed, cd, eocd]);
}

describe('Step 0 — Production Security Guards', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origScanner = process.env.MALWARE_SCANNER;
  const origFileSecret = process.env.FILE_SIGNING_SECRET;
  const origSessionSecret = process.env.SESSION_SECRET;
  const origJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    process.env.MALWARE_SCANNER = origScanner;
    process.env.FILE_SIGNING_SECRET = origFileSecret;
    process.env.SESSION_SECRET = origSessionSecret;
    process.env.JWT_SECRET = origJwtSecret;
    setMalwareScanner(null);
  });

  it('fails in production when MALWARE_SCANNER != clamav and blocks DevNoOpMalwareScanner', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.MALWARE_SCANNER;

    expect(() => assertProductionMalwareScannerConfigured()).toThrow(/clamav/i);
    expect(() => getMalwareScanner()).toThrow(/clamav/i);
    expect(() => setMalwareScanner(new DevNoOpMalwareScanner())).toThrow(
      /forbidden|cannot be selected/i,
    );
  });

  it('fails in production when no signing secret env var is configured', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.FILE_SIGNING_SECRET;
    delete process.env.SESSION_SECRET;
    delete process.env.JWT_SECRET;

    expect(() =>
      signFileToken({
        tenantId: 't1',
        companyId: 'c1',
        candidateId: 'cnd1',
        storageKey: 'k',
        inline: false,
      }),
    ).toThrow(/FILE_SIGNING_SECRET/i);
  });
});

describe('Phase 2 — ATS Scoring, Redaction & Gemini Fallback (Pure)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('computes deterministic local ATS score and redacts PII/demographic signals', () => {
    const rawText =
      'Ms. Priya Sharma\nDOB: 1995-04-12\nGender: Female\nAge: 31\nEmail: priya@example.com\n6 years of experience in TypeScript, React, Node.js, and SQL.';
    const parsed = parseResumeTextLocally(rawText);
    expect(parsed.experienceYears).toBe(6);
    expect(parsed.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'React', 'Node.js', 'SQL']),
    );

    const s1 = scoreCandidateLocally(parsed, rawText, {
      jobTitle: 'Senior Engineer',
      requiredSkills: ['TypeScript', 'React', 'Kubernetes'],
      experienceMin: 5,
    });
    const s2 = scoreCandidateLocally(parsed, rawText, {
      jobTitle: 'Senior Engineer',
      requiredSkills: ['TypeScript', 'React', 'Kubernetes'],
      experienceMin: 5,
    });
    expect(s1).toEqual(s2);
    expect(s1.scoreSource).toBe('local');
    expect(s1.matchedSkills).toEqual(['TypeScript', 'React']);
    expect(s1.missingSkills).toEqual(['Kubernetes']);

    const redacted = redactPiiForGemini(rawText, { firstName: 'Priya', lastName: 'Sharma' });
    expect(redacted).not.toContain('Priya');
    expect(redacted).not.toContain('Sharma');
    expect(redacted).not.toContain('priya@example.com');
    expect(redacted).not.toContain('1995-04-12');
    expect(redacted).not.toContain('Female');
    expect(redacted).not.toContain('Age: 31');
  });

  it('never calls external fetch when strictLocalOnly is true, and falls back to local on Gemini timeout/error', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const strictAi = {
      resolveRuntimeConfig: vi.fn().mockResolvedValue({
        enabled: true,
        strictLocalOnly: true,
        model: 'gemini-3.8-flash',
        apiKey: 'secret',
      }),
    } as unknown as AiSettingsService;

    const scorerStrict = new AtsScoringService(strictAi);
    const rawText = '5 years experience in React and TypeScript';
    const parsed = parseResumeTextLocally(rawText);

    const resStrict = await scorerStrict.scoreCandidate('t1', 'c1', {
      rawText,
      parsed,
      job: { jobTitle: 'FE', requiredSkills: ['React'], experienceMin: 3 },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(resStrict.scoreSource).toBe('local');

    // Now opt in to Gemini, but simulate timeout/abort -> automatic fallback to local
    const optInAi = {
      resolveRuntimeConfig: vi.fn().mockResolvedValue({
        enabled: true,
        strictLocalOnly: false,
        model: 'gemini-3.8-flash',
        apiKey: 'secret',
      }),
    } as unknown as AiSettingsService;
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new DOMException('Aborted', 'AbortError')) as unknown as typeof fetch;

    const scorerOptIn = new AtsScoringService(optInAi);
    const resFallback = await scorerOptIn.scoreCandidate('t1', 'c1', {
      rawText,
      parsed,
      job: { jobTitle: 'FE', requiredSkills: ['React'], experienceMin: 3 },
    });
    expect(resFallback.scoreSource).toBe('local');
  });
});

describe('Phase 2 — Async Parsing Worker & Bulk Intake (MySQL)', () => {
  const tenantId = 'tenant_ats_p2';
  const companyId = 'comp_ats_p2';
  const reqId = 'req_ats_p2_01';
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-ats-p2-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());
    await hrmsTestHeaders(companyId, tenantId);

    const db = getDb();
    await db
      .insert(jobRequisitions)
      .ignore()
      .values({
        id: reqId,
        tenantId,
        companyId,
        requisitionNumber: 'REQ-P2-001',
        jobTitle: 'Fullstack Engineer',
        description: 'React + TypeScript + Node.js',
        skills: ['TypeScript', 'React', 'Kubernetes'],
        experienceMin: 4,
        employmentType: 'full_time',
        workplaceType: 'hybrid',
        experienceLevel: 'mid',
        openings: 3,
        status: 'open',
      });

    await db.insert(recruitmentSettings).ignore().values({
      id: 'rset_ats_p2',
      tenantId,
      companyId,
      reapplicationCooldownDays: 90,
    });
  });

  afterAll(async () => {
    await drainRecruitmentBackgroundJobs();
    setStorageProvider(null);
    setMalwareScanner(null);
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  });

  beforeEach(async () => {
    await drainRecruitmentBackgroundJobs();
    const db = getDb();
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.tenantId, tenantId));
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));
    await db
      .delete(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.tenantId, tenantId));
  });

  it('blocks parsing until scanStatus=clean, handles corrupt PDF/DOCX retries, and marks empty text failed_no_text', async () => {
    const db = getDb();
    const worker = new ResumeParseWorkerService();

    // 1. Valid DOCX -> extractDocxText + parse + score
    const docxBuf = buildValidDocxBuffer(
      'Senior developer with 6 years of experience in TypeScript, React, and Node.js. Email: dev@example.com',
    );
    expect(extractDocxText(docxBuf)).toContain('TypeScript');

    const stagedDocx = await resumeStorageService.stageUpload(tenantId, companyId, {
      fileName: 'good-cv.docx',
      contentBase64: docxBuf.toString('base64'),
    });
    const bulkGood = await recruitmentService.submitBulkResumeItem(tenantId, companyId, {
      stagedResumeUploadId: stagedDocx.uploadId,
      requisitionId: reqId,
      email: 'good-cv@example.com',
    });

    // Wait for auto-scan or trigger explicitly
    await resumeStorageService.scanCandidateResume(tenantId, companyId, bulkGood.candidate.id);
    const parseRes = await worker.processCandidateParse(bulkGood.candidate.id);
    expect(parseRes.parseStatus).toBe('done');

    const [appRow] = await db
      .select()
      .from(candidateApplications)
      .where(eq(candidateApplications.candidateId, bulkGood.candidate.id));
    expect(appRow?.jdMatchScore).toBeGreaterThan(0);
    expect(appRow?.scoreSource).toBe('local');
    expect(appRow?.matchedSkills).toEqual(expect.arrayContaining(['TypeScript', 'React']));

    // 2. Empty DOCX -> failed_no_text
    const emptyDocx = buildValidDocxBuffer('   ');
    const stagedEmpty = await resumeStorageService.stageUpload(tenantId, companyId, {
      fileName: 'empty.docx',
      contentBase64: emptyDocx.toString('base64'),
    });
    const bulkEmpty = await recruitmentService.submitBulkResumeItem(tenantId, companyId, {
      stagedResumeUploadId: stagedEmpty.uploadId,
      requisitionId: reqId,
      email: 'empty@example.com',
    });
    await resumeStorageService.scanCandidateResume(tenantId, companyId, bulkEmpty.candidate.id);
    const emptyRes = await worker.processCandidateParse(bulkEmpty.candidate.id);
    expect(emptyRes.parseStatus).toBe('failed_no_text');

    // 3. Corrupt PDF -> retries up to maxRetries (3) then transitions to 'failed'
    const corruptPdf = Buffer.from('%PDF-1.4\nCORRUPT_GARBAGE_BYTES_NO_XREF', 'ascii');
    const stagedCorrupt = await resumeStorageService.stageUpload(tenantId, companyId, {
      fileName: 'corrupt.pdf',
      contentBase64: corruptPdf.toString('base64'),
    });
    const bulkCorrupt = await recruitmentService.submitBulkResumeItem(tenantId, companyId, {
      stagedResumeUploadId: stagedCorrupt.uploadId,
      requisitionId: reqId,
      email: 'corrupt@example.com',
    });

    // Blocked while scanStatus !== 'clean'
    await db
      .update(candidates)
      .set({ scanStatus: 'pending' })
      .where(eq(candidates.id, bulkCorrupt.candidate.id));
    const blockedRes = await worker.processCandidateParse(bulkCorrupt.candidate.id);
    expect(blockedRes.parseStatus).toBe('pending');

    await db
      .update(candidates)
      .set({ scanStatus: 'clean' })
      .where(eq(candidates.id, bulkCorrupt.candidate.id));

    await worker.processCandidateParse(bulkCorrupt.candidate.id);
    await worker.processCandidateParse(bulkCorrupt.candidate.id);
    const finalFail = await worker.processCandidateParse(bulkCorrupt.candidate.id);
    expect(finalFail.parseStatus).toBe('failed');
  });

  it('handles 20-file bulk batch with duplicate-in-batch dedup and Needs review for missing email', async () => {
    const docxBuf = buildValidDocxBuffer('5 years experience in React and TypeScript.');
    const stagedIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const stg = await resumeStorageService.stageUpload(tenantId, companyId, {
        fileName: `bulk_${i}.docx`,
        contentBase64: docxBuf.toString('base64'),
      });
      stagedIds.push(stg.uploadId);
    }

    // Run 3-4 in parallel, with duplicate email on items 0 & 1, and missing email on item 19
    const results = await Promise.all(
      stagedIds.map((uploadId, idx) =>
        recruitmentService.submitBulkResumeItem(tenantId, companyId, {
          stagedResumeUploadId: uploadId,
          requisitionId: reqId,
          email:
            idx === 0 || idx === 1
              ? 'dup.batch@example.com'
              : idx === 19
                ? null
                : `cand_${idx}@example.com`,
        }),
      ),
    );

    const db = getDb();
    const dupRows = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'dup.batch@example.com'),
        ),
      );
    expect(dupRows).toHaveLength(1);

    const missingEmailRes = results[19]!;
    expect(missingEmailRes.needsReview).toBe(true);
    expect(missingEmailRes.candidate.needsReview).toBe(true);
  });
});
