import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { inflateRawSync } from 'node:zlib';
import { and, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../../../../db/connection.js';
import { candidateApplications, candidates, jobRequisitions } from '../../../../db/schema.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';
import { inspectDocxZipBounds } from './resumeStorage.service.js';
import {
  atsScoringService,
  parseResumeTextLocally,
  type AtsScoringService,
} from './atsScoring.service.js';
import { normalizeEmail, normalizePhone } from './candidateNormalization.js';

export const PDF_MAX_PAGES = 30;
export const MAX_EXTRACTED_TEXT_LENGTH = 50_000;
export const PARSE_JOB_TIMEOUT_MS = 20_000;
/**
 * A parse still 'processing' after this long lost its worker (crash or restart);
 * it goes back to the queue. Far above PARSE_JOB_TIMEOUT_MS so live jobs are never taken.
 */
export const STUCK_PARSE_AFTER_MS = 10 * 60 * 1000;
export const PARSE_WORKER_MAX_OLD_GEN_MB = 256;
export const MAX_PARSE_CONCURRENCY = 2;

function resolveExtractWorkerPath(): string {
  const localUrl = new URL('./resumeExtract.worker.mjs', import.meta.url);
  if (existsSync(localUrl)) {
    return fileURLToPath(localUrl);
  }
  return path.resolve(
    process.cwd(),
    'src/applications/hrms/recruitment/service/resumeExtract.worker.mjs',
  );
}

/**
 * Runs PDF/DOCX extraction inside an isolated worker_threads Worker with
 * resourceLimits (256 MB default) and hard worker.terminate() on timeout.
 */
export function extractResumeTextInIsolatedWorker(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  options: {
    timeoutMs?: number;
    maxPages?: number;
    maxLength?: number;
    maxOldGenerationSizeMb?: number;
    workerPathOverride?: string;
    workerDataExtra?: Record<string, unknown>;
  } = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? PARSE_JOB_TIMEOUT_MS;
  const maxPages = options.maxPages ?? PDF_MAX_PAGES;
  const maxLength = options.maxLength ?? MAX_EXTRACTED_TEXT_LENGTH;
  const maxOldGenerationSizeMb = options.maxOldGenerationSizeMb ?? PARSE_WORKER_MAX_OLD_GEN_MB;
  const workerPath = options.workerPathOverride ?? resolveExtractWorkerPath();

  return new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(workerPath, {
      workerData: {
        data: new Uint8Array(buffer),
        mimeType,
        fileName,
        maxPages,
        maxLength,
        ...(options.workerDataExtra ?? {}),
      },
      resourceLimits: {
        maxOldGenerationSizeMb,
      },
    });

    const cleanup = () => {
      if (timer) clearTimeout(timer);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate().finally(() => {
        reject(new Error(`Resume parsing timed out after ${timeoutMs}ms (worker terminated)`));
      });
    }, timeoutMs);

    worker.once('message', (msg: { ok?: boolean; text?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (msg.ok) {
        const text = (msg.text ?? '').slice(0, maxLength);
        if (!text || text.trim().length < 15) {
          reject(new EmptyResumeTextError());
          return;
        }
        resolve(text);
      } else {
        reject(new Error(msg.error || 'Worker extraction failed'));
      }
    });

    worker.once('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    });

    worker.once('exit', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Resume extraction worker exited unexpectedly with code ${code}`));
    });
  });
}

const ZIP_CD_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_LOCAL_SIG = 0x04034b50;

export class EmptyResumeTextError extends Error {
  constructor(message = 'No extractable text found (scanned/image-only PDF; OCR deferred)') {
    super(message);
    this.name = 'EmptyResumeTextError';
  }
}

/**
 * Pure-Node DOCX word/document.xml <w:t> text extractor using node:zlib.
 * Reuses Phase 1 inspectDocxZipBounds zip-bomb protection.
 */
export function extractDocxText(buffer: Buffer): string {
  inspectDocxZipBounds(buffer);

  const minOffset = Math.max(0, buffer.length - (65_535 + 22));
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Corrupt DOCX archive: missing EOCD');
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  let cursor = cdOffset;
  let xmlContent: string | null = null;

  for (let i = 0; i < entryCount && cursor + 46 <= cdOffset + cdSize; i++) {
    if (buffer.readUInt32LE(cursor) !== ZIP_CD_SIG) break;
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const entryName = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (entryName === 'word/document.xml') {
      if (
        localHeaderOffset + 30 > buffer.length ||
        buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_SIG
      ) {
        throw new Error('Corrupt DOCX archive: invalid local file header');
      }
      const lfNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const lfExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > buffer.length) {
        throw new Error('Corrupt DOCX archive: truncated entry data');
      }
      const rawSlice = buffer.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) {
        xmlContent = rawSlice.toString('utf8');
      } else if (compressionMethod === 8) {
        xmlContent = inflateRawSync(rawSlice).toString('utf8');
      } else {
        throw new Error(`Unsupported DOCX compression method: ${compressionMethod}`);
      }
      break;
    }
  }

  if (!xmlContent) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }

  // Extract <w:t> text nodes only
  const textParts: string[] = [];
  for (const match of xmlContent.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    const raw = match[1] ?? '';
    const decoded = raw
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    if (decoded) textParts.push(decoded);
  }

  return textParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRACTED_TEXT_LENGTH);
}

/**
 * Extracts text from a PDF using pdfjs-dist legacy Node build (ADR-026).
 * Enforces isEvalSupported: false, max 30 pages, and max extracted text length.
 * Must only run inside the background worker, never in the API request path.
 */
export async function extractPdfText(
  buffer: Buffer,
  options: { maxPages?: number; maxLength?: number } = {},
): Promise<string> {
  const maxPages = options.maxPages ?? PDF_MAX_PAGES;
  const maxLength = options.maxLength ?? MAX_EXTRACTED_TEXT_LENGTH;

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  try {
    const pageLimit = Math.min(doc.numPages, maxPages);
    const pages: string[] = [];
    let totalLen = 0;

    for (let pageNum = 1; pageNum <= pageLimit; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const line = (content.items as Array<{ str?: string }>)
        .map((item) => item.str ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) {
        pages.push(line);
        totalLen += line.length;
        if (totalLen >= maxLength) break;
      }
    }

    return pages.join('\n').slice(0, maxLength).trim();
  } finally {
    await doc.destroy().catch(() => {});
  }
}

export async function extractResumeTextWithTimeout(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  timeoutMs = PARSE_JOB_TIMEOUT_MS,
): Promise<string> {
  return extractResumeTextInIsolatedWorker(buffer, mimeType, fileName, { timeoutMs });
}

export class ResumeParseWorkerService {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private activeCount = 0;

  constructor(
    private readonly scorer: AtsScoringService = atsScoringService,
    private readonly maxConcurrency: number = MAX_PARSE_CONCURRENCY,
  ) {}

  getActiveParseCount(): number {
    return this.activeCount;
  }

  start(intervalMs = 5000): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => {
      void this.sweepPendingParses().catch(() => {});
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Returns parses orphaned in 'processing' to the queue, counting the interrupted
   * attempt so a resume that crashes the worker every time still ends as 'failed'.
   */
  async recoverStuckParses(staleAfterMs = STUCK_PARSE_AFTER_MS): Promise<number> {
    const cutoff = new Date(Date.now() - staleAfterMs);
    // MySQL applies SET assignments left to right: parse_status reads the old retry_count.
    const [result] = (await getDb().execute(
      sql`UPDATE candidates
          SET parse_status = IF(retry_count + 1 >= max_retries, 'failed', 'pending'),
              retry_count = retry_count + 1,
              last_parse_error = 'Parsing was interrupted (worker restart or crash)'
          WHERE parse_status = 'processing' AND updated_at < ${cutoff}`,
    )) as unknown as [{ affectedRows?: number }];
    return Number(result?.affectedRows ?? 0);
  }

  async sweepPendingParses(limit = 5): Promise<number> {
    const { resumeStorageService } = await import('./resumeStorage.service.js');
    await resumeStorageService.sweepStuckPendingScans().catch(() => {});
    await this.recoverStuckParses().catch(() => {});

    const availableSlots = Math.max(0, this.maxConcurrency - this.activeCount);
    if (availableSlots === 0) return 0;

    const db = getDb();
    const pending = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(
        and(
          eq(candidates.scanStatus, 'clean'),
          or(
            eq(candidates.parseStatus, 'pending'),
            and(
              eq(candidates.parseStatus, 'failed'),
              lt(candidates.retryCount, candidates.maxRetries),
            ),
          ),
        ),
      )
      .limit(Math.min(limit, availableSlots));

    const queue = [...pending];
    let processed = 0;
    const workers = Array.from(
      { length: Math.min(this.maxConcurrency, queue.length) },
      async () => {
        while (queue.length > 0) {
          const row = queue.shift();
          if (!row) break;
          await this.processCandidateParse(row.id);
          processed++;
        }
      },
    );
    await Promise.all(workers);
    return processed;
  }

  async processCandidateParse(
    candidateId: string,
    options: {
      timeoutMs?: number;
      maxOldGenerationSizeMb?: number;
      workerPathOverride?: string;
    } = {},
  ): Promise<{ parseStatus: string }> {
    if (this.activeCount >= this.maxConcurrency) {
      return { parseStatus: 'pending' };
    }
    this.activeCount++;
    try {
      return await this.runCandidateParseInternal(candidateId, options);
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);
    }
  }

  private async runCandidateParseInternal(
    candidateId: string,
    options: {
      timeoutMs?: number;
      maxOldGenerationSizeMb?: number;
      workerPathOverride?: string;
    } = {},
  ): Promise<{ parseStatus: string }> {
    const db = getDb();
    const [cand] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (!cand || !cand.resumeStorageKey) {
      return { parseStatus: 'skipped' };
    }

    // Parsing starts ONLY after scanStatus === 'clean'
    if (cand.scanStatus !== 'clean') {
      return { parseStatus: cand.parseStatus };
    }

    // Atomic claim: only one worker (or instance) moves a candidate into processing.
    const [claim] = (await db
      .update(candidates)
      .set({ parseStatus: 'processing', lastParseError: null })
      .where(
        and(
          eq(candidates.id, candidateId),
          eq(candidates.scanStatus, 'clean'),
          inArray(candidates.parseStatus, ['pending', 'failed']),
        ),
      )) as unknown as [{ affectedRows?: number }];
    if (!Number(claim?.affectedRows ?? 0)) {
      return { parseStatus: cand.parseStatus };
    }

    try {
      const storage = getStorageProvider();
      const obj = await storage.get(cand.resumeStorageKey);
      if (!obj) {
        throw new Error('Resume file missing from storage');
      }

      const rawText = await extractResumeTextInIsolatedWorker(
        Buffer.from(obj.data),
        cand.resumeMimeType ?? 'application/pdf',
        cand.resumeFileName ?? 'resume.pdf',
        {
          timeoutMs: options.timeoutMs ?? PARSE_JOB_TIMEOUT_MS,
          maxOldGenerationSizeMb: options.maxOldGenerationSizeMb,
          workerPathOverride: options.workerPathOverride,
        },
      );

      const parsed = parseResumeTextLocally(rawText);

      // Update candidate with parsed PII JSON (will be wiped by Phase 4 retention)
      const updateFields: Record<string, unknown> = {
        parseStatus: 'done',
        parsedAt: new Date(),
        parsedResumeData: parsed,
        lastParseError: null,
      };
      if (parsed.skills.length > 0 && (!cand.skills || cand.skills.length === 0)) {
        updateFields.skills = parsed.skills;
      }
      if (parsed.email && cand.needsReview && !cand.normalizedEmail) {
        updateFields.email = parsed.email;
        updateFields.normalizedEmail = normalizeEmail(parsed.email);
      }
      if (parsed.phone && !cand.normalizedPhone) {
        updateFields.phone = parsed.phone;
        updateFields.normalizedPhone = normalizePhone(parsed.phone);
      }

      await db.update(candidates).set(updateFields).where(eq(candidates.id, candidateId));

      // Score all applications for this candidate
      const apps = await db
        .select()
        .from(candidateApplications)
        .where(eq(candidateApplications.candidateId, candidateId));

      for (const appRow of apps) {
        const [req] = await db
          .select()
          .from(jobRequisitions)
          .where(eq(jobRequisitions.id, appRow.requisitionId))
          .limit(1);

        const score = await this.scorer.scoreCandidate(cand.tenantId, appRow.companyId, {
          rawText,
          parsed,
          candidateNames: {
            firstName: cand.firstName,
            lastName: cand.lastName,
            email: cand.email,
            phone: cand.phone,
            location: cand.location,
          },
          job: {
            jobTitle: req?.jobTitle ?? 'Open Position',
            requiredSkills: req?.skills ?? [],
            experienceMin: req?.experienceMin ?? null,
          },
        });

        await db
          .update(candidateApplications)
          .set({
            jdMatchScore: score.jdMatchScore,
            matchedSkills: score.matchedSkills,
            missingSkills: score.missingSkills,
            matchReasons: score.matchReasons,
            scoreSource: score.scoreSource,
          })
          .where(eq(candidateApplications.id, appRow.id));
      }

      return { parseStatus: 'done' };
    } catch (err) {
      if (err instanceof EmptyResumeTextError) {
        await db
          .update(candidates)
          .set({
            parseStatus: 'failed_no_text',
            lastParseError: err.message,
            parsedAt: new Date(),
          })
          .where(eq(candidates.id, candidateId));
        return { parseStatus: 'failed_no_text' };
      }

      const nextRetry = (cand.retryCount ?? 0) + 1;
      const maxRetries = cand.maxRetries ?? 3;
      const exhausted = nextRetry >= maxRetries;
      const message = err instanceof Error ? err.message.slice(0, 480) : 'Resume parsing failed';

      await db
        .update(candidates)
        .set({
          retryCount: nextRetry,
          parseStatus: exhausted ? 'failed' : 'pending',
          lastParseError: message,
        })
        .where(eq(candidates.id, candidateId));

      return { parseStatus: exhausted ? 'failed' : 'pending' };
    }
  }
}

export const resumeParseWorkerService = new ResumeParseWorkerService();
