import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../../../../app/errors/AppError.js';
import {
  RecruitmentExtendedService,
  recruitmentExtendedService,
} from '../service/recruitmentExtended.service.js';
import type { RecruitmentActorContext } from '../types/recruitment.types.js';

function getActor(req: Request): RecruitmentActorContext {
  return {
    userId: req.user?.id ?? null,
    email: req.user?.email ?? null,
    name: req.user?.email ? req.user.email.split('@')[0] : 'System User',
  };
}

function getCompanyContext(req: Request) {
  const ctx = req.companyContext;
  if (!ctx || !ctx.tenantId || !ctx.companyId) {
    throw new AppError('Company context not resolved', 400, 'CONTEXT_MISSING');
  }
  return ctx;
}

function requireParam(req: Request, name: string): string {
  const val = req.params[name];
  if (!val || typeof val !== 'string') {
    throw new AppError(`Missing route parameter: ${name}`, 400, 'BAD_REQUEST');
  }
  return val;
}

export class RecruitmentExtendedController {
  constructor(private readonly service: RecruitmentExtendedService = recruitmentExtendedService) {}

  // ---------------------------------------------------------------------------
  // Offers
  // ---------------------------------------------------------------------------

  listOffers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const items = await this.service.listOffers(
        ctx.tenantId,
        ctx.companyId,
        req.query as Record<string, unknown>,
      );
      res.json({ data: items });
    } catch (err) {
      next(err);
    }
  };

  getOfferById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.getOfferById(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  createOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.createOffer(
        ctx.tenantId,
        ctx.companyId,
        req.body,
        getActor(req),
      );
      res.status(201).json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  approveOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.approveOffer(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  submitOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.submitOfferForApproval(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  sendOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.sendOffer(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  acceptOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.acceptOffer(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  declineOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.declineOffer(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Assessments
  // ---------------------------------------------------------------------------

  listAssessments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const items = await this.service.listAssessments(
        ctx.tenantId,
        ctx.companyId,
        req.query as Record<string, unknown>,
      );
      res.json({ data: items });
    } catch (err) {
      next(err);
    }
  };

  getAssessmentById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.getAssessmentById(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  assignAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.assignAssessment(
        ctx.tenantId,
        ctx.companyId,
        req.body,
        getActor(req),
      );
      res.status(201).json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  submitAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.submitAssessment(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  gradeAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.gradeAssessment(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Talent Pool
  // ---------------------------------------------------------------------------

  listTalentPool = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const items = await this.service.listTalentPool(
        ctx.tenantId,
        ctx.companyId,
        req.query as Record<string, unknown>,
      );
      res.json({ data: items });
    } catch (err) {
      next(err);
    }
  };

  getTalentPoolById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.getTalentPoolById(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  createTalentProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.createTalentProfile(
        ctx.tenantId,
        ctx.companyId,
        req.body,
        getActor(req),
      );
      res.status(201).json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  reEngageTalent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.reEngageTalent(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  addTouchpoint = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.addTouchpoint(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  updateConsent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const item = await this.service.updateConsent(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data: item });
    } catch (err) {
      next(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Overview & Reports
  // ---------------------------------------------------------------------------

  getOverview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const data = await this.service.getOverview(ctx.tenantId, ctx.companyId, {
        departmentId:
          typeof req.query.departmentId === 'string' && req.query.departmentId
            ? req.query.departmentId
            : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      });
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  getReports = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const data = await this.service.getReports(ctx.tenantId, ctx.companyId);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Recruitment Settings & Stage Configuration
  // ---------------------------------------------------------------------------

  getSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const data = await this.service.getSettings(ctx.tenantId, ctx.companyId);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  updateSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const data = await this.service.updateSettings(
        ctx.tenantId,
        ctx.companyId,
        req.body,
        getActor(req),
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  updateStage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = getCompanyContext(req);
      const data = await this.service.updateStage(
        ctx.tenantId,
        ctx.companyId,
        requireParam(req, 'id'),
        req.body,
        getActor(req),
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };
}
