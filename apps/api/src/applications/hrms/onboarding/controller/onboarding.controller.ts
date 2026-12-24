import type { Request, Response, NextFunction } from 'express';
import ExcelJS from 'exceljs';
import { OnboardingService } from '../service/onboarding.service.js';
import {
  validateCreateNewHire,
  validateCreateCase,
  validateUpdateDraft,
  validateSubmitCase,
  validateTransitionStage,
  validateWithdrawCase,
  validateListNewHiresQuery,
} from '../validation/onboarding.schema.js';
import { AppError } from '../../../../app/errors/AppError.js';

export class OnboardingController {
  constructor(private readonly service = new OnboardingService()) {}

  listNewHires = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const queryParams = validateListNewHiresQuery(req.query as Record<string, unknown>);

      const result = await this.service.listNewHires(
        companyContext.tenantId,
        companyContext.companyId,
        queryParams,
      );

      res.json({
        data: result.items,
        pagination: result.pagination,
        counts: result.counts,
      });
    } catch (err) {
      next(err);
    }
  };

  exportNewHires = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const queryParams = validateListNewHiresQuery(req.query as Record<string, unknown>);
      const records = await this.service.listNewHiresForExport(
        companyContext.tenantId,
        companyContext.companyId,
        queryParams,
      );

      if (records.length === 0) {
        throw new AppError('No onboarding records match the current filters.', 400, 'NO_RECORDS');
      }

      const formatExportDate = (dateStr: string | null | undefined): string => {
        if (!dateStr || dateStr.startsWith('1970-01-01') || dateStr === '0000-00-00') return '—';
        const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`);
        if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1970) return '—';
        const months = [
          'Jan',
          'Feb',
          'Mar',
          'Apr',
          'May',
          'Jun',
          'Jul',
          'Aug',
          'Sep',
          'Oct',
          'Nov',
          'Dec',
        ];
        const day = String(d.getUTCDate()).padStart(2, '0');
        const mon = months[d.getUTCMonth()] ?? 'Jan';
        return `${day}-${mon}-${d.getUTCFullYear()}`;
      };

      const stageLabel = (stage: string): string => {
        switch (stage) {
          case 'preboarding':
            return 'Pre-boarding';
          case 'documents':
            return 'Document Collection';
          case 'induction':
            return 'Induction & Orientation';
          case 'completed':
            return 'Completed';
          default:
            return stage ? stage.charAt(0).toUpperCase() + stage.slice(1) : '—';
        }
      };

      const empTypeLabel = (type: string): string => {
        switch (type) {
          case 'full_time':
            return 'Full Time';
          case 'part_time':
            return 'Part Time';
          case 'contract':
            return 'Contract';
          case 'intern':
            return 'Intern';
          default:
            return type || '—';
        }
      };

      const statusLabel = (status: string): string =>
        status ? status.charAt(0).toUpperCase() + status.slice(1) : '—';

      const activeFilterParts: string[] = [];
      if (queryParams.stage) activeFilterParts.push(`Stage: ${stageLabel(queryParams.stage)}`);
      if (queryParams.status) activeFilterParts.push(`Status: ${statusLabel(queryParams.status)}`);
      if (queryParams.search) activeFilterParts.push(`Search: "${queryParams.search}"`);
      if (queryParams.assignedHr) activeFilterParts.push(`Assigned HR: ${queryParams.assignedHr}`);
      if (queryParams.joiningDateFrom || queryParams.joiningDateTo) {
        activeFilterParts.push(
          `Joining: ${queryParams.joiningDateFrom || 'Start'} to ${queryParams.joiningDateTo || 'Present'}`,
        );
      }
      const filterSummary =
        activeFilterParts.length > 0 ? activeFilterParts.join(' | ') : 'All Records';

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'BEZENT HRMS';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Onboarding Report');

      // Row 1: Title Banner
      sheet.mergeCells('A1:L1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = 'BEZENT HRMS – Onboarding Report';
      titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF041E49' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(1).height = 28;

      // Row 2: Export Metadata
      sheet.mergeCells('A2:L2');
      const metaCell = sheet.getCell('A2');
      const todayIso = new Date().toISOString().slice(0, 10);
      metaCell.value = `Export Date: ${formatExportDate(todayIso)}   |   Records: ${records.length}   |   Filters: ${filterSummary}`;
      metaCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
      metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(2).height = 20;

      // Row 3: Blank spacer
      sheet.getRow(3).height = 8;

      const allCols =
        typeof this.service.getTableColumns === 'function'
          ? await this.service
              .getTableColumns(companyContext.tenantId, companyContext.companyId)
              .catch(() => [])
          : [];
      const customCols = allCols.filter((c) => c.kind === 'custom' && c.visible);

      const headers = [
        'Candidate ID',
        'Candidate Name',
        'Official Email',
        'Department',
        'Designation',
        'Work Location',
        'Employment Type',
        'Date of Joining',
        'Onboarding Stage',
        'Progress',
        'Assigned HR',
        'Status',
        ...customCols.map((c) => c.label),
      ];

      const headerRow = sheet.getRow(4);
      headerRow.height = 24;
      headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: idx === 9 || idx === 7 ? 'center' : 'left',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      const maxLens = headers.map((h) => h.length);

      records.forEach((item, rowIdx) => {
        const emailVal = item.email && !/^stage\.test\./i.test(item.email) ? item.email : '—';
        const customMap = ((item.draftPayload ?? {}) as Record<string, unknown>).customColumns as
          Record<string, unknown> | undefined;
        const customValues = customCols.map((col) => {
          const rawVal = customMap?.[col.key] ?? col.defaultValue;
          if (col.dataType === 'checkbox') return rawVal ? 'Yes' : 'No';
          if (col.dataType === 'date' && typeof rawVal === 'string')
            return formatExportDate(rawVal);
          if (rawVal === undefined || rawVal === null || rawVal === '') return '—';
          return String(rawVal);
        });
        const rowValues = [
          String(item.candidateCode || item.id),
          item.fullName || 'Name Not Available',
          emailVal,
          item.departmentName || '—',
          item.designationName || '—',
          item.locationName || '—',
          empTypeLabel(item.employmentType),
          formatExportDate(item.joiningDate),
          stageLabel(item.stage),
          `${item.progress?.percentage ?? 0}%`,
          item.assignedHrName || 'Unassigned',
          statusLabel(item.status),
          ...customValues,
        ];

        const excelRow = sheet.getRow(5 + rowIdx);
        excelRow.height = 20;
        const isStriped = rowIdx % 2 === 1;

        rowValues.forEach((val, colIdx) => {
          maxLens[colIdx] = Math.max(maxLens[colIdx] ?? 0, val.length);
          const cell = excelRow.getCell(colIdx + 1);
          cell.value = val;
          if (colIdx === 0) {
            cell.numFmt = '@';
          }
          cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };
          if (isStriped) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          }
          cell.alignment = {
            vertical: 'middle',
            horizontal: colIdx === 7 || colIdx === 9 ? 'center' : 'left',
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          };
        });
      });

      const maxCaps = [18, 30, 36, 26, 26, 24, 18, 16, 24, 12, 24, 14];
      headers.forEach((_, idx) => {
        const col = sheet.getColumn(idx + 1);
        const cap = maxCaps[idx] ?? 28;
        col.width = Math.min(cap, Math.max(12, (maxLens[idx] ?? 12) + 4));
      });

      sheet.views = [{ state: 'frozen', ySplit: 4 }];
      sheet.autoFilter = 'A4:L4';

      const fileName = `BEZENT_Onboarding_Report_${todayIso}.xlsx`;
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

  listCases = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const statusQuery = typeof req.query.status === 'string' ? req.query.status : undefined;

      const items = await this.service.listCases(
        companyContext.tenantId,
        companyContext.companyId,
        {
          status: statusQuery,
        },
      );

      res.json({
        data: items,
      });
    } catch (err) {
      next(err);
    }
  };

  createNewHire = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const validatedDto = validateCreateNewHire(req.body);

      const created = await this.service.createNewHire(
        companyContext.tenantId,
        companyContext.companyId,
        validatedDto,
      );

      res.status(201).json({
        data: created,
      });
    } catch (err) {
      next(err);
    }
  };

  createCase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const validatedDto = validateCreateCase(req.body);

      const created = await this.service.createCase(
        companyContext.tenantId,
        companyContext.companyId,
        validatedDto,
      );

      res.status(201).json({
        data: created,
      });
    } catch (err) {
      next(err);
    }
  };

  getCaseById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId ?? req.params.id;
      const id = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!id) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const item = await this.service.getCaseById(
        companyContext.tenantId,
        companyContext.companyId,
        id,
      );

      res.json({
        data: item,
      });
    } catch (err) {
      next(err);
    }
  };

  getNewHireById = async (req: Request, res: Response, next: NextFunction) => {
    return this.getCaseById(req, res, next);
  };

  updateDraft = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const validatedDto = validateUpdateDraft(req.body);

      const updated = await this.service.updateDraft(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
        validatedDto,
      );

      res.json({
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };

  updateCase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const validatedDto = validateUpdateDraft(req.body);
      const updated = await this.service.updateCase(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
        validatedDto,
      );

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  };

  submitCase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const validatedDto = validateSubmitCase(req.body);

      const submitted = await this.service.submitCase(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
        validatedDto,
      );

      res.json({
        data: submitted,
      });
    } catch (err) {
      next(err);
    }
  };

  deleteDraft = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      await this.service.deleteDraft(companyContext.tenantId, companyContext.companyId, caseId);

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  };

  transitionStage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const validatedDto = validateTransitionStage(req.body);

      const actorLabel = req.user?.email ?? req.user?.id ?? undefined;
      const updated = await this.service.transitionStage(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
        validatedDto,
        actorLabel,
      );

      res.json({
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };

  withdrawCase = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const validatedDto = validateWithdrawCase(req.body);

      const actorLabel = req.user?.email ?? req.user?.id ?? undefined;
      const withdrawn = await this.service.withdrawCase(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
        validatedDto,
        actorLabel,
      );

      res.json({
        data: withdrawn,
      });
    } catch (err) {
      next(err);
    }
  };

  getCaseHistory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }

      const rawId = req.params.caseId;
      const caseId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!caseId) {
        throw new AppError('Onboarding case ID is required', 400, 'VALIDATION_ERROR');
      }

      const history = await this.service.getCaseHistory(
        companyContext.tenantId,
        companyContext.companyId,
        caseId,
      );

      res.json({
        data: history,
      });
    } catch (err) {
      next(err);
    }
  };

  getTableColumns = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }
      const columns = await this.service.getTableColumns(
        companyContext.tenantId,
        companyContext.companyId,
      );
      res.json({ data: columns });
    } catch (err) {
      next(err);
    }
  };

  saveTableColumns = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyContext = req.companyContext;
      if (!companyContext) {
        throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      }
      const columns = await this.service.saveTableColumns(
        companyContext.tenantId,
        companyContext.companyId,
        (req.body as { columns?: unknown })?.columns,
      );
      res.json({ data: columns });
    } catch (err) {
      next(err);
    }
  };
}
