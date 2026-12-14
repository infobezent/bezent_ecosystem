import { Router } from 'express';
import { essTimesheetsController } from '../controller/essTimesheets.controller.js';

/**
 * Timesheet self-service endpoints, served at /api/v1/ess/timesheets*.
 * Mounted by the ESS router (hrms/ess/routes/ess.routes.ts), which runs
 * requirePlatformAuth and requireEssAuth first and sets req.employeeContext.
 */
export const essTimesheetsRouter = Router();

essTimesheetsRouter.get('/timesheets', essTimesheetsController.getTimesheets);
essTimesheetsRouter.post('/timesheets/log', essTimesheetsController.logTimesheet);
essTimesheetsRouter.patch('/timesheets/:id', essTimesheetsController.updateTimesheet);
essTimesheetsRouter.delete('/timesheets/:id', essTimesheetsController.deleteTimesheet);
essTimesheetsRouter.post('/timesheets/submit', essTimesheetsController.submitTimesheets);
