import type { Request, Response, NextFunction } from 'express';
import { EssLeaveService } from '../service/essLeave.service.js';
import { leaveForecastService } from '../service/leaveForecast.service.js';
import { leaveCalendarFeedService } from '../service/leaveCalendarFeed.service.js';
import { leaveDelegationsService } from '../service/leaveDelegations.service.js';
import { requireRecordId } from '../../ess/shared/essRecordId.js';

/** ESS endpoints of the Leave module: /leave*. */
export class EssLeaveController {
  constructor(private readonly service: EssLeaveService = new EssLeaveService()) {}

  getLeaveWorkspace = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getForecast = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await leaveForecastService.forecast(req.employeeContext!, req.query.date);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getCalendarSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = leaveCalendarFeedService.tokenFor(req.employeeContext!);
      res.status(200).json({ data: { path: `/public/leave-calendar/${token}.ics` } });
    } catch (err) {
      next(err);
    }
  };

  listDelegations = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await leaveDelegationsService.list(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  listDelegationColleagues = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await leaveDelegationsService.colleagues(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  createDelegation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await leaveDelegationsService.create(req.employeeContext!, req.body ?? {});
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  };

  revokeDelegation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await leaveDelegationsService.revoke(req.employeeContext!, requireRecordId(req));
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getTeamCalendar = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getTeamCalendar(
        req.employeeContext!,
        req.query,
        req.user?.id,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getLeaveTransactions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveTransactions(req.employeeContext!, req.query);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  previewLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.previewLeave(req.employeeContext!, req.body, req.user?.id);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  applyLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = await this.service.applyLeave(req.employeeContext!, req.body, req.user?.id);
      res.status(201).json({ data: request });
    } catch (err) {
      next(err);
    }
  };

  getLeaveApprovals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveApprovals(req.employeeContext!, req.user?.id);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  approveLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.decideLeaveApproval(
        req.employeeContext!,
        req.user?.id,
        String(req.params.approvalId),
        'approved',
        req.body?.comment,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  rejectLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.decideLeaveApproval(
        req.employeeContext!,
        req.user?.id,
        String(req.params.approvalId),
        'rejected',
        req.body?.comment,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  cancelLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.cancelLeave(
        req.employeeContext!,
        requireRecordId(req),
        req.user?.id,
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const essLeaveController = new EssLeaveController();
