import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  beforeAll,
  type Mock,
  type MockInstance,
} from 'vitest';
import ExcelJS from 'exceljs';
import {
  EmployeeTemplateService,
  BASIC_TEMPLATE_COLUMNS,
  COMPLETE_TEMPLATE_COLUMNS,
  type TemplateColumnDef,
} from '../service/employeeTemplate.service.js';
import { EmployeeImportService } from '../service/employeeImport.service.js';
import type { EmployeeImportRepository } from '../repository/employeeImport.repository.js';
import type { ParsedEmployeeRow } from '../types/employeeImport.types.js';
import { BadRequestError } from '../../../../../app/errors/AppError.js';
import { EmailService } from '../../../../../platform/email/service/email.service.js';
import type {
  EmailMessage,
  EmailTransport,
} from '../../../../../platform/email/types/email.types.js';
import type { provisionUserForEmployee } from '../../service/employeeUserBridge.service.js';

describe('EmployeeTemplateService', () => {
  let templateService: EmployeeTemplateService;
  const mockOrgRepo = {
    getMasters: vi.fn().mockResolvedValue({
      departments: [{ id: 'dept_1', name: 'Engineering', code: 'ENG' }],
      designations: [{ id: 'desig_1', name: 'Software Engineer', code: 'SE' }],
      locations: [{ id: 'loc_1', name: 'Main Campus', code: 'MC' }],
      companies: [{ id: 'comp_1', name: 'BEZENT Inc', code: 'BZ' }],
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    templateService = new EmployeeTemplateService(mockOrgRepo as any);
  });

  it('generates a 3-sheet Basic Excel template workbook', async () => {
    const workbook = await templateService.generateWorkbook('tenant_1', 'comp_1', 'basic');
    expect(workbook.worksheets.length).toBe(3);

    const sheet1 = workbook.getWorksheet('Employee Data');
    const sheet2 = workbook.getWorksheet('Instructions');
    const sheet3 = workbook.getWorksheet('Reference Data');

    expect(sheet1).toBeDefined();
    expect(sheet2).toBeDefined();
    expect(sheet3).toBeDefined();

    // Check Sheet 1 headers
    const row1 = sheet1!.getRow(1);
    const headers = row1.values as string[];
    expect(headers).toContain('First Name');
    expect(headers).toContain('Work Email');
    expect(headers).toContain('Date of Joining');
    expect(headers).toContain('Employment Type');

    // Check Sheet 3 reference data contains Engineering and Main Campus
    const deptCell = sheet3!.getCell('A2').value;
    expect(deptCell).toBe('Engineering');
  });

  it('generates CSV string for Basic template', async () => {
    const csv = await templateService.generateCsv('tenant_1', 'comp_1', 'basic');
    expect(csv).toContain('"First Name"');
    expect(csv).toContain('"Work Email"');
    expect(csv).toContain('"Arun"');
  });

  it('generates a Complete template with 36 columns', async () => {
    const workbook = await templateService.generateWorkbook('tenant_1', 'comp_1', 'complete');
    const sheet1 = workbook.getWorksheet('Employee Data');
    expect(sheet1).toBeDefined();
    expect(sheet1!.columns.length).toBeGreaterThan(30);
  });
});

describe('EmployeeImportService Validation & Processing', () => {
  let importService: EmployeeImportService;
  let mockRepo: Partial<EmployeeImportRepository>;

  beforeEach(() => {
    mockRepo = {
      createImport: vi
        .fn()
        .mockImplementation((data) => Promise.resolve({ ...data, createdAt: new Date() })),
      getImportById: vi.fn(),
      updateImport: vi.fn().mockResolvedValue(undefined),
      createImportRows: vi.fn().mockResolvedValue(undefined),
      getImportRows: vi.fn().mockResolvedValue([]),
      updateImportRowStatus: vi.fn().mockResolvedValue(undefined),
      listImports: vi.fn().mockResolvedValue([]),
    };
    importService = new EmployeeImportService(mockRepo as any);
  });

  it('rejects files larger than 10MB', async () => {
    const oversizedBuffer = Buffer.alloc(11 * 1024 * 1024);
    await expect(
      importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
        fileName: 'oversized.xlsx',
        fileFormat: 'xlsx',
        fileSize: 11 * 1024 * 1024,
        buffer: oversizedBuffer,
      }),
    ).rejects.toThrow(BadRequestError);
  });

  it('rejects empty files or invalid workbooks', async () => {
    const emptyBuffer = Buffer.from('');
    await expect(
      importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
        fileName: 'empty.xlsx',
        fileFormat: 'xlsx',
        fileSize: 0,
        buffer: emptyBuffer,
      }),
    ).rejects.toThrow(BadRequestError);
  });

  it('validates CSV buffer with valid and invalid employee rows', async () => {
    // Mock db queries
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'First Name,Last Name,Work Email,Phone Number,Date of Joining,Employment Type',
      'Arun,Kumar,arun.kumar@example.com,+919876543210,2026-01-15,Full-Time',
      ',Sharma,bad-email,+919876543211,invalid-date,Full-Time',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'test.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.totalRecords).toBe(2);
    expect(summary.validRecords).toBe(1);
    expect(summary.errorRecords).toBe(1);

    const errorRow = summary.rows.find((r) => r.status === 'error');
    expect(errorRow).toBeDefined();
    expect(errorRow?.issues.some((i) => i.field === 'First Name')).toBe(true);
    expect(errorRow?.issues.some((i) => i.field === 'Work Email')).toBe(true);
    expect(errorRow?.issues.some((i) => i.field === 'Date of Joining')).toBe(true);
  });

  it('detects duplicate emails within the file', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'First Name,Last Name,Work Email,Date of Joining,Employment Type',
      'Arun,Kumar,duplicate@example.com,2026-01-15,Full-Time',
      'Priya,Singh,duplicate@example.com,2026-01-15,Full-Time',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'duplicates.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.totalRecords).toBe(2);
    expect(summary.validRecords).toBe(1);
    expect(summary.duplicateRecords).toBe(1);

    const dupRow = summary.rows.find((r) => r.status === 'duplicate');
    expect(dupRow).toBeDefined();
    expect(dupRow?.issues[0]?.category).toBe('duplicate');
  });

  describe('cell value fidelity', () => {
    const emptyDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
      }),
    };

    // A zone east of UTC: a value parsed as local midnight and then serialised
    // with toISOString() lands on the previous day here, even when CI runs in UTC.
    const inTimeZone = async <T>(tz: string, run: () => Promise<T>): Promise<T> => {
      const original = process.env.TZ;
      process.env.TZ = tz;
      try {
        return await run();
      } finally {
        if (original === undefined) delete process.env.TZ;
        else process.env.TZ = original;
      }
    };

    const validateCsv = (lines: string[]) => {
      const csv = lines.join('\n');
      return importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
        fileName: 'fidelity.csv',
        fileFormat: 'csv',
        fileSize: Buffer.byteLength(csv),
        buffer: Buffer.from(csv),
      });
    };

    beforeEach(() => {
      importService = new EmployeeImportService(mockRepo as EmployeeImportRepository, emptyDb);
    });

    it('keeps CSV values exactly as written instead of coercing them to numbers or dates', async () => {
      const summary = await inTimeZone('Asia/Kolkata', () =>
        validateCsv([
          'Employee ID,First Name,Middle Name,Work Email,Phone Number,Date of Joining,Employment Type,Date of Birth,Postal Code',
          '00123,Arun, ,arun@example.com,+919876543210,2026-01-15,Full-Time,1995-06-20,012345',
        ]),
      );

      expect(summary.rows[0]?.status).toBe('valid');
      // The whitespace-only Middle Name is blank, not coerced to "0".
      expect(summary.rows[0]?.rawData).toEqual({
        employeeNumber: '00123',
        firstName: 'Arun',
        workEmail: 'arun@example.com',
        phone: '+919876543210',
        dateOfJoining: '2026-01-15',
        employmentType: 'Full-Time',
        dateOfBirth: '1995-06-20',
        postalCode: '012345',
      });

      // The persisted parsed payload is what processImport() writes.
      const persisted = vi.mocked(mockRepo.createImportRows!).mock.calls[0]?.[0][0];
      const parsed = (persisted?.rawData as { _parsed?: ParsedEmployeeRow } | undefined)?._parsed;
      expect(parsed).toMatchObject({
        employeeNumber: '00123',
        phone: '+919876543210',
        dateOfJoining: '2026-01-15',
        dateOfBirth: '1995-06-20',
        postalCode: '012345',
      });
      expect(parsed?.middleName).toBeUndefined();
    });

    it('reports a non-ISO CSV date instead of silently reinterpreting it', async () => {
      // Previously "05-03-2026" was read as MM-DD-YYYY (3 May) and converted,
      // so a DD-MM-YYYY date (5 March) was imported as the wrong day.
      const summary = await validateCsv([
        'First Name,Work Email,Date of Joining,Employment Type',
        'Arun,arun@example.com,05-03-2026,Full-Time',
      ]);

      expect(summary.rows[0]?.rawData?.dateOfJoining).toBe('05-03-2026');
      expect(summary.rows[0]?.status).toBe('error');
      expect(summary.rows[0]?.issues).toContainEqual(
        expect.objectContaining({ category: 'format', field: 'Date of Joining' }),
      );
    });

    it('reads XLSX date cells as the same calendar day whatever the server time zone', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Employee Data');
      sheet.addRow(['First Name', 'Work Email', 'Date of Joining', 'Employment Type']);
      sheet.addRow(['Arun', 'arun@example.com', new Date(Date.UTC(2026, 0, 15)), 'Full-Time']);
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const summary = await inTimeZone('Asia/Kolkata', () =>
        importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
          fileName: 'dates.xlsx',
          fileFormat: 'xlsx',
          fileSize: buffer.length,
          buffer,
        }),
      );

      expect(summary.rows[0]?.rawData?.dateOfJoining).toBe('2026-01-15');
      expect(summary.rows[0]?.status).toBe('valid');
    });
  });

  it('updates Instructions-sheet description for Reporting Manager ID per Amendment 4', async () => {
    const mockOrgRepo = {
      getMasters: vi.fn().mockResolvedValue({
        departments: [],
        designations: [],
        locations: [],
        companies: [],
      }),
    };
    const tService = new EmployeeTemplateService(mockOrgRepo as any);
    const workbook = await tService.generateWorkbook('tenant_1', 'comp_1', 'complete');
    const instructionsSheet = workbook.getWorksheet('Instructions');
    expect(instructionsSheet).toBeDefined();

    let foundReportingManagerDesc = false;
    instructionsSheet!.eachRow((row) => {
      const values = row.values as string[];
      if (values && values.includes('Reporting Manager ID')) {
        expect(values).toContain('Employee ID already in BEZENT, or listed in this same file');
        foundReportingManagerDesc = true;
      }
    });
    expect(foundReportingManagerDesc).toBe(true);
  });

  it('validates in-file reporting manager successfully when manager is in the same file', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
      'EMP-001,Rajesh,Manager,rajesh@example.com,2025-01-01,Full-Time,',
      'EMP-002,Sunil,Developer,sunil@example.com,2025-02-01,Full-Time,EMP-001',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'infile_manager.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.totalRecords).toBe(2);
    expect(summary.validRecords).toBe(2);
    expect(summary.errorRecords).toBe(0);
    expect(summary.rows[1]?.issues.length).toBe(0);
  });

  it('rejects row when reporting manager is in neither the file nor the DB', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
      'EMP-002,Sunil,Developer,sunil@example.com,2025-02-01,Full-Time,EMP-999',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'missing_manager.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.validRecords).toBe(0);
    expect(summary.errorRecords).toBe(1);
    const errorIssue = summary.rows[0]?.issues.find((i) => i.field === 'Reporting Manager ID');
    expect(errorIssue?.message).toBe("Reporting manager 'EMP-999' not found.");
  });

  it('rejects an employee set as their own reporting manager', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
      'EMP-001,Rajesh,Self,rajesh@example.com,2025-01-01,Full-Time,EMP-001',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'self_manager.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.validRecords).toBe(0);
    expect(summary.errorRecords).toBe(1);
    const errorIssue = summary.rows[0]?.issues.find((i) => i.field === 'Reporting Manager ID');
    expect(errorIssue?.message).toBe('An employee cannot be their own reporting manager.');
  });

  it('detects and rejects circular reporting chains (A -> B -> A)', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
      'EMP-001,Rajesh,One,rajesh@example.com,2025-01-01,Full-Time,EMP-002',
      'EMP-002,Sunil,Two,sunil@example.com,2025-01-01,Full-Time,EMP-001',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'circular.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.validRecords).toBe(0);
    expect(summary.errorRecords).toBe(2);

    const row1Issue = summary.rows[0]?.issues.find((i) => i.field === 'Reporting Manager ID');
    const row2Issue = summary.rows[1]?.issues.find((i) => i.field === 'Reporting Manager ID');
    expect(row1Issue?.message).toContain('Circular reporting chain detected');
    expect(row2Issue?.message).toContain('Circular reporting chain detected');
  });

  it('propagates manager row validation failure to dependents as "Reporting manager row N failed validation"', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    // Row 2 (EMP-001) has invalid email format, so it fails validation
    // Row 3 (EMP-002) reports to EMP-001
    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
      'EMP-001,Rajesh,Manager,invalid-email,2025-01-01,Full-Time,',
      'EMP-002,Sunil,Report,sunil@example.com,2025-01-01,Full-Time,EMP-001',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'propagated_failure.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.validRecords).toBe(0);
    expect(summary.errorRecords).toBe(2);

    const reportRow = summary.rows[1];
    const mgrIssue = reportRow?.issues.find((i) => i.field === 'Reporting Manager ID');
    expect(mgrIssue).toBeDefined();
    expect(mgrIssue?.message).toBe('Reporting manager row 2 failed validation.');
  });

  it('rejects a file Employee ID that already exists in DB as duplicate per Amendment 3', async () => {
    const existingDbEmployees = [
      { id: 'emp_existing_1', employeeNumber: 'EMP-EXISTING-001', email: 'db@example.com' },
    ];
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue(existingDbEmployees),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const csvContent = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type',
      'EMP-EXISTING-001,New,Person,new.person@example.com,2026-01-01,Full-Time',
    ].join('\n');

    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'existing_db_duplicate.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.validRecords).toBe(0);
    expect(summary.duplicateRecords).toBe(1);
    const dupRow = summary.rows[0];
    const dupIssue = dupRow?.issues.find((i) => i.field === 'Employee ID');
    expect(dupIssue?.category).toBe('duplicate');
    expect(dupIssue?.message).toBe('Employee with this ID already exists.');
  });

  it('resolves in-file manager across batches and links correctly in processImport', async () => {
    // Simulate DB where updates can be tracked
    const insertedEmployees: any[] = [];
    const updatedEmployees = new Map<string, any>();

    const mockDb = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockImplementation((val) => {
          insertedEmployees.push(val);
          return Promise.resolve();
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockImplementation((setVals) => ({
          where: vi.fn().mockImplementation(() => {
            // track update
            return Promise.resolve();
          }),
        })),
      }),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };

    // Create 60 rows to ensure crossing the BATCH_SIZE (50) boundary
    const mockImportRows: any[] = [];

    // Row 1: Manager in Batch 1
    mockImportRows.push({
      id: 'row_1',
      importId: 'imp_1',
      rowNumber: 2,
      status: 'valid' as const,
      rawData: {
        _parsed: {
          employeeNumber: 'EMP-MGR-01',
          firstName: 'Batch1',
          lastName: 'Manager',
          workEmail: 'mgr1@example.com',
          dateOfJoining: '2025-01-01',
          employmentType: 'full_time',
          employeeStatus: 'active',
          hierarchyDepth: 0,
        },
      },
    });

    // Rows 2..50: In batch 1
    for (let i = 2; i <= 50; i++) {
      mockImportRows.push({
        id: `row_${i}`,
        importId: 'imp_1',
        rowNumber: i + 1,
        status: 'valid' as const,
        rawData: {
          _parsed: {
            employeeNumber: `EMP-${i.toString().padStart(3, '0')}`,
            firstName: `Worker${i}`,
            workEmail: `worker${i}@example.com`,
            dateOfJoining: '2025-01-01',
            employmentType: 'full_time',
            employeeStatus: 'active',
            hierarchyDepth: 1,
            reportingManagerId: 'EMP-MGR-01',
          },
        },
      });
    }

    // Rows 51..60: In batch 2, also reporting to EMP-MGR-01 (who is in Batch 1)
    for (let i = 51; i <= 60; i++) {
      mockImportRows.push({
        id: `row_${i}`,
        importId: 'imp_1',
        rowNumber: i + 1,
        status: 'valid' as const,
        rawData: {
          _parsed: {
            employeeNumber: `EMP-${i.toString().padStart(3, '0')}`,
            firstName: `Worker${i}`,
            workEmail: `worker${i}@example.com`,
            dateOfJoining: '2025-01-01',
            employmentType: 'full_time',
            employeeStatus: 'active',
            hierarchyDepth: 1,
            reportingManagerId: 'EMP-MGR-01',
          },
        },
      });
    }

    const customRepo: Partial<EmployeeImportRepository> = {
      ...mockRepo,
      getImportById: vi.fn().mockResolvedValue({
        id: 'imp_1',
        status: 'validated',
        totalRecords: 60,
        options: {},
      }),
      getImportRows: vi.fn().mockResolvedValue(mockImportRows),
      updateImport: vi.fn().mockResolvedValue(undefined),
      updateImportRowStatus: vi.fn().mockResolvedValue(undefined),
    };

    const service = new EmployeeImportService(customRepo as any, mockDb as any);
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_1');

    expect(res.importedRecords).toBe(60);
    expect(res.errorRecords).toBe(0);
    expect(mockDb.insert).toHaveBeenCalled();
    expect(mockDb.update).toHaveBeenCalled();
  });

  it('validates 100-row file with 4 reporting levels with 0 manager errors', async () => {
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    importService = new EmployeeImportService(mockRepo as any, mockDb as any);

    const rows: string[] = [
      'Employee ID,First Name,Last Name,Work Email,Date of Joining,Employment Type,Reporting Manager ID',
    ];

    // Level 1: CEO
    rows.push('EMP-100,Boss,CEO,ceo@example.com,2024-01-01,Full-Time,');

    // Level 2: 4 Directors reporting to CEO
    for (let d = 1; d <= 4; d++) {
      rows.push(`EMP-20${d},Director,${d},dir${d}@example.com,2024-02-01,Full-Time,EMP-100`);
    }

    // Level 3: 15 Managers reporting to Directors (spread across directors)
    for (let m = 1; m <= 15; m++) {
      const dirId = `EMP-20${((m - 1) % 4) + 1}`;
      rows.push(
        `EMP-3${m.toString().padStart(2, '0')},Manager,${m},mgr${m}@example.com,2024-03-01,Full-Time,${dirId}`,
      );
    }

    // Level 4: 80 ICs reporting to Managers (spread across managers)
    for (let ic = 1; ic <= 80; ic++) {
      const mgrId = `EMP-3${(((ic - 1) % 15) + 1).toString().padStart(2, '0')}`;
      rows.push(
        `EMP-4${ic.toString().padStart(2, '0')},IC,${ic},ic${ic}@example.com,2024-04-01,Full-Time,${mgrId}`,
      );
    }

    expect(rows.length).toBe(101); // 1 header + 100 employee rows

    const csvContent = rows.join('\n');
    const summary = await importService.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: '100_rows_4_levels.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent),
    });

    expect(summary.totalRecords).toBe(100);
    expect(summary.validRecords).toBe(100);
    expect(summary.errorRecords).toBe(0);
    expect(summary.duplicateRecords).toBe(0);

    const allIssues = summary.rows.flatMap((r) => r.issues);
    expect(allIssues.length).toBe(0);
  });
});

describe('EmployeeImportService portal invitations (sendInvitations)', () => {
  const importRows = [
    {
      id: 'row_active',
      importId: 'imp_inv',
      rowNumber: 2,
      status: 'valid' as const,
      rawData: {
        _parsed: {
          employeeNumber: 'EMP-101',
          firstName: 'Asha',
          lastName: 'Rao',
          workEmail: 'asha@example.com',
          dateOfJoining: '2026-01-05',
          employmentType: 'full_time',
          employeeStatus: 'active',
          hierarchyDepth: 0,
        },
      },
    },
    {
      id: 'row_probation',
      importId: 'imp_inv',
      rowNumber: 3,
      status: 'valid' as const,
      rawData: {
        _parsed: {
          employeeNumber: 'EMP-102',
          firstName: 'Bala',
          workEmail: 'bala@example.com',
          dateOfJoining: '2026-01-05',
          employmentType: 'full_time',
          employeeStatus: 'probation',
          hierarchyDepth: 0,
        },
      },
    },
    {
      id: 'row_pending',
      importId: 'imp_inv',
      rowNumber: 4,
      status: 'valid' as const,
      rawData: {
        _parsed: {
          employeeNumber: 'EMP-103',
          firstName: 'Chitra',
          workEmail: 'chitra@example.com',
          dateOfJoining: '2026-03-01',
          employmentType: 'full_time',
          employeeStatus: 'pending_activation',
          hierarchyDepth: 0,
        },
      },
    },
  ];

  let repo: Partial<EmployeeImportRepository>;
  let mockDb: {
    insert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
  };
  let insertedEmployees: Array<{ id: string; email: string }>;
  let transport: EmailTransport & { send: ReturnType<typeof vi.fn> };
  let email: EmailService;
  let sendSpy: MockInstance<(message: EmailMessage) => Promise<void>>;
  let provisionUser: Mock<typeof provisionUserForEmployee>;

  const buildService = (storedOptions: Record<string, unknown>) => {
    repo = {
      getImportById: vi.fn().mockResolvedValue({
        id: 'imp_inv',
        status: 'validated',
        totalRecords: importRows.length,
        options: storedOptions,
      }),
      getImportRows: vi.fn().mockResolvedValue(importRows),
      updateImport: vi.fn().mockResolvedValue(undefined),
      updateImportRowStatus: vi.fn().mockResolvedValue(undefined),
    };
    return new EmployeeImportService(
      repo as unknown as EmployeeImportRepository,
      mockDb,
      email,
      provisionUser,
    );
  };

  beforeEach(() => {
    insertedEmployees = [];
    mockDb = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockImplementation((val) => {
          if (val?.email) insertedEmployees.push({ id: val.id, email: val.email });
          return Promise.resolve();
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
      }),
      delete: vi.fn(),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ name: 'Acme Corp' }]),
          }),
        }),
      }),
    };
    transport = { send: vi.fn().mockResolvedValue(undefined) };
    email = new EmailService(undefined, transport);
    sendSpy = vi.spyOn(email, 'send');
    provisionUser = vi
      .fn<typeof provisionUserForEmployee>()
      .mockImplementation((_t, _c, emp) => Promise.resolve(`usr_${emp.id}`));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('sends no invitations and provisions no users when sendInvitations is false', async () => {
    const service = buildService({ sendInvitations: false });
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv', {
      sendInvitations: false,
    });

    expect(res.importedRecords).toBe(3);
    expect(provisionUser).not.toHaveBeenCalled();
    expect(sendSpy).not.toHaveBeenCalled();
    expect(transport.send).not.toHaveBeenCalled();
    expect(res.invitationsRequested).toBe(false);
    expect(res.invitationsSent).toBe(0);
    expect(res.invitationsFailed).toBe(0);
    expect(res.invitationsSkipped).toBe(0);
    expect(res.invitationFailures).toEqual([]);
  });

  it('defaults to no invitations when the option was never set', async () => {
    const service = buildService({});
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv');

    expect(res.importedRecords).toBe(3);
    expect(provisionUser).not.toHaveBeenCalled();
    expect(sendSpy).not.toHaveBeenCalled();
    expect(res.invitationsRequested).toBe(false);
  });

  it('provisions a user and emails each eligible imported employee when sendInvitations is true', async () => {
    // Options stored at validation time drive processing, as in the real flow.
    const service = buildService({ sendInvitations: true });
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv');

    expect(res.importedRecords).toBe(3);
    expect(res.status).toBe('completed');

    const activeEmp = insertedEmployees.find((e) => e.email === 'asha@example.com');
    const probationEmp = insertedEmployees.find((e) => e.email === 'bala@example.com');
    expect(provisionUser).toHaveBeenCalledTimes(2);
    expect(provisionUser).toHaveBeenCalledWith('tenant_1', 'comp_1', {
      id: activeEmp?.id,
      email: 'asha@example.com',
      firstName: 'Asha',
      lastName: 'Rao',
    });
    expect(provisionUser).toHaveBeenCalledWith('tenant_1', 'comp_1', {
      id: probationEmp?.id,
      email: 'bala@example.com',
      firstName: 'Bala',
      lastName: null,
    });

    expect(sendSpy).toHaveBeenCalledTimes(2);
    const messages = transport.send.mock.calls.map(([m]) => m as EmailMessage);
    expect(messages.map((m) => m.to)).toEqual(['asha@example.com', 'bala@example.com']);
    expect(messages[0]?.subject).toContain('Acme Corp');
    expect(messages[0]?.text).toContain('Hello Asha');
    expect(messages[0]?.text).toContain('/login');
    expect(messages[0]?.text).toContain('asha@example.com');
    expect(messages[0]?.text).toContain('one-time code');
    expect(messages[0]?.text).not.toMatch(/password@/i);

    expect(res.invitationsRequested).toBe(true);
    expect(res.invitationsSent).toBe(2);
    expect(res.invitationsFailed).toBe(0);
    // pending_activation cannot pass the ESS gate, so it is not invited.
    expect(res.invitationsSkipped).toBe(1);
    expect(res.message).toContain('2 portal invitations sent');
  });

  it('keeps the employee imported and reports the failure when email delivery fails', async () => {
    transport.send.mockImplementation((m: EmailMessage) =>
      m.to === 'bala@example.com'
        ? Promise.reject(new Error('SMTP connection refused'))
        : Promise.resolve(),
    );
    const service = buildService({});
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv', {
      sendInvitations: true,
    });

    expect(res.importedRecords).toBe(3);
    expect(res.errorRecords).toBe(0);
    expect(res.status).toBe('completed');
    expect(repo.updateImportRowStatus).toHaveBeenCalledWith('row_probation', 'imported');
    expect(repo.updateImportRowStatus).not.toHaveBeenCalledWith(expect.anything(), 'error');
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(repo.updateImport).toHaveBeenLastCalledWith(
      'imp_inv',
      expect.objectContaining({ importedRecords: 3, status: 'completed' }),
    );

    expect(res.invitationsSent).toBe(1);
    expect(res.invitationsFailed).toBe(1);
    expect(res.invitationFailures).toEqual([
      {
        employeeId: insertedEmployees.find((e) => e.email === 'bala@example.com')?.id,
        employeeNumber: 'EMP-102',
        workEmail: 'bala@example.com',
        stage: 'email',
        reason: 'Invitation email could not be delivered.',
      },
    ]);
    // Transport error detail stays in server logs, not in the API response.
    expect(JSON.stringify(res)).not.toContain('SMTP connection refused');
    expect(res.message).toContain('1 failed');
  });

  it('keeps the employee imported and skips the email when user provisioning fails', async () => {
    provisionUser.mockImplementation((_t, _c, emp) =>
      emp.email === 'asha@example.com'
        ? Promise.reject(new Error('Duplicate entry for key users.email'))
        : Promise.resolve('usr_ok'),
    );
    const service = buildService({ sendInvitations: true });
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv');

    expect(res.importedRecords).toBe(3);
    expect(repo.updateImportRowStatus).toHaveBeenCalledWith('row_active', 'imported');
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect((transport.send.mock.calls[0]?.[0] as EmailMessage).to).toBe('bala@example.com');

    expect(res.invitationsSent).toBe(1);
    expect(res.invitationsFailed).toBe(1);
    expect(res.invitationFailures[0]).toMatchObject({
      workEmail: 'asha@example.com',
      stage: 'provisioning',
      reason: 'Portal account could not be created.',
    });
    expect(JSON.stringify(res)).not.toContain('Duplicate entry');
  });

  it('reports a provisioning failure when no user could be created', async () => {
    provisionUser.mockResolvedValue(null);
    const service = buildService({ sendInvitations: true });
    const res = await service.processImport('tenant_1', 'comp_1', 'user_1', 'imp_inv');

    expect(res.importedRecords).toBe(3);
    expect(transport.send).not.toHaveBeenCalled();
    expect(res.invitationsSent).toBe(0);
    expect(res.invitationsFailed).toBe(2);
    expect(res.invitationFailures.every((f) => f.stage === 'provisioning')).toBe(true);
  });
});

describe('EmployeeImportService header mapping', () => {
  type PersistedImportRow = { rawData: { _parsed: ParsedEmployeeRow } };

  const createService = () => {
    const repo = {
      createImport: vi.fn().mockImplementation((data) => Promise.resolve({ ...data })),
      createImportRows: vi.fn<(rows: PersistedImportRow[]) => Promise<void>>(),
    };
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
      }),
    };
    const service = new EmployeeImportService(repo as unknown as EmployeeImportRepository, db);
    return { repo, service };
  };

  const validateCsv = (service: EmployeeImportService, lines: string[]) => {
    const csv = lines.join('\n');
    return service.validateImportFile('tenant_1', 'comp_1', 'user_1', {
      fileName: 'headers.csv',
      fileFormat: 'csv',
      fileSize: Buffer.byteLength(csv),
      buffer: Buffer.from(csv),
    });
  };

  it('keeps the employee phone and sets the emergency contact phone when both columns are present', async () => {
    const { repo, service } = createService();

    // "Phone Number" comes first, so a mis-mapped "Emergency Contact Number"
    // would overwrite it (columns are applied in order). Phone numbers are
    // spaced so ExcelJS's CSV reader keeps them as text rather than numbers.
    const summary = await validateCsv(service, [
      'First Name,Work Email,Date of Joining,Employment Type,Phone Number,Emergency Contact Name,Emergency Contact Number,Relationship',
      'Arun,arun@example.com,2026-01-15,Full-Time,+91 98765 43210,Pooja Sharma,+91 98765 43211,Spouse',
    ]);

    expect(summary.rows).toHaveLength(1);
    expect(summary.rows[0]?.status).toBe('valid');
    expect(summary.rows[0]?.rawData).toMatchObject({
      phone: '+91 98765 43210',
      emergencyContactName: 'Pooja Sharma',
      emergencyContactPhone: '+91 98765 43211',
      emergencyContactRelationship: 'Spouse',
    });

    // The persisted parsed payload is what processImport() writes to the
    // employee record and the employee's emergency contact.
    const parsed = repo.createImportRows.mock.calls[0]?.[0][0]?.rawData._parsed;
    expect(parsed?.phone).toBe('+91 98765 43210');
    expect(parsed?.emergencyContactName).toBe('Pooja Sharma');
    expect(parsed?.emergencyContactPhone).toBe('+91 98765 43211');
    expect(parsed?.emergencyContactRelationship).toBe('Spouse');
  });

  it.each([
    ['Emergency Contact Number', 'emergencyContactPhone'],
    ['Emergency Contact Phone', 'emergencyContactPhone'],
    ['Emergency Phone', 'emergencyContactPhone'],
    ['Emergency Mobile', 'emergencyContactPhone'],
    ['Emergency Contact', 'emergencyContactPhone'],
    ['Emergency Contact Name', 'emergencyContactName'],
    ['Emergency Name', 'emergencyContactName'],
    ['Emergency Contact Relationship', 'emergencyContactRelationship'],
    // An unrecognised emergency column must not land on the employee's own field.
    ['Emergency Contact City', 'emergencycontactcity'],
    ['Phone Number', 'phone'],
    ['Phone', 'phone'],
    ['Mobile', 'phone'],
    ['Contact Number', 'phone'],
  ])('maps the "%s" header to %s', async (header, key) => {
    const { service } = createService();
    const summary = await validateCsv(service, [
      `First Name,Work Email,${header}`,
      'Arun,arun@example.com,+91 98765 43211',
    ]);

    expect(summary.rows[0]?.rawData).toEqual({
      firstName: 'Arun',
      workEmail: 'arun@example.com',
      [key]: '+91 98765 43211',
    });
  });

  const templates: Array<['basic' | 'complete', TemplateColumnDef[]]> = [
    ['basic', BASIC_TEMPLATE_COLUMNS],
    ['complete', COMPLETE_TEMPLATE_COLUMNS],
  ];

  describe.each(templates)('official %s template round-trip', (type, columns) => {
    let rawData: Record<string, unknown> = {};

    beforeAll(async () => {
      // Generate the real template (headers + sample row of example values)
      // and feed it straight back into the importer.
      const orgRepo = {
        getMasters: vi.fn().mockResolvedValue({
          departments: [],
          designations: [],
          locations: [],
          companies: [],
        }),
      };
      const templateService = new EmployeeTemplateService(
        orgRepo as unknown as ConstructorParameters<typeof EmployeeTemplateService>[0],
      );
      const workbook = await templateService.generateWorkbook('tenant_1', 'comp_1', type);
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const { service } = createService();
      const summary = await service.validateImportFile('tenant_1', 'comp_1', 'user_1', {
        fileName: `template-${type}.xlsx`,
        fileFormat: 'xlsx',
        fileSize: buffer.length,
        buffer,
      });
      rawData = summary.rows[0]?.rawData ?? {};
    });

    it.each(columns)('maps $header to $key', ({ key, example }) => {
      expect(rawData[key]).toBe(example);
    });

    it('maps every template column to its own distinct field', () => {
      expect(Object.keys(rawData).sort()).toEqual(columns.map((c) => c.key).sort());
    });
  });
});
