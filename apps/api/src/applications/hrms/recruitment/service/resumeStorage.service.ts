import crypto from 'node:crypto';
import path from 'node:path';
import { and, eq, isNotNull, isNull, like, lt } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import {
  candidates,
  recruitmentStagedResumes,
  type RecruitmentStagedResume,
} from '../../../../db/schema.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../../app/errors/AppError.js';
import { generateSurrogateId } from '../../../../platform/auth/security.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';
import {
  getMalwareScanner,
  type MalwareScanOutcome,
} from '../../../../platform/data/files/malwareScanner.js';
import {
  clampSignedUrlTtlSeconds,
  signFileToken,
  verifyFileToken,
} from '../../../../platform/data/files/signedFileToken.js';
import {
  auditService,
  type AuditService,
} from '../../../../platform/audit/service/audit.service.js';

export const RESUME_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const DOCX_MAX_ENTRIES = 250;
export const DOCX_MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB
export const DEFAULT_TMP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const pendingBackgroundJobs = new Set<Promise<unknown>>();

export function trackRecruitmentBackgroundJob<T>(promise: Promise<T>): Promise<T> {
  pendingBackgroundJobs.add(promise);
  void promise.finally(() => {
    pendingBackgroundJobs.delete(promise);
  });
  return promise;
}

export async function drainRecruitmentBackgroundJobs(): Promise<void> {
  while (pendingBackgroundJobs.size > 0) {
    await Promise.allSettled([...pendingBackgroundJobs]);
  }
}

export type AllowedResumeExtension = '.pdf' | '.docx';

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');
const ZIP_LOCAL_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_CD_SIG = 0x02014b50;

export interface ValidatedResumeFile {
  buffer: Buffer;
  safeFileName: string;
  extension: AllowedResumeExtension;
  mimeType: string;
  sizeBytes: number;
}

export interface StagedResumeUploadResult {
  uploadId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: MalwareScanOutcome | 'pending';
}

export interface SignedResumeLinks {
  downloadUrl: string;
  inlineUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds: number;
}

export function sanitizeResumeFileName(rawName: string): string {
  const base = path.basename(rawName || 'resume.pdf').trim();
  const ext = path.extname(base).toLowerCase();
  const stem = base.slice(0, base.length - ext.length);
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const safeStem = slug || 'resume';
  const safeExt = ext === '.pdf' || ext === '.docx' ? ext : '';
  return `${safeStem}${safeExt}`;
}

/**
 * Pure-Node ZIP Central Directory inspection for DOCX zip-bomb protection.
 * Verifies EOCD and Central Directory entry count & total uncompressed size before any extraction.
 */
export function inspectDocxZipBounds(
  buf: Buffer,
  limits: { maxEntries?: number; maxUncompressedBytes?: number } = {},
): { entryCount: number; totalUncompressedBytes: number } {
  const maxEntries = limits.maxEntries ?? DOCX_MAX_ENTRIES;
  const maxUncompressed = limits.maxUncompressedBytes ?? DOCX_MAX_UNCOMPRESSED_BYTES;

  if (buf.length < 22) {
    throw new ValidationError('Invalid DOCX archive: file is truncated');
  }

  // Locate End of Central Directory (PK\x05\x06) within the last 64KB + 22 bytes
  const minOffset = Math.max(0, buf.length - (65_535 + 22));
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new ValidationError('Invalid DOCX archive: missing ZIP central directory');
  }

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (entryCount > maxEntries) {
    throw new ValidationError(
      `DOCX rejected: archive contains too many entries (${entryCount} > ${maxEntries})`,
    );
  }
  if (cdOffset + cdSize > eocdOffset || cdOffset > buf.length) {
    throw new ValidationError('Invalid DOCX archive: corrupt central directory bounds');
  }

  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  let seen = 0;

  while (cursor + 46 <= cdOffset + cdSize && seen < entryCount) {
    const sig = buf.readUInt32LE(cursor);
    if (sig !== ZIP_CD_SIG) {
      throw new ValidationError('Invalid DOCX archive: malformed central directory entry');
    }
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > maxUncompressed) {
      throw new ValidationError(
        `DOCX rejected: uncompressed size exceeds ${Math.round(maxUncompressed / (1024 * 1024))} MB limit (zip-bomb protection)`,
      );
    }

    cursor += 46 + nameLen + extraLen + commentLen;
    seen++;
  }

  if (seen !== entryCount) {
    throw new ValidationError('Invalid DOCX archive: entry count mismatch');
  }

  return { entryCount, totalUncompressedBytes };
}

export function validateResumeUpload(input: {
  buffer: Buffer;
  fileName: string;
}): ValidatedResumeFile {
  const { buffer, fileName } = input;
  if (!buffer || buffer.byteLength === 0) {
    throw new ValidationError('Resume file cannot be empty');
  }
  if (buffer.byteLength > RESUME_MAX_SIZE_BYTES) {
    throw new ValidationError('Resume file exceeds the 5 MB maximum size limit');
  }

  const ext = path.extname(path.basename(fileName || '')).toLowerCase();
  if (ext !== '.pdf' && ext !== '.docx') {
    throw new ValidationError('Only .pdf and .docx resume files are allowed');
  }

  const safeFileName = sanitizeResumeFileName(fileName);

  if (ext === '.pdf') {
    if (buffer.byteLength < PDF_MAGIC.length || !buffer.subarray(0, 5).equals(PDF_MAGIC)) {
      throw new ValidationError('Invalid PDF file: magic bytes do not match %PDF-');
    }
    return {
      buffer,
      safeFileName,
      extension: '.pdf',
      mimeType: 'application/pdf',
      sizeBytes: buffer.byteLength,
    };
  }

  if (
    buffer.byteLength < ZIP_LOCAL_MAGIC.length ||
    !buffer.subarray(0, 4).equals(ZIP_LOCAL_MAGIC)
  ) {
    throw new ValidationError('Invalid DOCX file: magic bytes do not match ZIP/DOCX signature');
  }
  inspectDocxZipBounds(buffer);

  return {
    buffer,
    safeFileName,
    extension: '.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: buffer.byteLength,
  };
}

export function buildStagedResumeKey(
  tenantId: string,
  companyId: string,
  safeFileName: string,
): string {
  const uuid = crypto.randomUUID();
  return `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/tmp/${uuid}-${safeFileName}`;
}

export function buildFinalResumeKey(
  tenantId: string,
  companyId: string,
  safeFileName: string,
): string {
  const uuid = crypto.randomUUID();
  return `tenants/${tenantId}/companies/${companyId}/recruitment/resumes/${uuid}-${safeFileName}`;
}

export class ResumeStorageService {
  constructor(private readonly audit: AuditService = auditService) {}

  async stageUpload(
    tenantId: string,
    companyId: string,
    input: { fileName: string; contentBase64: string },
    actor?: { userId?: string | null; email?: string | null },
  ): Promise<StagedResumeUploadResult> {
    if (!input.contentBase64 || typeof input.contentBase64 !== 'string') {
      throw new ValidationError('contentBase64 is required');
    }
    const cleanBase64 = input.contentBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const validated = validateResumeUpload({ buffer, fileName: input.fileName });

    const storageKey = buildStagedResumeKey(tenantId, companyId, validated.safeFileName);
    const storage = getStorageProvider();
    await storage.put({
      path: storageKey,
      data: validated.buffer,
      contentType: validated.mimeType,
    });

    const uploadId = generateSurrogateId('stg');
    const db = getDb();
    await db.insert(recruitmentStagedResumes).values({
      id: uploadId,
      tenantId,
      companyId,
      storageKey,
      fileName: validated.safeFileName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      scanStatus: 'pending',
    });

    await this.audit.logEvent({
      actorUserId: actor?.userId ?? null,
      actorEmail: actor?.email ?? null,
      action: 'resume_staged_uploaded',
      targetType: 'recruitment_staged_resume',
      targetId: uploadId,
      tenantId,
      companyId,
      metadata: {
        fileName: validated.safeFileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        scanStatus: 'pending',
      },
    });

    return {
      uploadId,
      storageKey,
      fileName: validated.safeFileName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      scanStatus: 'pending',
    };
  }

  /**
   * Executes malware scan hook on a staged or candidate resume.
   * Infected files are quarantined (deleted from active storage and blocked from serving).
   */
  async scanCandidateResume(
    tenantId: string,
    companyId: string,
    candidateId: string,
    actor?: { userId?: string | null; email?: string | null },
  ): Promise<{ scanStatus: MalwareScanOutcome; engine: string }> {
    const db = getDb();
    const [cand] = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.id, candidateId),
          eq(candidates.tenantId, tenantId),
          eq(candidates.companyId, companyId),
        ),
      )
      .limit(1);

    if (!cand || !cand.resumeStorageKey) {
      throw new NotFoundError('Candidate resume not found');
    }
    if (cand.scanStatus === 'infected') {
      return { scanStatus: 'infected', engine: 'quarantined' };
    }

    const storage = getStorageProvider();
    const obj = await storage.get(cand.resumeStorageKey);
    if (!obj) {
      await db
        .update(candidates)
        .set({ scanStatus: 'scan_failed' })
        .where(eq(candidates.id, candidateId));
      return { scanStatus: 'scan_failed', engine: 'storage-missing' };
    }

    const scanner = getMalwareScanner();
    const result = await scanner.scanBuffer(obj.data, cand.resumeFileName ?? 'resume');

    if (result.status === 'infected') {
      // Quarantine: remove infected payload from active storage
      await storage.delete(cand.resumeStorageKey);
      await db
        .update(candidates)
        .set({ scanStatus: 'infected' })
        .where(eq(candidates.id, candidateId));

      await this.audit.logEvent({
        actorUserId: actor?.userId ?? null,
        actorEmail: actor?.email ?? null,
        action: 'resume_infected_quarantined',
        targetType: 'candidate',
        targetId: candidateId,
        tenantId,
        companyId,
        metadata: {
          storageKey: cand.resumeStorageKey,
          fileName: cand.resumeFileName,
          engine: result.engine,
          threatName: result.threatName ?? null,
        },
      });
    } else if (result.status === 'scan_failed') {
      const nextRetry = (cand.scanRetryCount ?? 0) + 1;
      await db
        .update(candidates)
        .set({ scanStatus: 'scan_failed', scanRetryCount: nextRetry })
        .where(eq(candidates.id, candidateId));
    } else {
      await db
        .update(candidates)
        .set({ scanStatus: result.status })
        .where(eq(candidates.id, candidateId));
    }

    await this.audit.logEvent({
      actorUserId: actor?.userId ?? null,
      actorEmail: actor?.email ?? null,
      action: 'resume_malware_scanned',
      targetType: 'candidate',
      targetId: candidateId,
      tenantId,
      companyId,
      metadata: {
        scanStatus: result.status,
        engine: result.engine,
        threatName: result.threatName ?? null,
      },
    });

    return { scanStatus: result.status, engine: result.engine };
  }

  /**
   * Promotes a staged tmp/ upload to the candidate's permanent resume key.
   */
  async attachStagedResumeToCandidate(
    tenantId: string,
    companyId: string,
    uploadId: string,
    candidateId: string,
  ): Promise<RecruitmentStagedResume> {
    const db = getDb();
    const [owner] = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(
        and(
          eq(candidates.id, candidateId),
          eq(candidates.tenantId, tenantId),
          eq(candidates.companyId, companyId),
        ),
      )
      .limit(1);
    if (!owner) {
      throw new NotFoundError(`Candidate '${candidateId}' not found`);
    }

    const [staged] = await db
      .select()
      .from(recruitmentStagedResumes)
      .where(
        and(
          eq(recruitmentStagedResumes.id, uploadId),
          eq(recruitmentStagedResumes.tenantId, tenantId),
          eq(recruitmentStagedResumes.companyId, companyId),
        ),
      )
      .limit(1);

    if (!staged) {
      throw new NotFoundError(`Staged resume '${uploadId}' not found`);
    }

    const storage = getStorageProvider();
    const fileObj = await storage.get(staged.storageKey);
    if (!fileObj) {
      throw new NotFoundError('Staged resume payload is missing from storage');
    }

    const finalKey = buildFinalResumeKey(tenantId, companyId, staged.fileName);
    await storage.put({
      path: finalKey,
      data: fileObj.data,
      contentType: staged.mimeType,
    });
    await storage.delete(staged.storageKey);

    await db
      .update(recruitmentStagedResumes)
      .set({ attachedCandidateId: candidateId, storageKey: finalKey })
      .where(eq(recruitmentStagedResumes.id, uploadId));

    await db
      .update(candidates)
      .set({
        resumeStorageKey: finalKey,
        resumeFileName: staged.fileName,
        resumeMimeType: staged.mimeType,
        resumeSizeBytes: staged.sizeBytes,
        resumeUploadedAt: new Date(),
        scanStatus: staged.scanStatus,
        parseStatus: 'pending',
      })
      .where(
        and(
          eq(candidates.id, candidateId),
          eq(candidates.tenantId, tenantId),
          eq(candidates.companyId, companyId),
        ),
      );

    // Step 0 hardening: never leave scanStatus stuck at pending — auto-trigger scan asynchronously
    void trackRecruitmentBackgroundJob(
      this.scanCandidateResume(tenantId, companyId, candidateId).catch(() => {}),
    );

    return { ...staged, storageKey: finalKey, attachedCandidateId: candidateId };
  }

  /**
   * Releases staging tokens stuck in `CONSUMING:<ts>` longer than ttlMs (crash/failure recovery).
   */
  async releaseStaleConsumingStagingTokens(ttlMs = 120_000): Promise<number> {
    const db = getDb();
    const staleRows = await db
      .select({
        id: recruitmentStagedResumes.id,
        attachedCandidateId: recruitmentStagedResumes.attachedCandidateId,
      })
      .from(recruitmentStagedResumes)
      .where(like(recruitmentStagedResumes.attachedCandidateId, 'CONSUMING:%'));

    const cutoff = Date.now() - ttlMs;
    let released = 0;
    for (const row of staleRows) {
      const tsStr = row.attachedCandidateId?.slice('CONSUMING:'.length) ?? '';
      const ts = Number(tsStr);
      if (!Number.isFinite(ts) || ts <= cutoff) {
        await db
          .update(recruitmentStagedResumes)
          .set({ attachedCandidateId: null })
          .where(
            and(
              eq(recruitmentStagedResumes.id, row.id),
              eq(recruitmentStagedResumes.attachedCandidateId, row.attachedCandidateId!),
            ),
          );
        released++;
      }
    }
    return released;
  }

  /**
   * Sweeps candidates stuck in scanStatus='pending' beyond staleMinutes and triggers malware scanning.
   */
  async sweepStuckPendingScans(staleMinutes = 5, limit = 25): Promise<{ scannedCount: number }> {
    const db = getDb();
    const cutoff = new Date(Date.now() - staleMinutes * 60 * 1000);
    const stuck = await db
      .select({
        id: candidates.id,
        tenantId: candidates.tenantId,
        companyId: candidates.companyId,
      })
      .from(candidates)
      .where(
        and(
          eq(candidates.scanStatus, 'pending'),
          isNotNull(candidates.resumeStorageKey),
          lt(candidates.updatedAt, cutoff),
        ),
      )
      .limit(limit);

    let scannedCount = 0;
    for (const row of stuck) {
      if (!row.companyId) continue;
      await this.scanCandidateResume(row.tenantId, row.companyId, row.id).catch(() => {});
      scannedCount++;
    }
    return { scannedCount };
  }

  /**
   * Sweeps unattached staged tmp/ resumes older than ttlMs from storage and DB.
   */
  async sweepOrphanedTmpResumes(ttlMs = DEFAULT_TMP_TTL_MS): Promise<{ deletedCount: number }> {
    await this.releaseStaleConsumingStagingTokens().catch(() => {});
    const cutoff = new Date(Date.now() - ttlMs);
    const db = getDb();
    const orphans = await db
      .select()
      .from(recruitmentStagedResumes)
      .where(
        and(
          isNull(recruitmentStagedResumes.attachedCandidateId),
          lt(recruitmentStagedResumes.createdAt, cutoff),
        ),
      );

    const storage = getStorageProvider();
    let deletedCount = 0;
    for (const orphan of orphans) {
      await storage.delete(orphan.storageKey);
      await db.delete(recruitmentStagedResumes).where(eq(recruitmentStagedResumes.id, orphan.id));
      deletedCount++;
    }

    return { deletedCount };
  }

  async generateSignedResumeLinks(
    tenantId: string,
    companyId: string,
    candidateId: string,
    actor?: { userId?: string | null; email?: string | null },
    ttlSeconds = 90,
  ): Promise<SignedResumeLinks> {
    const db = getDb();
    const [cand] = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.id, candidateId),
          eq(candidates.tenantId, tenantId),
          eq(candidates.companyId, companyId),
        ),
      )
      .limit(1);

    if (!cand) {
      throw new NotFoundError(`Candidate '${candidateId}' not found`);
    }
    if (!cand.resumeStorageKey) {
      throw new NotFoundError('No resume on file for this candidate');
    }
    if (cand.scanStatus !== 'clean') {
      throw new ForbiddenError(
        cand.scanStatus === 'infected'
          ? 'Resume is quarantined due to malware detection'
          : `Resume download blocked until malware scan completes (status: ${cand.scanStatus})`,
        'RESUME_SCAN_BLOCKED',
      );
    }

    const clampedTtl = clampSignedUrlTtlSeconds(ttlSeconds);
    const downloadToken = signFileToken(
      {
        tenantId,
        companyId,
        candidateId,
        storageKey: cand.resumeStorageKey,
        inline: false,
      },
      clampedTtl,
    );
    const inlineToken = signFileToken(
      {
        tenantId,
        companyId,
        candidateId,
        storageKey: cand.resumeStorageKey,
        inline: true,
      },
      clampedTtl,
    );

    await this.audit.logEvent({
      actorUserId: actor?.userId ?? null,
      actorEmail: actor?.email ?? null,
      action: 'candidate_resume_link_issued',
      targetType: 'candidate',
      targetId: candidateId,
      tenantId,
      companyId,
      metadata: {
        fileName: cand.resumeFileName,
        expiresInSeconds: clampedTtl,
      },
    });

    return {
      downloadUrl: `/api/v1/hrms/recruitment/resumes/download?token=${encodeURIComponent(downloadToken)}`,
      inlineUrl: `/api/v1/hrms/recruitment/resumes/download?token=${encodeURIComponent(inlineToken)}&inline=1`,
      fileName: cand.resumeFileName ?? 'resume.pdf',
      mimeType: cand.resumeMimeType ?? 'application/pdf',
      sizeBytes: cand.resumeSizeBytes ?? 0,
      expiresInSeconds: clampedTtl,
    };
  }

  async streamSignedResume(
    token: string,
    callerContext: {
      tenantId: string;
      companyId: string;
      userId?: string | null;
      email?: string | null;
    },
    inlineRequested = false,
  ): Promise<{
    data: Uint8Array;
    mimeType: string;
    fileName: string;
    inline: boolean;
  }> {
    if (!token) {
      throw new BadRequestError('Missing signed resume token');
    }

    const payload = verifyFileToken(token);
    if (
      payload.tenantId !== callerContext.tenantId ||
      payload.companyId !== callerContext.companyId
    ) {
      throw new ForbiddenError('Signed resume token does not match active tenant/company');
    }

    const db = getDb();
    const [cand] = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.id, payload.candidateId),
          eq(candidates.tenantId, callerContext.tenantId),
          eq(candidates.companyId, callerContext.companyId),
        ),
      )
      .limit(1);

    if (!cand || cand.resumeStorageKey !== payload.storageKey) {
      throw new NotFoundError('Candidate resume not found');
    }
    if (cand.scanStatus !== 'clean') {
      throw new ForbiddenError(
        `Resume download blocked (scanStatus: ${cand.scanStatus})`,
        'RESUME_SCAN_BLOCKED',
      );
    }

    const storage = getStorageProvider();
    const fileObj = await storage.get(cand.resumeStorageKey);
    if (!fileObj) {
      throw new NotFoundError('Resume file missing from storage');
    }

    const inline = payload.inline && inlineRequested;

    await this.audit.logEvent({
      actorUserId: callerContext.userId ?? null,
      actorEmail: callerContext.email ?? null,
      action: inline ? 'candidate_resume_viewed_inline' : 'candidate_resume_downloaded',
      targetType: 'candidate',
      targetId: cand.id,
      tenantId: callerContext.tenantId,
      companyId: callerContext.companyId,
      metadata: {
        fileName: cand.resumeFileName,
        inline,
      },
    });

    return {
      data: fileObj.data,
      mimeType: cand.resumeMimeType ?? 'application/pdf',
      fileName: cand.resumeFileName ?? 'resume.pdf',
      inline,
    };
  }
}

export const resumeStorageService = new ResumeStorageService();
