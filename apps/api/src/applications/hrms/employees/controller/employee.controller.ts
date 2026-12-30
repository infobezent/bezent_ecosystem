import type { Request, Response, NextFunction } from 'express';
import { EmployeeService } from '../service/employee.service.js';
import { EmployeeProfileService } from '../service/employeeProfile.service.js';
import type { EmployeeRecordSection } from '../types/employeeProfile.types.js';
import { AppError } from '../../../../app/errors/AppError.js';

export class EmployeeController {
  constructor(
    private readonly service = new EmployeeService(),
    private readonly profileService = new EmployeeProfileService(),
  ) {}

  listEmployees = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const result = await this.service.listEmployees(
        companyContext.tenantId,
        companyContext.companyId,
        req.query as Record<string, unknown>,
      );

      res.json({
        data: result.items,
        pagination: result.pagination,
        statusCounts: result.statusCounts,
      });
    } catch (err) {
      next(err);
    }
  };

  exportEmployees = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const items = await this.service.exportEmployees(
        companyContext.tenantId,
        companyContext.companyId,
        req.query as Record<string, unknown>,
      );

      res.json({
        data: items,
      });
    } catch (err) {
      next(err);
    }
  };

  getNextEmployeeNumber = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const result = await this.service.previewNextEmployeeNumber(
        companyContext.tenantId,
        companyContext.companyId,
      );

      res.json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getNextCompanyEmail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const firstName = typeof req.query.firstName === 'string' ? req.query.firstName : undefined;
      const lastName = typeof req.query.lastName === 'string' ? req.query.lastName : undefined;
      const employeeNumber =
        typeof req.query.employeeNumber === 'string' ? req.query.employeeNumber : undefined;

      const result = await this.service.previewNextCompanyEmail(
        companyContext.tenantId,
        companyContext.companyId,
        { firstName, lastName, employeeNumber },
      );

      res.json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  resolveReferral = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawCode = req.params.code;
      const code = Array.isArray(rawCode) ? rawCode[0] : rawCode;
      if (!code) {
        throw new AppError('Referral code is required', 400, 'VALIDATION_ERROR');
      }

      const result = await this.service.resolveReferral(
        companyContext.tenantId,
        companyContext.companyId,
        code,
      );

      res.json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getDistributionTrends = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const trends = await this.service.getDistributionTrends(
        companyContext.tenantId,
        companyContext.companyId,
        req.query as Record<string, unknown>,
      );

      res.json({
        data: trends,
      });
    } catch (err) {
      next(err);
    }
  };

  getEmployeeById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.employeeId;
      const employeeId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!employeeId) {
        throw new AppError('Employee ID is required', 400, 'VALIDATION_ERROR');
      }

      const employee = await this.service.getEmployeeById(
        companyContext.tenantId,
        companyContext.companyId,
        employeeId,
      );

      res.json({
        data: employee,
      });
    } catch (err) {
      next(err);
    }
  };

  createEmployee = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const created = await this.service.createEmployee(
        companyContext.tenantId,
        companyContext.companyId,
        req.body,
        undefined,
        {
          userId: req.user?.id,
          email: req.user?.email,
        },
      );

      res.status(201).json({
        data: created,
      });
    } catch (err) {
      next(err);
    }
  };

  updateEmployee = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const updated = await this.service.updateEmployee(
        companyContext.tenantId,
        companyContext.companyId,
        requireEmployeeId(req),
        req.body,
        {
          userId: req.user?.id,
          email: req.user?.email,
        },
      );

      res.json({
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };

  getEmployeeProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const profile = await this.profileService.getProfile(
        companyContext.tenantId,
        companyContext.companyId,
        requireEmployeeId(req),
      );

      res.json({
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  updateEmployeeWorkspace = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const employeeId = requireEmployeeId(req);
      await this.service.updateEmployeeWorkspace(
        companyContext.tenantId,
        companyContext.companyId,
        employeeId,
        req.body,
        {
          userId: req.user?.id,
          email: req.user?.email,
        },
      );

      const profile = await this.profileService.getProfile(
        companyContext.tenantId,
        companyContext.companyId,
        employeeId,
      );

      res.json({
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  /** Handler factory for PUT /hrms/employees/:employeeId/<section>. */
  updateRecordSection =
    (section: EmployeeRecordSection) => async (req: Request, res: Response, next: NextFunction) => {
      try {
        const companyContext = req.companyContext;
        if (!companyContext) {
          throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
        }

        const profile = await this.profileService.updateSection(
          companyContext.tenantId,
          companyContext.companyId,
          requireEmployeeId(req),
          section,
          req.body,
        );

        res.json({
          data: profile,
        });
      } catch (err) {
        next(err);
      }
    };
}

function requireEmployeeId(req: Request): string {
  const rawId = req.params.employeeId;
  const employeeId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!employeeId) {
    throw new AppError('Employee ID is required', 400, 'VALIDATION_ERROR');
  }
  return employeeId;
}
