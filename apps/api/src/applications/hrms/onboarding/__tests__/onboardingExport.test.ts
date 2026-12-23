import { describe, it, expect, vi } from 'vitest';
import ExcelJS from 'exceljs';
import type { Request, Response, NextFunction } from 'express';
import { OnboardingController } from '../controller/onboarding.controller.js';
import type { OnboardingCaseListItem } from '../types/onboarding.types.js';

describe('Onboarding Excel Export (ExcelJS)', () => {
  it('generates a styled .xlsx workbook with title, metadata, headers, DD-MMM-YYYY dates, and clean emails', async () => {
    const sampleRecords: OnboardingCaseListItem[] = [
      {
        id: 'case_001',
        tenantId: 't_1',
        companyId: 'c_1',
        candidateCode: 'NH-001',
        firstName: 'Priya',
        lastName: 'Sharma',
        fullName: 'Priya Sharma',
        email: 'priya.sharma@bezent.com',
        joiningDate: '2026-11-01',
        employmentType: 'full_time',
        stage: 'documents',
        status: 'active',
        version: 1,
        assignedHrName: 'Meera Nair',
        progress: {
          completedCount: 1,
          totalCount: 2,
          percentage: 50,
          pendingDocumentsCount: 1,
          overdueTasksCount: 0,
          pendingApprovalsCount: 0,
          mandatoryIncompleteCount: 1,
        },
        departmentId: 'd_1',
        departmentName: 'Human Resources',
        designationId: 'des_1',
        designationName: 'Senior HR Specialist',
        locationId: 'loc_1',
        locationName: 'Chennai (HQ)',
        createdAt: new Date('2026-10-01T00:00:00Z'),
      },
      {
        id: 'case_002',
        tenantId: 't_1',
        companyId: 'c_1',
        candidateCode: 'NH-002',
        firstName: 'Arjun',
        lastName: 'Verma',
        fullName: 'Arjun Verma',
        email: 'stage.test.1798000427689.0.123@example.com',
        joiningDate: '2026-12-15',
        employmentType: 'contract',
        stage: 'preboarding',
        status: 'active',
        version: 1,
        assignedHrName: null,
        progress: {
          completedCount: 0,
          totalCount: 0,
          percentage: 25,
          pendingDocumentsCount: 0,
          overdueTasksCount: 0,
          pendingApprovalsCount: 0,
          mandatoryIncompleteCount: 0,
        },
        departmentId: 'd_2',
        departmentName: 'Analytics Engineering',
        designationId: 'des_2',
        designationName: 'Financial Analyst',
        locationId: 'loc_2',
        locationName: 'Bengaluru',
        createdAt: new Date('2026-10-02T00:00:00Z'),
      },
    ];

    const mockService = {
      listNewHiresForExport: vi.fn().mockResolvedValue(sampleRecords),
    };
    const controller = new OnboardingController(mockService as never);

    const headers: Record<string, string> = {};
    let sentBody: Buffer | null = null;
    const req = {
      companyContext: { tenantId: 't_1', companyId: 'c_1' },
      query: { stage: 'documents' },
    } as unknown as Request;
    const res = {
      setHeader: vi.fn((k: string, v: string) => {
        headers[k] = v;
      }),
      send: vi.fn((buf: Buffer) => {
        sentBody = buf;
      }),
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    await controller.exportNewHires(req, res, next);

    expect(headers['Content-Type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(headers['Content-Disposition']).toMatch(
      /BEZENT_Onboarding_Report_\d{4}-\d{2}-\d{2}\.xlsx/,
    );
    expect(sentBody).toBeInstanceOf(Buffer);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(sentBody! as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Onboarding Report');
    expect(sheet).toBeDefined();

    expect(sheet!.getCell('A1').value).toBe('BEZENT HRMS – Onboarding Report');
    expect(String(sheet!.getCell('A2').value)).toContain('Records: 2');
    expect(sheet!.getCell('A4').value).toBe('Candidate ID');
    expect(sheet!.getCell('H4').value).toBe('Date of Joining');
    expect(sheet!.getCell('A5').value).toBe('NH-001');
    expect(sheet!.getCell('B5').value).toBe('Priya Sharma');
    expect(sheet!.getCell('C5').value).toBe('priya.sharma@bezent.com');
    expect(sheet!.getCell('H5').value).toBe('01-Nov-2026');
    expect(sheet!.getCell('I5').value).toBe('Document Collection');
    expect(sheet!.getCell('J5').value).toBe('50%');
    expect(sheet!.getCell('K5').value).toBe('Meera Nair');
    expect(sheet!.getCell('L5').value).toBe('Active');

    // Internal stage.test.* email is suppressed
    expect(sheet!.getCell('C6').value).toBe('—');
    expect(sheet!.getCell('H6').value).toBe('15-Dec-2026');
    expect(sheet!.getCell('J6').value).toBe('25%');
  });
});
