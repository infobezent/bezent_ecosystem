import type { Request, Response, NextFunction } from 'express';
import {
  AttendancePolicyImpactService,
  attendancePolicyImpactService,
  type PolicyScope,
} from '../service/attendancePolicyImpact.service.js';

const single = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : Array.isArray(value) ? String(value[0]) : undefined;

/** Policy publish impact and "Recalculate from date" (audit ATT-11/21). */
export class AttendancePolicyImpactController {
  constructor(
    private readonly service: AttendancePolicyImpactService = attendancePolicyImpactService,
  ) {}

  getImpact = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = req.companyContext!;
      const data = await this.service.getImpact(tenantId, companyId, {
        scope: (single(req.query.scope) ?? 'company') as PolicyScope,
        scopeId: single(req.query.scopeId) ?? null,
        effectiveFrom: single(req.query.effectiveFrom) ?? '',
      });
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };

  recalculateFromDate = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = req.companyContext!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const after = body.after as { date?: unknown; employeeId?: unknown } | null | undefined;
      const data = await this.service.recalculateFromDate(
        tenantId,
        companyId,
        {
          scope: (typeof body.scope === 'string' ? body.scope : 'company') as PolicyScope,
          scopeId: typeof body.scopeId === 'string' ? body.scopeId : null,
          effectiveFrom: typeof body.effectiveFrom === 'string' ? body.effectiveFrom : '',
          after:
            after && typeof after.date === 'string' && typeof after.employeeId === 'string'
              ? { date: after.date, employeeId: after.employeeId }
              : null,
        },
        req.user?.id,
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const attendancePolicyImpactController = new AttendancePolicyImpactController();
