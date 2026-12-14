import type { Request, Response, NextFunction } from 'express';
import { EssTimesheetsService } from '../service/essTimesheets.service.js';
import { requireRecordId } from '../../ess/shared/essRecordId.js';

/** ESS timesheet endpoints: /timesheets*. */
export class EssTimesheetsController {
  constructor(private readonly service: EssTimesheetsService = new EssTimesheetsService()) {}

  getTimesheets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getTimesheetsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  logTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entry = await this.service.logTimesheet(req.employeeContext!, req.body);
      res.status(201).json({ data: entry });
    } catch (err) {
      next(err);
    }
  };

  submitTimesheets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.submitTimesheets(req.employeeContext!, req.body?.ids);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  updateTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entry = await this.service.updateTimesheet(
        req.employeeContext!,
        requireRecordId(req),
        req.body,
      );
      res.status(200).json({ data: entry });
    } catch (err) {
      next(err);
    }
  };

  deleteTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.deleteTimesheet(req.employeeContext!, requireRecordId(req));
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const essTimesheetsController = new EssTimesheetsController();
