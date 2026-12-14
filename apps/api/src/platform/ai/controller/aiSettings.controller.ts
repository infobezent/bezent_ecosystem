import type { Request, Response, NextFunction } from 'express';
import { aiSettingsService, AiSettingsService } from '../service/aiSettings.service.js';

export class AiSettingsController {
  constructor(private readonly service: AiSettingsService = aiSettingsService) {}

  getSettings = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.companyContext!;
      const data = await this.service.getSettings(ctx.tenantId, ctx.companyId);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  updateSettings = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.companyContext!;
      const data = await this.service.updateSettings(
        ctx.tenantId,
        ctx.companyId,
        req.user?.id,
        req.user?.email,
        req.body,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const aiSettingsController = new AiSettingsController();
