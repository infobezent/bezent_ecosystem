import type { Request, Response, NextFunction } from 'express';
import { essCompOffService, type EssCompOffService } from '../service/essCompOff.service.js';

/** ESS comp-off endpoints: /attendance/comp-off*. */
export class EssCompOffController {
  constructor(private readonly service: EssCompOffService = essCompOffService) {}

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ data: await this.service.listMine(req.employeeContext!) });
    } catch (err) {
      next(err);
    }
  };

  eligibility = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workDate = typeof req.query.workDate === 'string' ? req.query.workDate : '';
      res
        .status(200)
        .json({ data: await this.service.checkEligibility(req.employeeContext!, workDate) });
    } catch (err) {
      next(err);
    }
  };

  submit = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.submit(req.employeeContext!, req.body, req.user?.id ?? '');
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  };

  withdraw = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.withdraw(
        req.employeeContext!,
        req.params.id as string,
        req.body?.reason,
        req.user?.id ?? '',
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  approvals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.approvals(req.employeeContext!, req.user?.id ?? '');
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  decide = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.decide(
        req.employeeContext!,
        req.params.id as string,
        req.body ?? {},
        req.user?.id ?? '',
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const essCompOffController = new EssCompOffController();
