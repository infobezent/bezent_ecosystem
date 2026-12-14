import { Router } from 'express';
import { essController } from '../controller/ess.controller.js';
import { essProfileRouter } from '../../employees/routes/essProfile.routes.js';
import { essAttendanceRouter } from '../../attendance/routes/essAttendance.routes.js';
import { essLeaveRouter } from '../../leave/routes/essLeave.routes.js';
import { essTimesheetsRouter } from '../../attendance/routes/essTimesheets.routes.js';
import {
  requirePlatformAuth,
  requireEssAuth,
} from '../../../../platform/auth/middleware/auth.middleware.js';

/**
 * Employee Self-Service API, mounted at /api/v1/ess.
 *
 * The ESS shell (this folder) owns authentication, the dashboard, tasks,
 * notifications and payslips. Every other self-service endpoint is served by
 * its HRMS module's own router, mounted here so its URL stays under /api/v1/ess:
 *   - Workforce (employees/routes/essProfile.routes.ts): /profile*, /career-history,
 *     /documents*, /requests*
 *   - Attendance (attendance/routes/essAttendance.routes.ts): /attendance*
 *   - Timesheets (attendance/routes/essTimesheets.routes.ts): /timesheets*
 *   - Leave (leave/routes/essLeave.routes.ts): /leave*
 * Module routers add no router-level middleware: authentication runs once, here.
 */
export const essRouter = Router();

// Enforce platform authentication and employee identity resolution across all ESS routes
essRouter.use(requirePlatformAuth);
essRouter.use(requireEssAuth);

// 1. Dashboard
essRouter.get('/dashboard', essController.getDashboard);

// 2-7. Module self-service endpoints (profile, attendance, leave, timesheets, documents, requests)
essRouter.use(essProfileRouter);
essRouter.use(essAttendanceRouter);
essRouter.use(essLeaveRouter);
essRouter.use(essTimesheetsRouter);

// 8. Tasks
essRouter.get('/tasks', essController.getTasks);
essRouter.patch('/tasks/:id/status', essController.updateTaskStatus);

// 9. Notifications
essRouter.get('/notifications', essController.getNotifications);
essRouter.patch('/notifications/:id/read', essController.markNotificationRead);
essRouter.post('/notifications/read-all', essController.markAllNotificationsRead);

// 10. Payslips (Conditional / Status)
essRouter.get('/payslips', essController.getPayslips);
