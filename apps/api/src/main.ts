import { createApp } from './app/server/createApp.js';
import { assertProductionAuthConfig, env } from './app/config/env.js';
import { assertProductionMalwareScannerConfigured } from './platform/data/files/malwareScanner.js';
import {
  startRateLimitBucketCleanup,
  stopRateLimitBucketCleanup,
  warnIfMemoryRateLimiterInProduction,
} from './platform/security/publicRateLimiter.js';
import { assertProductionCaptchaConfigured } from './platform/security/captchaVerifier.js';
import { closePool, ensureDatabaseConnected, isDatabaseConfigured } from './db/connection.js';
import { backgroundWorkerRunner } from './platform/workers/backgroundWorker.runner.js';
import { attendanceAutoLockService } from './applications/hrms/attendance/service/attendanceAutoLock.service.js';
import { attendanceCompOffExpiryService } from './applications/hrms/attendance/service/attendanceCompOffExpiry.service.js';
import { attendanceMissingPunchDetectorService } from './applications/hrms/attendance/service/attendanceMissingPunchDetector.service.js';
import { shiftScheduleSweepService } from './applications/hrms/shifts/service/shiftScheduleSweep.service.js';
import { leavePolicyLifecycleService } from './applications/hrms/leave/service/leavePolicyLifecycle.service.js';
import { leaveJobsService } from './applications/hrms/leave/service/leaveJobs.service.js';
import { syncAllUnlinkedEmployees } from './applications/hrms/employees/service/employeeUserBridge.service.js';
import { resumeParseWorkerService } from './applications/hrms/recruitment/service/resumeParseWorker.service.js';
import { candidateRetentionService } from './applications/hrms/recruitment/service/candidateRetention.service.js';
import { backfillLegacyCandidates } from './applications/hrms/recruitment/service/backfillLegacyCandidates.js';
import { backfillCompanySlugs } from './applications/hrms/recruitment/service/backfillCompanySlugs.js';
import { hiringRemindersService } from './applications/hrms/recruitment/service/hiringReminders.service.js';
import { LocalStorageProvider, setStorageProvider } from './platform/data/files/fileStorage.js';

assertProductionAuthConfig();
assertProductionMalwareScannerConfigured();
assertProductionCaptchaConfigured();
warnIfMemoryRateLimiterInProduction();

async function startServer(): Promise<void> {
  if (!process.env.STORAGE_PROVIDER && env.nodeEnv === 'development') {
    setStorageProvider(new LocalStorageProvider());
    console.log('[storage] Using local storage provider (./uploads) for development');
  }
  if (isDatabaseConfigured) {
    const { ok, diagnostic } = await ensureDatabaseConnected();
    if (!ok) {
      console.error(`[db] MySQL connection failed:\n${diagnostic}`);
      console.error('[api] Aborting startup: mandatory database is unavailable.');
      process.exit(1);
    }
    console.log('[db] MySQL connected');
    backgroundWorkerRunner.start();
    console.log('[workers] Background worker runner started');
    attendanceAutoLockService.start();
    console.log('[workers] Attendance auto-lock sweep started');
    attendanceCompOffExpiryService.start();
    console.log('[workers] Attendance comp-off expiry auto-lapse daemon started');
    attendanceMissingPunchDetectorService.start();
    console.log('[workers] Attendance missing punch detector sweeper started');
    shiftScheduleSweepService.start();
    console.log('[workers] Shift working hours sweep started');
    leavePolicyLifecycleService.start();
    console.log('[workers] Leave policy lifecycle sweep started');
    leaveJobsService.start();
    console.log('[workers] Leave approval SLA and balance sweeps started');
    resumeParseWorkerService.start();
    console.log('[workers] Recruitment resume parse worker started');
    candidateRetentionService.start();
    console.log('[workers] Recruitment candidate retention sweep scheduler started');
    startRateLimitBucketCleanup();
    console.log('[workers] Public rate-limit bucket cleanup scheduled');
    hiringRemindersService.start();
    console.log('[workers] Hiring reminders scheduled');
    try {
      const syncedCount = await syncAllUnlinkedEmployees();
      if (syncedCount > 0) {
        console.log(
          `[auth] Provisioned ${syncedCount} unlinked employee user accounts for ESS access`,
        );
      }
    } catch (err) {
      console.warn('[auth] Employee user sync on startup skipped/failed:', err);
    }
    // Candidate reads are company scoped; legacy rows without a company would be
    // invisible until they are assigned one. Logs counts only, never candidate data.
    try {
      const res = await backfillLegacyCandidates({ dryRun: false });
      if (res.updatedCount > 0 || res.unresolvable.length > 0 || res.duplicates.length > 0) {
        console.log(
          `[recruitment] Legacy candidate backfill: updated=${res.updatedCount} unresolvable=${res.unresolvable.length} duplicateGroups=${res.duplicates.length}`,
        );
      }
    } catch (err) {
      // Query errors carry bound parameters (emails); log the error class only.
      const code = (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
      console.warn(
        `[recruitment] Legacy candidate backfill on startup failed (${code ?? 'unknown'})`,
      );
    }
    // Public careers URLs are keyed by company slug; give companies without one a slug.
    try {
      const slugs = await backfillCompanySlugs({ dryRun: false });
      if (slugs.updated > 0) {
        console.log(`[recruitment] Assigned careers slugs to ${slugs.updated} companies`);
      }
    } catch (err) {
      const code = (err as { code?: string; name?: string } | null)?.code ?? (err as Error)?.name;
      console.warn(`[recruitment] Company slug backfill on startup failed (${code ?? 'unknown'})`);
    }
  }

  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[bezent-api] listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[bezent-api] received ${signal}, shutting down gracefully...`);
    backgroundWorkerRunner.stop();
    attendanceAutoLockService.stop();
    attendanceCompOffExpiryService.stop();
    attendanceMissingPunchDetectorService.stop();
    shiftScheduleSweepService.stop();
    leavePolicyLifecycleService.stop();
    leaveJobsService.stop();
    resumeParseWorkerService.stop();
    candidateRetentionService.stop();
    stopRateLimitBucketCleanup();
    hiringRemindersService.stop();
    server.close(async () => {
      await closePool();
      console.log('[bezent-api] shutdown complete');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    console.error('[bezent-api] Unhandled Rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[bezent-api] Uncaught Exception:', err);
  });
}

void startServer();
