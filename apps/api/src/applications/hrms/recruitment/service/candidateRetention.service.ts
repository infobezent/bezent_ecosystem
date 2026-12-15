import { pathToFileURL } from 'node:url';
import { and, eq, isNull, max } from 'drizzle-orm';
import { closePool, getDb } from '../../../../db/connection.js';
import {
  candidateApplications,
  candidates,
  recruitmentActivities,
  recruitmentAssessments,
  recruitmentInterviews,
  recruitmentOffers,
  recruitmentOnboardings,
  recruitmentSettings,
  recruitmentStagedResumes,
  recruitmentTalentPool,
} from '../../../../db/schema.js';
import { ConflictError, NotFoundError } from '../../../../app/errors/AppError.js';
import {
  auditService,
  type AuditService,
} from '../../../../platform/audit/service/audit.service.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';
import { resumeStorageService } from './resumeStorage.service.js';

export interface RetentionSweepResult {
  dryRun: boolean;
  eligibleCount: number;
  anonymizedCount: number;
  failedFileDeletions: number;
  skippedLegalHold: number;
  skippedHiredOrActive: number;
  skippedWithinRetention: number;
  eligibleCandidateIds: string[];
  anonymizedCandidateIds: string[];
  tmpFilesDeleted: number;
}

export class CandidateRetentionService {
  private sweepTimer: NodeJS.Timeout | null = null;
  private lastScheduledRunAt: Date | null = null;

  constructor(private readonly audit: AuditService = auditService) {}

  start(intervalMs = Number(process.env.RETENTION_SWEEP_INTERVAL_MS || 24 * 60 * 60 * 1000)): void {
    if (this.sweepTimer) return;
    const ms = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 24 * 60 * 60 * 1000;
    this.sweepTimer = setInterval(() => {
      void this.runScheduledSweep().catch((err) => {
        console.error(
          '[retention-sweep] scheduled run failed:',
          err instanceof Error ? err.message : String(err),
        );
      });
    }, ms);
    this.sweepTimer.unref();
  }

  stop(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  getSchedulerStatus(): { running: boolean; lastScheduledRunAt: Date | null } {
    return {
      running: this.sweepTimer !== null,
      lastScheduledRunAt: this.lastScheduledRunAt,
    };
  }

  async runScheduledSweep(
    options: { tenantId?: string; companyId?: string } = {},
  ): Promise<RetentionSweepResult> {
    const isLive = process.env.RETENTION_SWEEP_LIVE === 'true';
    const result = await this.runRetentionSweep({
      dryRun: !isLive,
      tenantId: options.tenantId,
      companyId: options.companyId,
    });
    this.lastScheduledRunAt = new Date();
    // Log counts only — never log PII values
    console.info(
      `[retention-sweep] mode=${result.dryRun ? 'dry_run' : 'live'} eligible=${result.eligibleCount} anonymized=${result.anonymizedCount} failedFileDeletions=${result.failedFileDeletions} skippedLegalHold=${result.skippedLegalHold} skippedHiredOrActive=${result.skippedHiredOrActive} skippedWithinRetention=${result.skippedWithinRetention}`,
    );
    return result;
  }

  async setLegalHold(
    tenantId: string,
    companyId: string,
    candidateId: string,
    legalHold: boolean,
    actor?: { userId?: string | null; email?: string | null },
  ): Promise<{ candidateId: string; legalHold: boolean }> {
    const db = getDb();
    const [cand] = await db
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
    if (!cand) {
      throw new NotFoundError(`Candidate '${candidateId}' not found`);
    }

    await db.update(candidates).set({ legalHold }).where(eq(candidates.id, candidateId));

    await this.audit.logEvent({
      actorUserId: actor?.userId ?? null,
      actorEmail: actor?.email ?? null,
      action: legalHold ? 'candidate_legal_hold_enabled' : 'candidate_legal_hold_released',
      targetType: 'candidate',
      targetId: candidateId,
      tenantId,
      companyId,
      metadata: { candidateId, legalHold },
    });

    return { candidateId, legalHold };
  }

  /**
   * Anonymizes all RETENTION_PII_FIELDS for a candidate and deletes their resume file.
   * Blocks if legalHold === true. Never marks anonymized if file deletion fails.
   */
  async anonymizeCandidate(
    tenantId: string,
    companyId: string,
    candidateId: string,
    options: {
      reason: 'retention_sweep' | 'manual_erasure';
      actor?: { userId?: string | null; email?: string | null };
    },
  ): Promise<{
    anonymized: boolean;
    alreadyAnonymized?: boolean;
    fileDeletionFailed?: boolean;
  }> {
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
    if (cand.legalHold) {
      throw new ConflictError(
        'Candidate is under legal hold and cannot be erased or anonymized.',
        'LEGAL_HOLD_ACTIVE',
      );
    }
    if (cand.anonymizedAt) {
      return { anonymized: false, alreadyAnonymized: true };
    }

    // Delete resume file first and confirm it is gone before marking anonymized
    if (cand.resumeStorageKey) {
      const storage = getStorageProvider();
      try {
        await storage.delete(cand.resumeStorageKey);
        const stillExists = await storage.get(cand.resumeStorageKey);
        if (stillExists !== null) {
          await this.audit.logEvent({
            actorUserId: options.actor?.userId ?? null,
            actorEmail: options.actor?.email ?? null,
            action: 'candidate_anonymize_file_delete_failed',
            targetType: 'candidate',
            targetId: candidateId,
            tenantId,
            companyId,
            metadata: { candidateId, reason: 'file_still_present_after_delete' },
          });
          return { anonymized: false, fileDeletionFailed: true };
        }
      } catch {
        await this.audit.logEvent({
          actorUserId: options.actor?.userId ?? null,
          actorEmail: options.actor?.email ?? null,
          action: 'candidate_anonymize_file_delete_failed',
          targetType: 'candidate',
          targetId: candidateId,
          tenantId,
          companyId,
          metadata: { candidateId, reason: 'storage_delete_threw' },
        });
        return { anonymized: false, fileDeletionFailed: true };
      }
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(candidates)
        .set({
          firstName: 'Anonymized',
          lastName: 'Candidate',
          email: `anonymized+${candidateId}@redacted.local`,
          // NULL normalizedEmail avoids UNIQUE(company_id, normalized_email) collisions;
          // a returning applicant after anonymization is treated as a new candidate.
          normalizedEmail: null,
          phone: null,
          normalizedPhone: null,
          location: null,
          currentCompany: null,
          currentDesignation: null,
          resumeUrl: null,
          resumeFileName: null,
          resumeStorageKey: null,
          resumeMimeType: null,
          resumeSizeBytes: null,
          resumeUploadedAt: null,
          parsedResumeData: null,
          summary: null,
          referredBy: null,
          source: 'other',
          skills: [],
          tags: [],
          status: 'archived',
          anonymizedAt: now,
        })
        .where(eq(candidates.id, candidateId));

      await tx
        .update(candidateApplications)
        .set({
          matchReasons: null,
          rejectionReason: null,
          withdrawalReason: null,
          cooldownFlagReason: null,
        })
        .where(
          and(
            eq(candidateApplications.candidateId, candidateId),
            eq(candidateApplications.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentActivities)
        .set({
          actorName: 'Anonymized',
          title: 'Anonymized activity',
          content: '[Anonymized per retention policy]',
          metadata: null,
        })
        .where(
          and(
            eq(recruitmentActivities.candidateId, candidateId),
            eq(recruitmentActivities.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentInterviews)
        .set({
          feedbackNotes: null,
          rescheduleReason: null,
          cancellationReason: null,
          locationOrLink: null,
        })
        .where(
          and(
            eq(recruitmentInterviews.candidateId, candidateId),
            eq(recruitmentInterviews.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentOffers)
        .set({
          declinedReason: null,
          notes: null,
        })
        .where(
          and(
            eq(recruitmentOffers.candidateId, candidateId),
            eq(recruitmentOffers.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentAssessments)
        .set({
          submissionUrl: null,
          submissionNotes: null,
          evaluatorFeedback: null,
          criteriaScores: null,
        })
        .where(
          and(
            eq(recruitmentAssessments.candidateId, candidateId),
            eq(recruitmentAssessments.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentTalentPool)
        .set({
          fullName: 'Anonymized Candidate',
          email: `anonymized+${candidateId}@redacted.local`,
          phone: null,
          currentTitle: null,
          currentCompany: null,
          location: null,
          notes: null,
          engagementHistory: [],
          consentStatus: 'revoked',
        })
        .where(
          and(
            eq(recruitmentTalentPool.candidateId, candidateId),
            eq(recruitmentTalentPool.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentOnboardings)
        .set({
          notes: null,
          cancellationReason: null,
        })
        .where(
          and(
            eq(recruitmentOnboardings.candidateId, candidateId),
            eq(recruitmentOnboardings.companyId, companyId),
          ),
        );

      await tx
        .update(recruitmentStagedResumes)
        .set({
          fileName: 'anonymized',
          storageKey: '',
        })
        .where(
          and(
            eq(recruitmentStagedResumes.attachedCandidateId, candidateId),
            eq(recruitmentStagedResumes.companyId, companyId),
          ),
        );

      await this.audit.logEvent(
        {
          actorUserId: options.actor?.userId ?? null,
          actorEmail: options.actor?.email ?? null,
          action: 'candidate_pii_anonymized',
          targetType: 'candidate',
          targetId: candidateId,
          tenantId,
          companyId,
          // IDs only — never log PII values
          metadata: {
            candidateId,
            reason: options.reason,
          },
        },
        tx,
      );
    });

    return { anonymized: true };
  }

  async runRetentionSweep(
    options: {
      dryRun?: boolean;
      batchLimit?: number;
      tenantId?: string;
      companyId?: string;
      actor?: { userId?: string | null; email?: string | null };
    } = {},
  ): Promise<RetentionSweepResult> {
    const dryRun = options.dryRun ?? true;
    const batchLimit = Math.max(1, Math.min(500, options.batchLimit ?? 50));
    const db = getDb();

    let tmpFilesDeleted = 0;
    if (!dryRun) {
      const tmpRes = await resumeStorageService.sweepOrphanedTmpResumes();
      tmpFilesDeleted = tmpRes.deletedCount;
    }

    const whereConds = [isNull(candidates.anonymizedAt)];
    if (options.tenantId) whereConds.push(eq(candidates.tenantId, options.tenantId));
    if (options.companyId) whereConds.push(eq(candidates.companyId, options.companyId));

    const allCandidates = await db
      .select()
      .from(candidates)
      .where(and(...whereConds));

    let skippedLegalHold = 0;
    let skippedHiredOrActive = 0;
    let skippedWithinRetention = 0;
    const eligible: Array<{ id: string; tenantId: string; companyId: string }> = [];

    for (const cand of allCandidates) {
      if (!cand.companyId) continue;
      if (cand.legalHold) {
        skippedLegalHold++;
        continue;
      }

      const apps = await db
        .select({
          status: candidateApplications.status,
          updatedAt: candidateApplications.updatedAt,
        })
        .from(candidateApplications)
        .where(
          and(
            eq(candidateApplications.candidateId, cand.id),
            eq(candidateApplications.companyId, cand.companyId),
          ),
        );

      const hasHiredOrActive = apps.some((a) => a.status === 'hired' || a.status === 'active');
      if (hasHiredOrActive) {
        skippedHiredOrActive++;
        continue;
      }
      if (apps.length === 0 && cand.status !== 'archived') {
        skippedHiredOrActive++;
        continue;
      }

      const [settingsRow] = await db
        .select({ months: recruitmentSettings.talentPoolConsentMonths })
        .from(recruitmentSettings)
        .where(
          and(
            eq(recruitmentSettings.tenantId, cand.tenantId),
            eq(recruitmentSettings.companyId, cand.companyId),
          ),
        )
        .limit(1);
      const retentionMonths = settingsRow?.months ?? 12;

      const [actRow] = await db
        .select({ lastAct: max(recruitmentActivities.createdAt) })
        .from(recruitmentActivities)
        .where(eq(recruitmentActivities.candidateId, cand.id));

      const timestamps: number[] = [new Date(cand.updatedAt).getTime()];
      for (const a of apps) timestamps.push(new Date(a.updatedAt).getTime());
      if (actRow?.lastAct) timestamps.push(new Date(actRow.lastAct).getTime());

      const lastActivityMs = Math.max(...timestamps);
      const cutoff = new Date();
      cutoff.setMonth(cutoff.getMonth() - retentionMonths);

      if (lastActivityMs > cutoff.getTime()) {
        skippedWithinRetention++;
        continue;
      }

      eligible.push({ id: cand.id, tenantId: cand.tenantId, companyId: cand.companyId });
    }

    const batch = eligible.slice(0, batchLimit);
    const anonymizedCandidateIds: string[] = [];
    let failedFileDeletions = 0;

    if (!dryRun) {
      for (const item of batch) {
        const res = await this.anonymizeCandidate(item.tenantId, item.companyId, item.id, {
          reason: 'retention_sweep',
          actor: options.actor,
        });
        if (res.anonymized) {
          anonymizedCandidateIds.push(item.id);
        } else if (res.fileDeletionFailed) {
          failedFileDeletions++;
        }
      }

      await this.audit.logEvent({
        actorUserId: options.actor?.userId ?? null,
        actorEmail: options.actor?.email ?? null,
        action: 'recruitment_retention_sweep_completed',
        targetType: 'recruitment_retention',
        targetId: options.companyId ?? 'global',
        tenantId: options.tenantId ?? null,
        companyId: options.companyId ?? null,
        metadata: {
          eligibleCount: eligible.length,
          anonymizedCount: anonymizedCandidateIds.length,
          failedFileDeletions,
          skippedLegalHold,
          skippedHiredOrActive,
          skippedWithinRetention,
          anonymizedCandidateIds,
          tmpFilesDeleted,
        },
      });
    }

    return {
      dryRun,
      eligibleCount: eligible.length,
      anonymizedCount: anonymizedCandidateIds.length,
      failedFileDeletions,
      skippedLegalHold,
      skippedHiredOrActive,
      skippedWithinRetention,
      eligibleCandidateIds: batch.map((b) => b.id),
      anonymizedCandidateIds,
      tmpFilesDeleted,
    };
  }
}

export const candidateRetentionService = new CandidateRetentionService();

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const live = process.argv.includes('--live');
  candidateRetentionService
    .runRetentionSweep({ dryRun: !live })
    .then(async (res) => {
      console.log(JSON.stringify(res, null, 2));
      await closePool();
    })
    .catch(async (err) => {
      console.error(err);
      await closePool();
      process.exit(1);
    });
}
