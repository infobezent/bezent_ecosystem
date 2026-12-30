import { describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import type { NextFunction, Request, Response } from 'express';
import { EmployeeActionController } from '../controller/employeeAction.controller.js';
import type { EmployeeActionService } from '../service/employeeAction.service.js';
import { AppError } from '../../../../app/errors/AppError.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  let sentBody: unknown;
  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
      return res;
    },
    send(body: unknown) {
      sentBody = body;
      return res;
    },
  };
  return { res: res as unknown as Response, headers, getSentBody: () => sentBody };
}

describe('EmployeeActionController.exportActions', () => {
  it('exports all matching pages into a valid .xlsx workbook', async () => {
    const listActions = vi
      .fn()
      .mockResolvedValueOnce({
        items: [
          {
            id: 'act_1',
            employeeNumber: 'EMP-001',
            employeeName: 'Priya Sharma',
            departmentName: 'Engineering',
            actionType: 'designation_change',
            status: 'pending',
            effectiveDate: '2026-11-01',
            reason: 'Annual promotion',
            requestedBy: 'CTO',
            requestDate: '2026-10-15',
            changes: [
              {
                field: 'designationId',
                from: 'd1',
                to: 'd2',
                fromLabel: 'Senior Engineer',
                toLabel: 'Lead Engineer',
              },
            ],
          },
        ],
        pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 2 },
        counts: {},
        statusCounts: {},
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'act_2',
            employeeNumber: 'EMP-002',
            employeeName: 'Rahul Verma',
            departmentName: 'Product',
            actionType: 'designation_change',
            status: 'applied',
            effectiveDate: '2026-10-15',
            reason: 'Role elevation',
            requestedBy: 'VP Product',
            requestDate: '2026-10-01',
            changes: [
              {
                field: 'designationId',
                from: 'd3',
                to: 'd4',
                fromLabel: 'PM',
                toLabel: 'Senior PM',
              },
            ],
          },
        ],
        pagination: { page: 2, pageSize: 100, totalItems: 2, totalPages: 2 },
        counts: {},
        statusCounts: {},
      });

    const controller = new EmployeeActionController({
      listActions,
    } as unknown as EmployeeActionService);

    const req = {
      companyContext: { tenantId: 't1', companyId: 'c1' },
      query: { status: 'pending', search: 'Priya' },
    } as unknown as Request;
    const { res, headers, getSentBody } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await controller.exportActions(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(listActions).toHaveBeenCalledTimes(2);
    expect(listActions).toHaveBeenNthCalledWith(1, 't1', 'c1', {
      status: 'pending',
      search: 'Priya',
      page: '1',
      pageSize: '100',
    });
    expect(headers['Content-Type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(headers['Content-Disposition']).toMatch(
      /attachment; filename="BEZENT_Promotions_\d{4}-\d{2}-\d{2}\.xlsx"/,
    );

    const buf = getSentBody() as Buffer;
    expect(Buffer.isBuffer(buf)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Promotions');
    expect(sheet).toBeDefined();
    expect(sheet?.rowCount).toBe(3); // 1 header + 2 rows
    expect(sheet?.getRow(2).getCell(1).value).toBe('EMP-001');
    expect(sheet?.getRow(2).getCell(5).value).toBe('Senior Engineer');
    expect(sheet?.getRow(2).getCell(6).value).toBe('Lead Engineer');
    expect(sheet?.getRow(3).getCell(1).value).toBe('EMP-002');
    expect(sheet?.getRow(3).getCell(10).value).toBe('Effective');
  });

  it('passes NO_EXPORT_RECORDS AppError to next when no records match', async () => {
    const listActions = vi.fn().mockResolvedValueOnce({
      items: [],
      pagination: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
      counts: {},
      statusCounts: {},
    });

    const controller = new EmployeeActionController({
      listActions,
    } as unknown as EmployeeActionService);

    const req = {
      companyContext: { tenantId: 't1', companyId: 'c1' },
      query: { status: 'pending' },
    } as unknown as Request;
    const { res } = createMockRes();
    const next = vi.fn();

    await controller.exportActions(req, res, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0]?.[0] as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('NO_EXPORT_RECORDS');
  });
});
