import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../../../../app/errors/AppError.js';
import { getRateLimitStore } from '../../../../platform/security/publicRateLimiter.js';
import {
  PUBLIC_CAREERS_RATE_LIMITS,
  publicCareersService,
} from '../service/publicCareers.service.js';

function getClientIp(req: Request): string {
  // Relies on Express `trust proxy` configuration in createApp.ts (fail-closed by default)
  return req.ip || req.socket.remoteAddress || 'unknown';
}

async function enforceIpLimit(
  req: Request,
  scope: string,
  rule: { windowMs: number; maxRequests: number },
): Promise<string> {
  const ip = getClientIp(req);
  const res = await getRateLimitStore().consume(`${scope}:${ip}`, rule);
  if (!res.allowed) {
    throw new AppError('Too many requests. Please try again later.', 429, 'RATE_LIMIT_EXCEEDED');
  }
  return ip;
}

export class PublicCareersController {
  listJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await enforceIpLimit(req, 'pub:jobs', PUBLIC_CAREERS_RATE_LIMITS.jobsListingPerIp);
      const companySlug = String(req.params.companySlug ?? '');
      const data = await publicCareersService.listPublicJobs(companySlug);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  getJobById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await enforceIpLimit(req, 'pub:jobs', PUBLIC_CAREERS_RATE_LIMITS.jobsListingPerIp);
      const companySlug = String(req.params.companySlug ?? '');
      const jobId = String(req.params.jobId ?? '');
      const data = await publicCareersService.getPublicJobById(companySlug, jobId);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  uploadResume = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await enforceIpLimit(req, 'pub:upload', PUBLIC_CAREERS_RATE_LIMITS.resumeUploadPerIp);
      const companySlug = String(req.params.companySlug ?? '');
      const data = await publicCareersService.stagePublicResume(companySlug, {
        fileName: String(req.body?.fileName ?? ''),
        contentBase64: String(req.body?.contentBase64 ?? ''),
        sessionNonce: String(req.body?.sessionNonce ?? req.headers['x-session-nonce'] ?? ''),
      });
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  };

  apply = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const clientIp = await enforceIpLimit(
        req,
        'pub:apply',
        PUBLIC_CAREERS_RATE_LIMITS.applyPerIp,
      );
      const companySlug = String(req.params.companySlug ?? '');
      const jobId = String(req.params.jobId ?? '');
      const data = await publicCareersService.submitPublicApplication(
        companySlug,
        jobId,
        req.body ?? {},
        clientIp,
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(202).json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const publicCareersController = new PublicCareersController();
