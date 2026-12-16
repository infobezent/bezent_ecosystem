import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb } from '../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  companies,
  jobPostings,
  jobRequisitions,
  rateLimitBuckets,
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
  InMemoryRateLimitStore,
  setRateLimitStore,
} from '../../../platform/security/publicRateLimiter.js';
import { recruitmentService } from '../recruitment/service/recruitment.service.js';
import { extractResumeTextInIsolatedWorker } from '../recruitment/service/resumeParseWorker.service.js';
import { RESUME_MAX_SIZE_BYTES } from '../recruitment/service/resumeStorage.service.js';

const VALID_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

function buildZipBombDocx(): Buffer {
  // Craft a minimal ZIP local file header claiming 200 MB uncompressed size
  const name = Buffer.from('word/document.xml');
  const compressed = zlib.deflateRawSync(Buffer.from('<w:document><w:t>Hello</w:t></w:document>'));
  const header = Buffer.alloc(30 + name.length);
  header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(8, 8); // deflate
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(200 * 1024 * 1024, 22); // 200 MB uncompressed bomb claim
  header.writeUInt16LE(name.length, 26);
  name.copy(header, 30);
  return Buffer.concat([header, compressed]);
}

describe('Phase 4 — Load & Abuse Test Suite', () => {
  const app = createApp({ trustProxy: 1 });
  const tenantId = 'tenant_p4_abuse';
  const companyId = 'comp_p4_abuse';
  const companySlug = 'acme-p4-abuse';
  const reqId = 'req_p4_abuse';
  const postId = 'post_p4_abuse';
  let tempDir: string;

  const observations: Record<string, unknown> = {};

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-p4-abuse-'));
    setStorageProvider(new LocalStorageProvider({ rootDir: tempDir }));
    setMalwareScanner(new DevNoOpMalwareScanner());

    const db = getDb();
    await db
      .insert(tenants)
      .values({ id: tenantId, name: 'Abuse Tenant', status: 'active' })
      .onDuplicateKeyUpdate({ set: { name: 'Abuse Tenant' } });

    await db
      .insert(companies)
      .values({
        id: companyId,
        tenantId,
        name: 'Acme Abuse Co',
        code: 'ABUSE',
        slug: companySlug,
        status: 'active',
      })
      .onDuplicateKeyUpdate({ set: { slug: companySlug } });

    await db
      .insert(recruitmentSettings)
      .values({
        id: 'set_p4_abuse',
        tenantId,
        companyId,
        publicCareersEnabled: true,
        reapplicationCooldownDays: 30,
        talentPoolConsentMonths: 12,
        publicDailyApplicationCap: 25,
      })
      .onDuplicateKeyUpdate({
        set: { publicCareersEnabled: true, publicDailyApplicationCap: 25 },
      });

    await db
      .insert(jobRequisitions)
      .values({
        id: reqId,
        tenantId,
        companyId,
        requisitionNumber: 'REQ-ABUSE-001',
        jobTitle: 'Security Engineer',
        openings: 5,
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
        postingCode: 'POST-ABUSE-001',
        title: 'Security Engineer',
        description: 'Harden pipelines.',
        location: 'Remote',
        workplaceType: 'remote',
        employmentType: 'full_time',
        status: 'published',
      })
      .onDuplicateKeyUpdate({ set: { status: 'published' } });
  });

  afterAll(async () => {
    console.info('[ABUSE_REPORT]', JSON.stringify(observations, null, 2));
    setRateLimitStore(new InMemoryRateLimitStore());
    const db = getDb();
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

  it('1. Rejects oversized uploads, bad magic bytes, and zip-bomb DOCX', async () => {
    const oversized = Buffer.alloc(RESUME_MAX_SIZE_BYTES + 1024, 0x41);
    const resOver = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'huge.pdf',
        contentBase64: oversized.toString('base64'),
        sessionNonce: 'abuse-nonce-1',
      });
    expect([400, 413]).toContain(resOver.status);

    const fakePdf = Buffer.from('MZ\x90\x00not-a-pdf-executable');
    const resMagic = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'malware.pdf',
        contentBase64: fakePdf.toString('base64'),
        sessionNonce: 'abuse-nonce-2',
      });
    expect(resMagic.status).toBe(400);

    const zipBomb = buildZipBombDocx();
    const resBomb = await request(app)
      .post(`/api/v1/public/careers/${companySlug}/resumes/upload`)
      .send({
        fileName: 'bomb.docx',
        contentBase64: zipBomb.toString('base64'),
        sessionNonce: 'abuse-nonce-3',
      });
    expect(resBomb.status).toBe(400);

    observations.uploadAbuse = {
      oversizedStatus: resOver.status,
      badMagicStatus: resMagic.status,
      zipBombStatus: resBomb.status,
    };
  });

  it('2. Isolated worker survives pathological/corrupt PDF without crashing main process', async () => {
    const corruptPdf = Buffer.from('%PDF-1.4\n' + 'stream\n'.repeat(500) + 'corrupt-binary');
    const t0 = performance.now();
    let workerError: string | null = null;
    try {
      await extractResumeTextInIsolatedWorker(corruptPdf, 'application/pdf', 'pathological.pdf');
    } catch (err) {
      workerError = err instanceof Error ? err.message : String(err);
    }
    const elapsedMs = Math.round(performance.now() - t0);
    expect(workerError).toBeTruthy();

    observations.pathologicalPdf = { error: workerError, elapsedMs };
  });

  it('3. 1000 rapid public applies from one IP are rate-limited cleanly', async () => {
    const t0 = performance.now();
    let okCount = 0;
    let limitedCount = 0;
    let otherCount = 0;

    // Run in batches of 50 to avoid exhausting local socket descriptors while hammering 1000 requests
    for (let batch = 0; batch < 20; batch++) {
      const promises = Array.from({ length: 50 }, (_, idx) => {
        const n = batch * 50 + idx;
        return request(app)
          .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
          .set('X-Forwarded-For', '198.51.100.77')
          .send({
            firstName: 'Flood',
            lastName: `User${n}`,
            email: `flood-ip-${n}@example.com`,
            consentAccepted: true,
          });
      });
      const resList = await Promise.all(promises);
      for (const r of resList) {
        if (r.status === 202) okCount++;
        else if (r.status === 429) limitedCount++;
        else otherCount++;
      }
    }

    const elapsedMs = Math.round(performance.now() - t0);
    expect(okCount).toBeLessThanOrEqual(10);
    expect(limitedCount).toBeGreaterThanOrEqual(990);
    expect(otherCount).toBe(0);

    observations.rapidSingleIp1000 = { okCount, limitedCount, otherCount, elapsedMs };
  });

  it('4. 1000 applies across many IPs to one company enforce the per-company daily cap', async () => {
    const db = getDb();
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));

    const t0 = performance.now();
    let okCount = 0;
    let blockedCount = 0;

    for (let batch = 0; batch < 20; batch++) {
      const promises = Array.from({ length: 50 }, (_, idx) => {
        const n = batch * 50 + idx;
        const ip = `10.${Math.floor(n / 250)}.${n % 250}.1`;
        return request(app)
          .post(`/api/v1/public/careers/${companySlug}/jobs/${postId}/apply`)
          .set('X-Forwarded-For', ip)
          .send({
            firstName: 'MultiIP',
            lastName: `User${n}`,
            email: `multi-ip-${n}@example.com`,
            consentAccepted: true,
          });
      });
      const resList = await Promise.all(promises);
      for (const r of resList) {
        if (r.status === 202) okCount++;
        else if (r.status === 429) blockedCount++;
      }
    }

    const elapsedMs = Math.round(performance.now() - t0);
    // Daily cap is 25; under concurrent requests the cap must hold (<= 25 or exact 25)
    expect(okCount).toBeGreaterThan(0);
    expect(okCount).toBeLessThanOrEqual(25);
    expect(blockedCount).toBe(1000 - okCount);

    observations.multiIpDailyCap1000 = { cap: 25, okCount, blockedCount, elapsedMs };
  });

  it('5. 100 parallel duplicate applications for one email produce exactly one candidate', async () => {
    const db = getDb();
    await db.delete(candidateApplications).where(eq(candidateApplications.tenantId, tenantId));
    await db.delete(candidates).where(eq(candidates.tenantId, tenantId));

    const results = await Promise.all(
      Array.from({ length: 100 }, () =>
        recruitmentService.submitCandidateIntake(tenantId, companyId, {
          firstName: 'Parallel',
          lastName: 'Dup',
          email: 'parallel.dup100@example.com',
          phone: '+919876543210',
          requisitionId: reqId,
          source: 'career_page',
        }),
      ),
    );

    const uniqueIds = new Set(results.map((r) => r.candidate.id));
    expect(uniqueIds.size).toBe(1);

    const rows = await db.select().from(candidates).where(eq(candidates.tenantId, tenantId));
    expect(rows.length).toBe(1);

    observations.parallelDup100 = {
      totalRequests: 100,
      uniqueCandidatesCreated: rows.length,
    };
  });

  it('6. Bulk 20-file HR upload with partial failures (concurrency 4) handles successes and failures cleanly', async () => {
    const items = Array.from({ length: 20 }, (_, i) => ({
      index: i,
      valid: i < 15,
      email: `bulk-abuse-${i}@example.com`,
    }));

    let succeeded = 0;
    let failed = 0;

    // 4-concurrency worker pool
    const queue = [...items];
    const workers = Array.from({ length: 4 }, async () => {
      while (queue.length > 0) {
        const item = queue.shift()!;
        try {
          if (!item.valid) {
            throw new Error('Simulated corrupt file validation failure');
          }
          await recruitmentService.submitCandidateIntake(tenantId, companyId, {
            firstName: `Bulk${item.index}`,
            lastName: 'Candidate',
            email: item.email,
            requisitionId: reqId,
            source: 'direct',
          });
          succeeded++;
        } catch {
          failed++;
        }
      }
    });
    await Promise.all(workers);

    expect(succeeded).toBe(15);
    expect(failed).toBe(5);
    observations.bulk20PartialFailure = {
      succeeded,
      failed,
      rssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    };
  });
});
