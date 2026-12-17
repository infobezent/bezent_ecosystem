import { Router } from 'express';
import { essAttendanceController } from '../controller/essAttendance.controller.js';
import { essCompOffController } from '../controller/essCompOff.controller.js';
import {
  createSlidingWindowRateLimiter,
  getSafeClientIp,
} from '../../../../platform/auth/middleware/rateLimiter.middleware.js';

export const essPunchRateLimiter = createSlidingWindowRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  message: 'Too many attendance punch requests. Please wait a moment and try again.',
  code: 'PUNCH_RATE_LIMIT_EXCEEDED',
  keyGenerator: (req) => `ess_punch:${req.user?.id || getSafeClientIp(req)}`,
});

/**
 * Attendance self-service endpoints, served at /api/v1/ess/attendance*.
 * Mounted by the ESS router (hrms/ess/routes/ess.routes.ts), which runs
 * requirePlatformAuth and requireEssAuth first and sets req.employeeContext.
 */
export const essAttendanceRouter = Router();

essAttendanceRouter.get('/attendance', essAttendanceController.getAttendance);
essAttendanceRouter.post(
  '/attendance/check-in',
  essPunchRateLimiter,
  essAttendanceController.checkIn,
);
essAttendanceRouter.post(
  '/attendance/check-out',
  essPunchRateLimiter,
  essAttendanceController.checkOut,
);
essAttendanceRouter.post(
  '/attendance/break-start',
  essPunchRateLimiter,
  essAttendanceController.startBreak,
);
essAttendanceRouter.post(
  '/attendance/break-end',
  essPunchRateLimiter,
  essAttendanceController.endBreak,
);
essAttendanceRouter.post('/attendance/regularize', essAttendanceController.regularizeAttendance);
essAttendanceRouter.get(
  '/attendance/regularizations',
  essAttendanceController.getAttendanceRegularizations,
);

// Comp-off self-service: my claims, and the claims waiting on me as a manager.
essAttendanceRouter.get('/attendance/comp-off', essCompOffController.list);
essAttendanceRouter.get('/attendance/comp-off/eligibility', essCompOffController.eligibility);
essAttendanceRouter.get('/attendance/comp-off/approvals', essCompOffController.approvals);
essAttendanceRouter.post('/attendance/comp-off', essCompOffController.submit);
essAttendanceRouter.post('/attendance/comp-off/:id/withdraw', essCompOffController.withdraw);
essAttendanceRouter.post('/attendance/comp-off/:id/decision', essCompOffController.decide);

// On-Duty self-service: configured OD types and request submission.
essAttendanceRouter.get('/attendance/on-duty/types', essAttendanceController.getOnDutyTypes);
essAttendanceRouter.post('/attendance/on-duty', essAttendanceController.submitOnDuty);
