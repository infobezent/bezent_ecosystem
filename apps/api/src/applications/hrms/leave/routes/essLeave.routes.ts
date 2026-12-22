import { Router } from 'express';
import { essLeaveController } from '../controller/essLeave.controller.js';

/**
 * Leave self-service endpoints, served at /api/v1/ess/leave*.
 * Mounted by the ESS router (hrms/ess/routes/ess.routes.ts), which runs
 * requirePlatformAuth and requireEssAuth first and sets req.employeeContext.
 */
export const essLeaveRouter = Router();

essLeaveRouter.get('/leave', essLeaveController.getLeaveWorkspace);
essLeaveRouter.get('/leave/forecast', essLeaveController.getForecast);
essLeaveRouter.get('/leave/calendar-subscription', essLeaveController.getCalendarSubscription);
essLeaveRouter.get('/leave/delegations', essLeaveController.listDelegations);
essLeaveRouter.get('/leave/delegations/colleagues', essLeaveController.listDelegationColleagues);
essLeaveRouter.post('/leave/delegations', essLeaveController.createDelegation);
essLeaveRouter.post('/leave/delegations/:id/revoke', essLeaveController.revokeDelegation);
essLeaveRouter.get('/leave/team-calendar', essLeaveController.getTeamCalendar);
essLeaveRouter.get('/leave/transactions', essLeaveController.getLeaveTransactions);
essLeaveRouter.post('/leave/preview', essLeaveController.previewLeave);
essLeaveRouter.post('/leave/apply', essLeaveController.applyLeave);
essLeaveRouter.post('/leave/:id/cancel', essLeaveController.cancelLeave);
essLeaveRouter.get('/leave/approvals', essLeaveController.getLeaveApprovals);
essLeaveRouter.post('/leave/approvals/:approvalId/approve', essLeaveController.approveLeave);
essLeaveRouter.post('/leave/approvals/:approvalId/reject', essLeaveController.rejectLeave);
