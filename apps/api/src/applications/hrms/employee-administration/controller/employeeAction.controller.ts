import type { Request, Response, NextFunction } from 'express';
import ExcelJS from 'exceljs';
import { EmployeeActionService } from '../service/employeeAction.service.js';
import { AppError } from '../../../../app/errors/AppError.js';
import type { CompanyContext } from '../../../../platform/access/types/access.types.js';

function requireContext(req: Request): CompanyContext {
  if (!req.companyContext) {
    throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
  }
  return req.companyContext;
}

function requireActionId(req: Request): string {
  const rawId = req.params.actionId;
  const actionId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!actionId) {
    throw new AppError('Employee action ID is required', 400, 'VALIDATION_ERROR');
  }
  return actionId;
}

/**
 * The acting user is recorded as null until platform authentication supplies
 * an authenticated identity; the development context carries no actor.
 */
const UNAUTHENTICATED_ACTOR = null;

export class EmployeeActionController {
  constructor(private readonly service = new EmployeeActionService()) {}

  listClearance = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      res.json({
        data: await this.service.listClearance(tenantId, companyId, requireActionId(req)),
      });
    } catch (err) {
      next(err);
    }
  };

  updateClearanceItem = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const rawItem = req.params.itemId;
      const itemId = (Array.isArray(rawItem) ? rawItem[0] : rawItem) ?? '';
      res.json({
        data: await this.service.updateClearanceItem(
          tenantId,
          companyId,
          requireActionId(req),
          itemId,
          req.body,
          UNAUTHENTICATED_ACTOR,
        ),
      });
    } catch (err) {
      next(err);
    }
  };

  listActions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const result = await this.service.listActions(
        tenantId,
        companyId,
        req.query as Record<string, unknown>,
      );

      res.json({
        data: result.items,
        pagination: result.pagination,
        counts: result.counts,
        statusCounts: result.statusCounts,
      });
    } catch (err) {
      next(err);
    }
  };

  exportActions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const baseQuery = { ...(req.query as Record<string, unknown>) };
      delete baseQuery.page;
      delete baseQuery.pageSize;

      const allItems: Awaited<ReturnType<EmployeeActionService['listActions']>>['items'] = [];
      let page = 1;
      let totalPages = 1;
      const maxPages = 500;

      do {
        const result = await this.service.listActions(tenantId, companyId, {
          ...baseQuery,
          page: String(page),
          pageSize: '100',
        });
        allItems.push(...result.items);
        totalPages = result.pagination.totalPages || 1;
        page += 1;
      } while (page <= totalPages && page <= maxPages);

      if (allItems.length === 0) {
        throw new AppError('No promotion records available to export.', 404, 'NO_EXPORT_RECORDS');
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'BEZENT HRMS';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Promotions');
      sheet.columns = [
        { header: 'Employee ID', key: 'employeeNumber', width: 16 },
        { header: 'Employee Name', key: 'employeeName', width: 26 },
        { header: 'Department', key: 'departmentName', width: 22 },
        { header: 'Promotion Type', key: 'actionType', width: 22 },
        { header: 'Previous Designation', key: 'previousDesignation', width: 26 },
        { header: 'New Designation', key: 'newDesignation', width: 26 },
        { header: 'Previous Department', key: 'previousDepartment', width: 22 },
        { header: 'New Department', key: 'newDepartment', width: 22 },
        { header: 'Effective Date', key: 'effectiveDate', width: 16 },
        { header: 'Promotion Status', key: 'status', width: 18 },
        { header: 'Reason', key: 'reason', width: 34 },
        { header: 'Requested By', key: 'requestedBy', width: 22 },
        { header: 'Request Date', key: 'requestDate', width: 16 },
      ];

      const statusLabels: Record<string, string> = {
        pending: 'Pending',
        applied: 'Effective',
        cancelled: 'Cancelled',
      };
      const actionTypeLabels: Record<string, string> = {
        designation_change: 'Designation Change',
        department_change: 'Department Transfer',
        reporting_manager_change: 'Reporting Manager Change',
        employment_type_change: 'Employment Type Change',
        location_transfer: 'Location Transfer',
      };

      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FF0F172A' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };

      for (const item of allItems) {
        const desig = item.changes.find((c) => c.field === 'designationId');
        const dept = item.changes.find((c) => c.field === 'departmentId');
        sheet.addRow({
          employeeNumber: item.employeeNumber || '',
          employeeName: item.employeeName || '',
          departmentName: item.departmentName || '',
          actionType: actionTypeLabels[item.actionType] ?? item.actionType,
          previousDesignation: desig?.fromLabel || '',
          newDesignation: desig?.toLabel || '',
          previousDepartment: dept?.fromLabel || '',
          newDepartment: dept?.toLabel || '',
          effectiveDate: item.effectiveDate || '',
          status: statusLabels[item.status] ?? item.status,
          reason: item.reason || '',
          requestedBy: item.requestedBy || '',
          requestDate: item.requestDate || '',
        });
      }

      const today = new Date().toISOString().slice(0, 10);
      const fileName = `BEZENT_Promotions_${today}.xlsx`;
      const rawBuffer = await workbook.xlsx.writeBuffer();
      const buffer = Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer);

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  };

  getAction = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const action = await this.service.getActionDetail(tenantId, companyId, requireActionId(req));

      res.json({
        data: action,
      });
    } catch (err) {
      next(err);
    }
  };

  createAction = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const created = await this.service.createAction(
        tenantId,
        companyId,
        req.body,
        UNAUTHENTICATED_ACTOR,
      );

      res.status(201).json({
        data: created,
      });
    } catch (err) {
      next(err);
    }
  };

  updateAction = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const updated = await this.service.updateAction(
        tenantId,
        companyId,
        requireActionId(req),
        req.body,
        UNAUTHENTICATED_ACTOR,
      );

      res.json({
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };

  cancelAction = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const cancelled = await this.service.cancelAction(
        tenantId,
        companyId,
        requireActionId(req),
        req.body,
        UNAUTHENTICATED_ACTOR,
      );

      res.json({
        data: cancelled,
      });
    } catch (err) {
      next(err);
    }
  };

  applyAction = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const applied = await this.service.applyAction(
        tenantId,
        companyId,
        requireActionId(req),
        req.body,
        UNAUTHENTICATED_ACTOR,
      );

      res.json({
        data: applied,
      });
    } catch (err) {
      next(err);
    }
  };

  approveRelease = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, companyId } = requireContext(req);
      const approved = await this.service.approveRelease(
        tenantId,
        companyId,
        requireActionId(req),
        req.body,
        UNAUTHENTICATED_ACTOR,
      );
      res.json({ data: approved });
    } catch (err) {
      next(err);
    }
  };
}
