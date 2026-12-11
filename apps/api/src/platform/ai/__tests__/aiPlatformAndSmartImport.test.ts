import { describe, it, expect, vi, beforeEach } from 'vitest';
import ExcelJS from 'exceljs';
import { encryptAiApiKey, decryptAiApiKey } from '../service/aiCrypto.js';
import { AiSettingsService } from '../service/aiSettings.service.js';
import { AiGatewayService } from '../service/aiGateway.service.js';
import type { AiSettingsRepository } from '../repository/aiSettings.repository.js';
import { EmployeeImportService } from '../../../applications/hrms/employees/import/service/employeeImport.service.js';
import type { EmployeeImportRepository } from '../../../applications/hrms/employees/import/repository/employeeImport.repository.js';

describe('Platform AI Settings & Zero-PII Smart Import (ADR-022)', () => {
  it('encrypts and decrypts API keys using AES-256-GCM', () => {
    const cipher = encryptAiApiKey('AIza-test-secret-key-123');
    expect(cipher).not.toContain('AIza-test-secret-key-123');
    expect(decryptAiApiKey(cipher)).toBe('AIza-test-secret-key-123');
    expect(decryptAiApiKey('tampered:data:here')).toBeNull();
  });

  it('never exposes raw API keys from AiSettingsService.getSettings', async () => {
    const encrypted = encryptAiApiKey('AIza-super-secret');
    const mockRepo = {
      findByCompany: vi.fn().mockResolvedValue({
        id: 'ais_1',
        tenantId: 't_1',
        companyId: 'c_1',
        enabled: true,
        strictLocalOnly: true,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        encryptedApiKey: encrypted,
        features: { smartEmployeeImport: true },
        updatedByUserId: 'usr_1',
        createdAt: new Date('2026-12-11T00:00:00Z'),
        updatedAt: new Date('2026-12-11T00:00:00Z'),
      }),
    } as unknown as AiSettingsRepository;

    const svc = new AiSettingsService(mockRepo);
    const dto = await svc.getSettings('t_1', 'c_1');
    expect(dto.hasApiKey).toBe(true);
    expect(JSON.stringify(dto)).not.toContain('AIza-super-secret');
  });

  it('AiGatewayService never makes external calls when strictLocalOnly is true', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const mockSettings = {
      resolveRuntimeConfig: vi.fn().mockResolvedValue({
        enabled: true,
        strictLocalOnly: true,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'AIza-key',
        features: { smartEmployeeImport: true },
      }),
    } as unknown as AiSettingsService;

    const gateway = new AiGatewayService(mockSettings);
    const res = await gateway.inferHeaderMapping('t_1', 'c_1', {
      headers: [{ index: 1, header: 'Staff Code', shape: 'text' }],
      targetFields: ['employeeNumber'],
    });

    expect(res).toEqual({ mappings: {}, source: 'local' });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  describe('Smart Employee Import (Row 5 headers, DD-MM-YYYY, Employee Name, "-")', () => {
    let importService: EmployeeImportService;

    beforeEach(() => {
      const mockRepo = {
        createImport: vi.fn().mockImplementation((data) => Promise.resolve({ ...data })),
        createImportRows: vi.fn().mockResolvedValue(undefined),
      } as unknown as EmployeeImportRepository;

      const emptyDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
        }),
      };

      importService = new EmployeeImportService(mockRepo, emptyDb);
    });

    it('auto-detects Row 5 headers, splits Employee Name, and normalizes DD-MM-YYYY dates locally', async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Active Employees');
      ws.addRow(['APJ 3D Design Solutions - Active Employee Details']);
      ws.addRow(['Confidential: contains salary']);
      ws.addRow([]);
      ws.addRow(['EMPLOYEE', 'PERSONAL']);
      ws.addRow([
        'S.No',
        'Emp ID',
        'Employee Name',
        'Joining Date',
        'Employment Type',
        'Probation (Dec 2026)',
        'Email (login)',
      ]);
      ws.addRow([
        1,
        '-',
        'Ankur Barai',
        '02-12-2026',
        'Salaried',
        'On probation',
        'ankur@apj3d.in',
      ]);

      const buffer = Buffer.from(await wb.xlsx.writeBuffer());
      const summary = await importService.validateImportFile(
        't_1',
        'c_1',
        'usr_1',
        {
          fileName: 'tapin.xlsx',
          fileFormat: 'xlsx',
          fileSize: buffer.length,
          buffer,
        },
        { skipDuplicates: true, autoGenerateId: true, smartImport: true },
      );

      expect(summary.totalRecords).toBe(1);
      expect(summary.validRecords).toBe(1);
      expect(summary.rows[0]?.status).toBe('valid');
      expect(summary.rows[0]?.employeeName).toBe('Ankur Barai');
      expect(summary.rows[0]?.workEmail).toBe('ankur@apj3d.in');
    });
  });
});
