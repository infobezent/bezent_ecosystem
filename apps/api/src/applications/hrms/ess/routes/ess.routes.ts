import { Router } from 'express';
import { essController } from '../controller/ess.controller.js';
import {
  requirePlatformAuth,
  requireEssAuth,
} from '../../../../platform/auth/middleware/auth.middleware.js';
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

export const essRouter = Router();

// Enforce platform authentication and employee identity resolution across all ESS routes
essRouter.use(requirePlatformAuth);
essRouter.use(requireEssAuth);

// 1. Dashboard
essRouter.get('/dashboard', essController.getDashboard);

// 2. Profile & Profile Change Requests
essRouter.get('/profile', essController.getProfile);
essRouter.get('/career-history', essController.getCareerHistory);
essRouter.put('/profile/personal', essController.updateContactDetails);
essRouter.put('/profile/emergency-contacts', essController.updateEmergencyContacts);
essRouter.put('/profile/family-members', essController.updateFamilyMembers);
essRouter.get('/profile/change-requests', essController.getProfileChangeRequests);
essRouter.post('/profile/change-requests', essController.createProfileChangeRequest);

// 3. Attendance
essRouter.get('/attendance', essController.getAttendance);
essRouter.post('/attendance/check-in', essPunchRateLimiter, essController.checkIn);
essRouter.post('/attendance/check-out', essPunchRateLimiter, essController.checkOut);
essRouter.post('/attendance/break-start', essPunchRateLimiter, essController.startBreak);
essRouter.post('/attendance/break-end', essPunchRateLimiter, essController.endBreak);
essRouter.post('/attendance/regularize', essController.regularizeAttendance);
essRouter.get('/attendance/regularizations', essController.getAttendanceRegularizations);

// 4. Leave
essRouter.get('/leave', essController.getLeaveWorkspace);
essRouter.get('/leave/transactions', essController.getLeaveTransactions);
essRouter.post('/leave/preview', essController.previewLeave);
essRouter.post('/leave/apply', essController.applyLeave);
essRouter.post('/leave/:id/cancel', essController.cancelLeave);
essRouter.get('/leave/approvals', essController.getLeaveApprovals);
essRouter.post('/leave/approvals/:approvalId/approve', essController.approveLeave);
essRouter.post('/leave/approvals/:approvalId/reject', essController.rejectLeave);

// 5. Timesheets
essRouter.get('/timesheets', essController.getTimesheets);
essRouter.post('/timesheets/log', essController.logTimesheet);
essRouter.patch('/timesheets/:id', essController.updateTimesheet);
essRouter.delete('/timesheets/:id', essController.deleteTimesheet);
essRouter.post('/timesheets/submit', essController.submitTimesheets);

// 6. Documents
essRouter.get('/documents', essController.getDocuments);
essRouter.post('/documents/upload', essController.submitDocument);

// 7. Requests (Unified Ledger)
essRouter.get('/requests', essController.getRequests);
essRouter.post('/requests', essController.createRequest);
essRouter.post('/requests/:id/cancel', essController.cancelRequest);

// 8. Tasks
essRouter.get('/tasks', essController.getTasks);
essRouter.patch('/tasks/:id/status', essController.updateTaskStatus);

// 9. Notifications
essRouter.get('/notifications', essController.getNotifications);
essRouter.patch('/notifications/:id/read', essController.markNotificationRead);
essRouter.post('/notifications/read-all', essController.markAllNotificationsRead);

// 10. Payslips (Conditional / Status)
essRouter.get('/payslips', essController.getPayslips);
