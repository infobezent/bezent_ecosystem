import type { Request, Response, NextFunction } from 'express';
import { EssService } from '../service/ess.service.js';
import { requireRecordId } from '../shared/essRecordId.js';

/** ESS shell endpoints: /dashboard, /tasks*, /notifications*, /payslips. */
export class EssController {
  constructor(private readonly service: EssService = new EssService()) {}

  getDashboard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getDashboardData(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getTasks = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getTasksWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  updateTaskStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateTaskStatus(
        req.employeeContext!,
        requireRecordId(req),
        req.body?.status,
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getNotifications = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getNotificationsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  markNotificationRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markNotificationRead(
        req.employeeContext!,
        requireRecordId(req),
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  markAllNotificationsRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markAllNotificationsRead(req.employeeContext!);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getPayslips = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = this.service.getPayslipsStatus(req.employeeContext!);
      res.status(200).json({ data: status });
    } catch (err) {
      next(err);
    }
  };
}

export const essController = new EssController();
