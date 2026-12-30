import { leaveCalendarFeedRouter } from '../../applications/hrms/leave/routes/leaveCalendarFeed.routes.js';
import crypto from 'node:crypto';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { healthRouter } from './health.route.js';
import { notFoundHandler } from '../middleware/notFound.js';
import { errorHandler } from '../errors/errorHandler.js';
import { organizationCompatibilityRouter } from '../../applications/hrms/routes/organizationCompatibility.routes.js';
import { workforceRouter } from '../../applications/hrms/workforce/routes/workforce.routes.js';
import { workforceSettingsRouter } from '../../applications/hrms/workforce/routes/workforceSettings.routes.js';
import { onboardingRouter } from '../../applications/hrms/onboarding/routes/onboarding.route.js';
import { onboardingSettingsRouter } from '../../applications/hrms/settings/onboarding/routes/settings.route.js';
import { employeeRouter } from '../../applications/hrms/employees/routes/employee.route.js';
import { employeeImportRouter } from '../../applications/hrms/employees/import/routes/employeeImport.routes.js';
import { employeeActionRouter } from '../../applications/hrms/employee-administration/routes/employeeAction.route.js';
import { employeeDocumentRouter } from '../../applications/hrms/documents/routes/employeeDocument.route.js';
import { attendanceRouter } from '../../applications/hrms/attendance/routes/attendance.routes.js';
import { formsRouter } from '../../applications/hrms/settings/forms/routes/forms.route.js';
import { milestoneRouter } from '../../applications/hrms/milestones/routes/milestone.routes.js';
import { leaveSettingsRouter } from '../../applications/hrms/leave/routes/leaveGeneralSettings.routes.js';
import { leaveTypesRouter } from '../../applications/hrms/leave/routes/leaveTypes.routes.js';
import { leavePoliciesRouter } from '../../applications/hrms/leave/routes/leavePolicies.routes.js';
import { leaveAdminRouter } from '../../applications/hrms/leave/routes/leaveAdmin.routes.js';
import { leaveHolidaysRouter } from '../../applications/hrms/leave/routes/leaveHolidays.routes.js';
import { leaveOperationsRouter } from '../../applications/hrms/leave/routes/leaveOperations.routes.js';
import { recruitmentRouter } from '../../applications/hrms/recruitment/routes/recruitment.routes.js';
import { publicCareersRouter } from '../../applications/hrms/recruitment/routes/publicCareers.routes.js';
import { shiftRouter } from '../../applications/hrms/shifts/routes/shift.routes.js';
import { platformRouter } from '../../platform/routes.js';
import { registerMediaAccessRule } from '../../platform/data/files/mediaAccessRules.js';
import { hrmsSetupCatalog } from '../../applications/hrms/settings/policy-setup/hrmsSetupCatalog.js';
import { registerAiRecord } from '../../platform/ai/records/aiRecords.js';
import { registerSetupCatalog } from '../../platform/ai/setup/aiSetup.js';
import { createLeaveBalanceAiRecord } from '../../applications/hrms/leave/service/leaveAiRecord.js';
import { leaveAttachmentAccessRule } from '../../applications/hrms/leave/service/leaveAttachmentAccess.js';
import { employeeDocumentAttachmentAccessRule } from '../../applications/hrms/documents/service/employeeDocumentAttachmentAccess.js';
import { companyAdminRouter } from '../../platform/company-admin/routes/companyAdmin.routes.js';
import { tenantAdminRouter } from '../../administration/tenant-admin/routes/tenantAdmin.routes.js';
import { essRouter } from '../../applications/hrms/ess/routes/ess.routes.js';
import { requirePlatformAuth } from '../../platform/auth/middleware/auth.middleware.js';
import { requireApplicationAccess } from '../../platform/access/middleware/access.middleware.js';

import { env } from '../config/env.js';

export interface AppOptions {
  trustProxy?: boolean | number | string;
}

/**
 * Builds the Express application. Kept separate from `main.ts` so it can be
 * imported directly in tests without binding a port.
 *
 * Module routers (e.g. HRMS) and Platform capabilities are mounted under /api/v1.
 */
export function createApp(options?: AppOptions): Express {
  const app = express();

  // Narrow proxy trust configuration (defaults to false / fail-closed)
  const trustProxyConfig = options?.trustProxy !== undefined ? options.trustProxy : env.trustProxy;
  app.set('trust proxy', trustProxyConfig);

  const allowedOrigins = new Set<string>(
    [
      env.webAppUrl ? env.webAppUrl.replace(/\/+$/, '') : '',
      ...(env.nodeEnv !== 'production'
        ? [
            'http://localhost:5173',
            'http://localhost:3000',
            'http://127.0.0.1:5173',
            'http://127.0.0.1:3000',
          ]
        : []),
    ].filter(Boolean),
  );

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        if (
          env.nodeEnv !== 'production' &&
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        callback(null, false);
      },
      // Required for the HttpOnly session cookie (ADR-018) to travel on
      // cross-origin requests (e.g. bezent-uat-web <-> bezent-uat-api).
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Company-Id',
        'X-Tenant-Id',
        'X-File-Name',
        'X-Request-Id',
        'Accept',
        'Idempotency-Key',
      ],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );
  // The public careers router mounts its own, smaller body limit; the global parsers
  // must not read those bodies first, or the 10mb limit would apply to the public API.
  const PUBLIC_CAREERS_PREFIX = '/api/v1/public/careers';
  const jsonBody = express.json({ limit: '10mb' });
  const rawBody = express.raw({ type: ['image/*', 'application/octet-stream'], limit: '10mb' });
  app.use((req, res, next) =>
    req.path.startsWith(PUBLIC_CAREERS_PREFIX) ? next() : jsonBody(req, res, next),
  );
  app.use((req, res, next) =>
    req.path.startsWith(PUBLIC_CAREERS_PREFIX) ? next() : rawBody(req, res, next),
  );

  // Request correlation ID + structured request logging
  app.use((req, res, next) => {
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim().slice(0, 128)
        : crypto.randomUUID();
    res.setHeader('X-Request-Id', requestId);

    if (env.nodeEnv !== 'test') {
      const startTime = process.hrtime.bigint();
      res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
        console.log(
          JSON.stringify({
            level: 'info',
            type: 'http_request',
            requestId,
            method: req.method,
            path: req.originalUrl,
            statusCode: res.statusCode,
            durationMs: Math.round(durationMs * 100) / 100,
          }),
        );
      });
    }

    next();
  });

  // Platform & Domain routers under /api/v1
  app.use('/api/v1', healthRouter);
  app.use(
    '/api/v1/public/careers',
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) return callback(null, true);
        if (
          env.nodeEnv !== 'production' &&
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: false,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Session-Nonce', 'X-Request-Id', 'Accept'],
    }),
    express.json({ limit: '8mb' }),
    publicCareersRouter,
  );
  app.use('/api/v1/public/leave-calendar', leaveCalendarFeedRouter);
  registerAiRecord(createLeaveBalanceAiRecord());
  registerSetupCatalog('hrms', hrmsSetupCatalog);
  registerMediaAccessRule(leaveAttachmentAccessRule);
  registerMediaAccessRule(employeeDocumentAttachmentAccessRule);
  app.use('/api/v1/platform', platformRouter);
  app.use('/api/v1/company-admin', companyAdminRouter);
  app.use('/api/v1/tenant-admin', tenantAdminRouter);
  app.use('/api/v1/ess', essRouter);

  // HRMS administrative API (ADR-017 / ADR-018): every request needs a valid
  // session, a server-verified company (X-Company-Id is only a claim), an
  // HRMS entitlement and the HRMS workspace; routes add their own permission.
  // req.companyContext is the ONLY tenant/company source for HRMS controllers.
  app.use('/api/v1/hrms', requirePlatformAuth, requireApplicationAccess('hrms', 'hrms'));

  app.use('/api/v1', workforceRouter);
  app.use('/api/v1', workforceSettingsRouter);
  app.use('/api/v1', organizationCompatibilityRouter);
  app.use('/api/v1', onboardingRouter);
  app.use('/api/v1', onboardingSettingsRouter);
  app.use('/api/v1', employeeRouter);
  app.use('/api/v1', employeeImportRouter);
  app.use('/api/v1', employeeActionRouter);
  app.use('/api/v1', employeeDocumentRouter);
  app.use('/api/v1', attendanceRouter);
  app.use('/api/v1', formsRouter);
  app.use('/api/v1', milestoneRouter);
  app.use('/api/v1', leaveSettingsRouter);
  app.use('/api/v1', leaveTypesRouter);
  app.use('/api/v1', leavePoliciesRouter);
  app.use('/api/v1', leaveAdminRouter);
  app.use('/api/v1', leaveHolidaysRouter);
  app.use('/api/v1', leaveOperationsRouter);
  app.use('/api/v1', recruitmentRouter);
  app.use('/api/v1', shiftRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
