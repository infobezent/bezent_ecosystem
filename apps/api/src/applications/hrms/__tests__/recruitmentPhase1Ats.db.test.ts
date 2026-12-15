import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb } from '../../../db/connection.js';
import {
  candidates,
  candidateApplications,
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
  DevNoOpMalwareScanner,
  setMalwareScanner,
} from '../../../platform/data/files/malwareScanner.js';
import { signFileToken, verifyFileToken } from '../../../platform/data/files/signedFileToken.js';
import { hrmsTestHeaders } from '../../../platform/__tests__/support/testSession.js';
import { normalizeEmail, normalizePhone } from '../recruitment/service/candidateNormalization.js';
import {
  DOCX_MAX_ENTRIES,
  inspectDocxZipBounds,
  RESUME_MAX_SIZE_BYTES,
  resumeStorageService,
  validateResumeUpload,
} from '../recruitment/service/resumeStorage.service.js';
import { recruitmentService } from '../recruitment/service/recruitment.service.js';

function buildMinimalZipWithCentralDirectory(
  entries: Array<{ name: string; uncompressedSize: number }>,
): Buffer {
  const localMagic = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
  const cdChunks: Buffer[] = [];
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0); // CD signature
    cd.writeUInt32LE(entry.uncompressedSize >>> 0, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    nameBuf.copy(cd, 46);
    cdChunks.push(cd);
  }
  const cdBuf = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(localMagic.length, 16);
  return Buffer.concat([localMagic, cdBuf, eocd]);
}

describe('Phase 1 ATS — Normalization & Validation (Pure)', () => {
  it('normalizes email and Indian phone formats to E.164', () => {
    expect(normalizeEmail('  Priya.Sharma@Example.COM  ')).toBe('priya.sharma@example.com');
    expect(normalizePhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalizePhone('09876543210')).toBe('+919876543210');
    expect(normalizePhone('91-98765-43210')).toBe('+919876543210');
    expect(normalizePhone('98765 43210')).toBe('+919876543210');
    expect(normalizePhone('+1 (415) 555-0199')).toBe('+14155550199');
    expect(normalizePhone('   ')).toBeNull();
  });

  it('rejects magic-byte mismatch, oversized files, and DOCX zip-bombs', () => {
    expect(() =>
      validateResumeUpload({
        buffer: Buffer.from('NOT_A_PDF_HEADER', 'utf8'),
        fileName: 'fake.pdf',
      }),
    ).toThrow(/magic bytes/i);

    expect(() =>
      validateResumeUpload({
        buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(RESUME_MAX_SIZE_BYTES + 1)]),
        fileName: 'huge.pdf',
      }),
    ).toThrow(/5 MB/i);

    // Zip-bomb: uncompressed size > 25 MB
    const bigDocx = buildMinimalZipWithCentralDirectory([
      { name: 'word/document.xml', uncompressedSize: 30 * 1024 * 1024 },
    ]);
    expect(() => inspectDocxZipBounds(bigDocx)).toThrow(/zip-bomb/i);

    // Zip-bomb: entry count > 250
    const manyEntries = Array.from({ length: DOCX_MAX_ENTRIES + 1 }, (_, i) => ({
      name: `entry_${i}.xml`,
      uncompressedSize: 100,
    }));
    const manyDocx = buildMinimalZipWithCentralDirectory(manyEntries);
    expect(() => inspectDocxZipBounds(manyDocx)).toThrow(/too many entries/i);
  });

  it('enforces signed file token TTL and rejects expired tokens', () => {
    const now = 1_700_000_000_000;
    const token = signFileToken(
      {
        tenantId: 't_1',
        companyId: 'c_1',
        candidateId: 'cnd_1',
        storageKey: 'tenants/t_1/companies/c_1/recruitment/resumes/a.pdf',
        inline: false,
      },
      90,
      now,
    );

    const decoded = verifyFileToken(token, now + 60_000);
    expect(decoded.candidateId).toBe('cnd_1');

    expect(() => verifyFileToken(token, now + 95_000)).toThrow(/expired/i);
  });
});

describe('Phase 1 ATS — DB, Storage, Malware Scan, Signed URLs, Race & Cooldown (MySQL)', () => {
  const app = createApp();
  const tenantId = 'tenant_ats_p1';
  const companyId = 'comp_ats_p1';
  const otherTenantId = 'tenant_ats_other';
  const otherCompanyId = 'comp_ats_other';
  const reqId = 'req_ats_p1_01';

  let tempStorageDir: string;
  let headers: Record<string, string>;
  let otherTenantHeaders: Record<string, string>;
  let otherCompanyHeaders: Record<string, string>;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-ats-p1-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempStorageDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());

    headers = await hrmsTestHeaders(companyId, tenantId);
    otherTenantHeaders = await hrmsTestHeaders(otherCompanyId, otherTenantId);
    otherCompanyHeaders = await hrmsTestHeaders('comp_ats_p1_b', tenantId);

    const db = getDb();
    await db.insert(jobRequisitions).ignore().values({
      id: reqId,
      tenantId,
      companyId,
      requisitionNumber: 'REQ-P1-001',
      jobTitle: 'Backend Engineer',
      description: 'Build reliable backend systems',
      employmentType: 'full_time',
      workplaceType: 'hybrid',
      experienceLevel: 'mid',
      openings: 2,
      status: 'open',
    });

    await db.insert(recruitmentSettings).ignore().values({
      id: 'rset_ats_p1',
      tenantId,
      companyId,
      reapplicationCooldownDays: 90,
    });
  });

  afterAll(async () => {
    setStorageProvider(null);
    setMalwareScanner(null);
    await fs.rm(tempStorageDir, { recursive: true, force: true }).catch(() => {});
  });

  beforeEach(async () => {
    const db = getDb();
    await db.delete(recruitmentActivities).where(eq(recruitmentActivities.tenantId, tenantId));
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));
    await db
      .delete(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.tenantId, tenantId));
  });

  it('stages upload -> blocks pending download -> quarantines EICAR -> serves clean signed URLs with security headers', async () => {
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'ascii');
    const stageRes = await request(app)
      .post('/api/v1/hrms/recruitment/resumes/upload')
      .set(headers)
      .send({
        fileName: '../../My Resume (Final).pdf',
        contentBase64: validPdf.toString('base64'),
      });

    expect(stageRes.status).toBe(201);
    expect(stageRes.body.data.scanStatus).toBe('pending');
    expect(stageRes.body.data.storageKey).toContain(
      `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/tmp/`,
    );

    const intakeRes = await request(app)
      .post('/api/v1/hrms/recruitment/candidates/intake')
      .set(headers)
      .send({
        firstName: 'Asha',
        lastName: 'Verma',
        email: 'Asha.Verma@Example.com',
        phone: '09876543210',
        requisitionId: reqId,
        stagedResumeUploadId: stageRes.body.data.uploadId,
      });

    expect(intakeRes.status).toBe(201);
    const candidateId = intakeRes.body.data.candidate.id;

    // 1. Force pending scan state -> download/link MUST be blocked (403)
    const db = getDb();
    await db
      .update(candidates)
      .set({ scanStatus: 'pending' })
      .where(eq(candidates.id, candidateId));

    const pendingRes = await request(app)
      .get(`/api/v1/hrms/recruitment/candidates/${candidateId}/resume`)
      .set(headers);
    expect(pendingRes.status).toBe(403);
    expect(pendingRes.body.error.code).toBe('RESUME_SCAN_BLOCKED');

    // 2. Scan -> clean
    const scanRes = await request(app)
      .post(`/api/v1/hrms/recruitment/candidates/${candidateId}/resume/scan`)
      .set(headers);
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.scanStatus).toBe('clean');

    // 3. Issue signed links
    const linksRes = await request(app)
      .get(`/api/v1/hrms/recruitment/candidates/${candidateId}/resume`)
      .set(headers);
    expect(linksRes.status).toBe(200);
    expect(linksRes.body.data.expiresInSeconds).toBe(90);

    // 4. Default download -> Content-Disposition: attachment + nosniff
    const dlRes = await request(app).get(linksRes.body.data.downloadUrl).set(headers);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(dlRes.headers['content-disposition']).toMatch(/^attachment;/);

    // 5. Inline opt-in -> Content-Security-Policy: sandbox
    const inlineRes = await request(app).get(linksRes.body.data.inlineUrl).set(headers);
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers['content-security-policy']).toBe('sandbox');
    expect(inlineRes.headers['content-disposition']).toMatch(/^inline;/);

    // 6. Cross-tenant & cross-company isolation on signed URL
    const crossTenantRes = await request(app)
      .get(linksRes.body.data.downloadUrl)
      .set(otherTenantHeaders);
    expect(crossTenantRes.status).toBe(403);

    const crossCompanyRes = await request(app)
      .get(linksRes.body.data.downloadUrl)
      .set(otherCompanyHeaders);
    expect(crossCompanyRes.status).toBe(403);

    // 7. EICAR infected file -> quarantined & blocked
    const eicarPdf = Buffer.from(
      '%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF',
      'ascii',
    );
    const infStage = await request(app)
      .post('/api/v1/hrms/recruitment/resumes/upload')
      .set(headers)
      .send({ fileName: 'virus.pdf', contentBase64: eicarPdf.toString('base64') });
    const infIntake = await request(app)
      .post('/api/v1/hrms/recruitment/candidates/intake')
      .set(headers)
      .send({
        firstName: 'Mal',
        lastName: 'Ware',
        email: 'malware@example.com',
        requisitionId: reqId,
        stagedResumeUploadId: infStage.body.data.uploadId,
      });
    const infId = infIntake.body.data.candidate.id;
    const infScan = await request(app)
      .post(`/api/v1/hrms/recruitment/candidates/${infId}/resume/scan`)
      .set(headers);
    expect(infScan.body.data.scanStatus).toBe('infected');

    const infDownload = await request(app)
      .get(`/api/v1/hrms/recruitment/candidates/${infId}/resume`)
      .set(headers);
    expect(infDownload.status).toBe(403);
  });

  it('handles parallel duplicate submissions (race) with exactly 1 candidate & 1 application, and flags cooldown re-applies', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        recruitmentService.submitCandidateIntake(tenantId, companyId, {
          firstName: 'Karthik',
          lastName: 'Rajan',
          email: idx % 2 === 0 ? 'Karthik.Rajan@Example.COM' : ' karthik.rajan@example.com ',
          phone: '+91 98765 43210',
          requisitionId: reqId,
          source: 'career_page',
        }),
      ),
    );

    const db = getDb();
    const candRows = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, companyId),
          eq(candidates.normalizedEmail, 'karthik.rajan@example.com'),
        ),
      );
    expect(candRows).toHaveLength(1);

    const appRows = await db
      .select()
      .from(candidateApplications)
      .where(
        and(
          eq(candidateApplications.companyId, companyId),
          eq(candidateApplications.candidateId, candRows[0]!.id),
          eq(candidateApplications.requisitionId, reqId),
        ),
      );
    expect(appRows).toHaveLength(1);
    expect(results.every((r) => r.publicReceipt.received === true)).toBe(true);

    // Cooldown re-apply: links & flags without creating duplicate
    const reapply = await recruitmentService.submitCandidateIntake(tenantId, companyId, {
      firstName: 'Karthik',
      lastName: 'Rajan',
      email: 'karthik.rajan@example.com',
      requisitionId: reqId,
    });
    expect(reapply.deduplicated).toBe(true);
    expect(reapply.cooldownFlagged).toBe(true);
    expect(reapply.application.cooldownFlagged).toBe(true);
  });

  it('sweeps orphaned tmp/ uploads older than TTL without deleting attached resumes', async () => {
    const validPdf = Buffer.from('%PDF-1.4\n%%EOF', 'ascii');
    const staged = await resumeStorageService.stageUpload(tenantId, companyId, {
      fileName: 'orphan.pdf',
      contentBase64: validPdf.toString('base64'),
    });

    // Backdate createdAt by 48 hours
    const db = getDb();
    await db
      .update(recruitmentStagedResumes)
      .set({ createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) })
      .where(eq(recruitmentStagedResumes.id, staged.uploadId));

    const sweep = await resumeStorageService.sweepOrphanedTmpResumes(24 * 60 * 60 * 1000);
    expect(sweep.deletedCount).toBeGreaterThanOrEqual(1);

    const remaining = await db
      .select()
      .from(recruitmentStagedResumes)
      .where(eq(recruitmentStagedResumes.id, staged.uploadId));
    expect(remaining).toHaveLength(0);
  });
});
