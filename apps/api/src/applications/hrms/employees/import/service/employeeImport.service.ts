import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { eq, and, or } from 'drizzle-orm';
import { getDb } from '../../../../../db/connection.js';
import {
  employees,
  employeePersonalDetails,
  employeeEmergencyContacts,
  departments,
  designations,
  locations,
  companies,
} from '../../../../../db/schema.js';
import { EmployeeImportRepository } from '../repository/employeeImport.repository.js';
import { workforceSettingsService } from '../../../workforce/service/workforceSettings.service.js';
import { provisionUserForEmployee } from '../../service/employeeUserBridge.service.js';
import { emailService, EmailService } from '../../../../../platform/email/service/email.service.js';
import { BadRequestError, NotFoundError } from '../../../../../app/errors/AppError.js';
import {
  cleanSmartPlaceholder,
  normalizeSmartDate,
  resolveSmartHeaders,
} from './smartImportHelper.js';
import type {
  ImportOptions,
  ImportIssue,
  ImportInvitationFailure,
  ParsedEmployeeRow,
  ValidationSummary,
  ProcessImportResult,
} from '../types/employeeImport.types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_REGEX = /^[+]?[\d\s\-().]{7,25}$/;

/**
 * Employment statuses that may sign in to Employee Self-Service. The ESS
 * gate (`auth.middleware`) rejects `pending_activation`, so inviting those
 * employees would send a sign-in link they cannot use yet.
 */
const INVITATION_ELIGIBLE_STATUSES = new Set(['active', 'probation']);

/** An employee row this run inserted, kept for the invitation pass. */
interface ImportedEmployee {
  id: string;
  employeeNumber: string;
  email: string;
  firstName: string;
  lastName: string | null;
  employmentStatus: string;
}

interface InvitationOutcome {
  sent: number;
  failed: number;
  skipped: number;
  failures: ImportInvitationFailure[];
}

export class EmployeeImportService {
  constructor(
    private readonly repo = new EmployeeImportRepository(),
    private readonly customDb?: any,
    private readonly email: EmailService = emailService,
    private readonly provisionUser: typeof provisionUserForEmployee = provisionUserForEmployee,
  ) {}

  private get db() {
    return this.customDb || getDb();
  }

  /**
   * Parses and validates an uploaded XLSX or CSV file buffer.
   */
  async validateImportFile(
    tenantId: string,
    companyId: string,
    userId: string | undefined,
    file: {
      fileName: string;
      fileFormat: 'xlsx' | 'csv';
      fileSize: number;
      buffer: Buffer;
    },
    options: ImportOptions = {
      skipDuplicates: true,
      sendInvitations: false,
      autoGenerateId: false,
    },
  ): Promise<ValidationSummary> {
    if (file.fileSize > 10 * 1024 * 1024) {
      throw new BadRequestError('File size exceeds the maximum allowed limit of 10 MB.');
    }

    const workbook = new ExcelJS.Workbook();
    try {
      if (file.fileFormat === 'csv') {
        const { Readable } = await import('node:stream');
        const stream = Readable.from(file.buffer);
        // Keep every CSV cell as the text the customer wrote. ExcelJS's
        // default mapper converts numeric-looking text to numbers (dropping a
        // phone's leading "+" and leading zeros in IDs / postal codes) and
        // date-looking text to local-midnight Dates (which toISOString() below
        // shifts a day early on servers east of UTC). Values are validated as
        // text further down, exactly like the string cells of the XLSX template.
        await workbook.csv.read(stream, {
          map: (datum: string) => (datum === '' ? null : datum),
        });
      } else {
        // ExcelJS load expects Buffer
        await workbook.xlsx.load(
          file.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
        );
      }
    } catch {
      throw new BadRequestError(
        'Unable to read the uploaded employee file. Please ensure it is a valid XLSX or CSV file.',
      );
    }

    // Sheet 1: Prefer 'Employee Data' or the first worksheet
    const worksheet = workbook.getWorksheet('Employee Data') || workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount < 2) {
      throw new BadRequestError('The uploaded file contains no employee records.');
    }

    // 1. Map and validate headers
    let headerRowIndex = 1;
    let headerMap = new Map<number, string>();
    if (options.smartImport) {
      const resolved = await resolveSmartHeaders(tenantId, companyId, worksheet, (h) =>
        this.normalizeHeader(h),
      );
      headerRowIndex = resolved.headerRowIndex;
      headerMap = resolved.headerMap;
    } else {
      const headerRow = worksheet.getRow(1);
      headerRow.eachCell((cell, colNumber) => {
        const headerText = cell.value ? String(cell.value).trim().toLowerCase() : '';
        if (headerText) {
          headerMap.set(colNumber, this.normalizeHeader(headerText));
        }
      });
    }

    const mappedKeys = Array.from(headerMap.values());
    if (
      (!mappedKeys.includes('firstName') && !mappedKeys.includes('fullName')) ||
      (!mappedKeys.includes('workEmail') && !mappedKeys.includes('dateOfJoining'))
    ) {
      throw new BadRequestError(
        'Required column headers are missing. Please use the official BEZENT employee template.',
      );
    }

    // 2. Fetch company reference data for Tier 4 validation
    const [deptList, desigList, locList, existingEmps] = await Promise.all([
      this.db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(
          and(
            eq(departments.tenantId, tenantId),
            eq(departments.companyId, companyId),
            eq(departments.status, 'active'),
          ),
        ),
      this.db
        .select({ id: designations.id, name: designations.name })
        .from(designations)
        .where(
          and(
            eq(designations.tenantId, tenantId),
            eq(designations.companyId, companyId),
            eq(designations.status, 'active'),
          ),
        ),
      this.db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(
          and(
            eq(locations.tenantId, tenantId),
            eq(locations.companyId, companyId),
            eq(locations.status, 'active'),
          ),
        ),
      this.db
        .select({
          id: employees.id,
          employeeNumber: employees.employeeNumber,
          email: employees.email,
        })
        .from(employees)
        .where(and(eq(employees.tenantId, tenantId), eq(employees.companyId, companyId))),
    ]);

    const deptMap = new Map<string, string>(
      (deptList || [])
        .filter((d: { id: string; name?: string }) => Boolean(d?.name))
        .map((d: { id: string; name: string }) => [d.name.trim().toLowerCase(), d.id]),
    );
    const desigMap = new Map<string, string>(
      (desigList || [])
        .filter((d: { id: string; name?: string }) => Boolean(d?.name))
        .map((d: { id: string; name: string }) => [d.name.trim().toLowerCase(), d.id]),
    );
    const locMap = new Map<string, string>(
      (locList || [])
        .filter((l: { id: string; name?: string }) => Boolean(l?.name))
        .map((l: { id: string; name: string }) => [l.name.trim().toLowerCase(), l.id]),
    );
    const existingEmpNumbers = new Set(
      (existingEmps || [])
        .filter((e: { employeeNumber?: string }) => Boolean(e?.employeeNumber))
        .map((e: { employeeNumber: string }) => e.employeeNumber.trim().toLowerCase()),
    );
    const existingEmails = new Set(
      (existingEmps || [])
        .filter((e: { email?: string }) => Boolean(e?.email))
        .map((e: { email: string }) => e.email.trim().toLowerCase()),
    );

    // Internal duplicate tracking
    const seenFileEmpNumbers = new Set<string>();
    const seenFileEmails = new Set<string>();

    const parsedRows: ParsedEmployeeRow[] = [];
    let rowNumberCounter = 0;

    for (let r = headerRowIndex + 1; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const rowData: Record<string, unknown> = {};
      let hasData = false;

      headerMap.forEach((key, colNumber) => {
        const cell = row.getCell(colNumber);
        let val = cell.value;
        if (val !== null && val !== undefined) {
          if (typeof val === 'object' && 'text' in val) {
            val = (val as { text: string }).text;
          } else if (val instanceof Date) {
            val = val.toISOString().slice(0, 10);
          }
          const strVal = String(val).trim();
          if (strVal.length > 0) {
            hasData = true;
            rowData[key] = strVal;
          }
        }
      });

      if (!hasData) continue;
      rowNumberCounter++;

      if (rowNumberCounter > 1000) {
        throw new BadRequestError(
          'File exceeds maximum limit of 1,000 employee records per import.',
        );
      }

      const issues: ImportIssue[] = [];

      // Extract raw strings
      let firstName = String(rowData.firstName || '').trim();
      const middleName = rowData.middleName ? String(rowData.middleName).trim() : undefined;
      let lastName = rowData.lastName ? String(rowData.lastName).trim() : undefined;
      if (!firstName && rowData.fullName) {
        const parts = String(rowData.fullName).trim().split(/\s+/);
        firstName = parts[0] || '';
        if (!lastName && parts.length > 1) {
          lastName = parts.slice(1).join(' ');
        }
      }
      const workEmail = String(rowData.workEmail || '').trim();
      const rawPhone = rowData.phone ? String(rowData.phone).trim() : undefined;
      const phone = options.smartImport ? cleanSmartPlaceholder(rawPhone) : rawPhone;
      const rawEmpNo = rowData.employeeNumber ? String(rowData.employeeNumber).trim() : undefined;
      const employeeNumber = options.smartImport ? cleanSmartPlaceholder(rawEmpNo) : rawEmpNo;
      const rawDoj = String(rowData.dateOfJoining || '').trim();
      const dateOfJoining = options.smartImport ? normalizeSmartDate(rawDoj) : rawDoj;
      const employmentTypeRaw = String(rowData.employmentType || 'full_time').trim();
      const employeeStatusRaw = String(rowData.employeeStatus || 'active').trim();
      const departmentName = rowData.department ? String(rowData.department).trim() : undefined;
      const designationName = rowData.designation ? String(rowData.designation).trim() : undefined;
      const locationName = rowData.workLocation ? String(rowData.workLocation).trim() : undefined;
      const reportingManagerId = rowData.reportingManagerId
        ? String(rowData.reportingManagerId).trim()
        : undefined;
      const personalEmail = rowData.personalEmail
        ? String(rowData.personalEmail).trim()
        : undefined;
      const postalCode = rowData.postalCode ? String(rowData.postalCode).trim() : undefined;

      // Tier 1 & 2: Required Field Validation
      if (!firstName) {
        issues.push({
          category: 'required',
          field: 'First Name',
          message: 'First name is required.',
        });
      }
      if (!dateOfJoining) {
        issues.push({
          category: 'required',
          field: 'Date of Joining',
          message: 'Date of joining is required.',
        });
      }
      if (!employmentTypeRaw) {
        issues.push({
          category: 'required',
          field: 'Employment Type',
          message: 'Employment type is required.',
        });
      }
      if (!workEmail) {
        issues.push({
          category: 'required',
          field: 'Work Email',
          message: 'Work email is required.',
        });
      }

      // Format Validations
      if (workEmail && !EMAIL_REGEX.test(workEmail)) {
        issues.push({
          category: 'format',
          field: 'Work Email',
          message: 'Invalid email address format.',
        });
      }
      if (personalEmail && !EMAIL_REGEX.test(personalEmail)) {
        issues.push({
          category: 'format',
          field: 'Personal Email',
          message: 'Invalid personal email format.',
        });
      }
      if (phone && !PHONE_REGEX.test(phone)) {
        issues.push({
          category: 'format',
          field: 'Phone Number',
          message: 'Invalid phone number format.',
        });
      }
      if (dateOfJoining && !DATE_REGEX.test(dateOfJoining)) {
        issues.push({
          category: 'format',
          field: 'Date of Joining',
          message: 'Date of joining must follow YYYY-MM-DD.',
        });
      }
      if (postalCode && postalCode.length > 20) {
        issues.push({
          category: 'format',
          field: 'Postal Code',
          message: 'Invalid postal code length.',
        });
      }

      // Tier 3: Duplicate Validations
      let isDuplicate = false;
      if (workEmail) {
        const lowerEmail = workEmail.toLowerCase();
        if (seenFileEmails.has(lowerEmail)) {
          issues.push({
            category: 'duplicate',
            field: 'Work Email',
            message: 'Duplicate work email in uploaded file.',
          });
          isDuplicate = true;
        } else if (existingEmails.has(lowerEmail)) {
          issues.push({
            category: 'duplicate',
            field: 'Work Email',
            message: 'Employee with this work email already exists.',
          });
          isDuplicate = true;
        }
        seenFileEmails.add(lowerEmail);
      }

      if (employeeNumber) {
        const lowerEmpNo = employeeNumber.toLowerCase();
        if (seenFileEmpNumbers.has(lowerEmpNo)) {
          issues.push({
            category: 'duplicate',
            field: 'Employee ID',
            message: 'Duplicate Employee ID in uploaded file.',
          });
          isDuplicate = true;
        } else if (existingEmpNumbers.has(lowerEmpNo)) {
          issues.push({
            category: 'duplicate',
            field: 'Employee ID',
            message: 'Employee with this ID already exists.',
          });
          isDuplicate = true;
        }
        seenFileEmpNumbers.add(lowerEmpNo);
      }

      // Tier 4: Reference Validations
      let departmentId: string | null = null;
      if (departmentName) {
        departmentId = deptMap.get(departmentName.toLowerCase()) ?? null;
        if (!departmentId) {
          issues.push({
            category: 'reference',
            field: 'Department',
            message: `Department '${departmentName}' not found.`,
          });
        }
      }

      let designationId: string | null = null;
      if (designationName) {
        designationId = desigMap.get(designationName.toLowerCase()) ?? null;
        if (!designationId) {
          issues.push({
            category: 'reference',
            field: 'Designation',
            message: `Designation '${designationName}' not found.`,
          });
        }
      }

      let locationId: string | null = null;
      if (locationName) {
        locationId = locMap.get(locationName.toLowerCase()) ?? null;
        if (!locationId) {
          issues.push({
            category: 'reference',
            field: 'Work Location',
            message: `Work location '${locationName}' not found.`,
          });
        }
      }

      const resolvedReportingManagerId: string | null = null;

      // Normalize employment type
      const normalizedEmploymentType = this.normalizeEmploymentType(employmentTypeRaw);
      const normalizedStatus = this.normalizeEmployeeStatus(employeeStatusRaw);

      let rowStatus: 'valid' | 'error' | 'duplicate' = 'valid';
      if (isDuplicate) {
        rowStatus = 'duplicate';
      } else if (issues.length > 0) {
        rowStatus = 'error';
      }

      parsedRows.push({
        rowNumber: r,
        employeeNumber,
        firstName,
        middleName,
        lastName,
        workEmail,
        personalEmail,
        phone,
        gender: rowData.gender ? String(rowData.gender).trim() : undefined,
        dateOfBirth: rowData.dateOfBirth
          ? options.smartImport
            ? normalizeSmartDate(String(rowData.dateOfBirth).trim())
            : String(rowData.dateOfBirth).trim()
          : undefined,
        dateOfJoining,
        employmentType: normalizedEmploymentType,
        employeeStatus: normalizedStatus,
        department: departmentName,
        designation: designationName,
        workLocation: locationName,
        jobLevel: rowData.jobLevel ? String(rowData.jobLevel).trim() : undefined,
        reportingManagerId,
        probationStartDate: rowData.probationStartDate
          ? String(rowData.probationStartDate).trim()
          : undefined,
        probationEndDate: rowData.probationEndDate
          ? String(rowData.probationEndDate).trim()
          : undefined,
        confirmationDate: rowData.confirmationDate
          ? String(rowData.confirmationDate).trim()
          : undefined,
        contractStartDate: rowData.contractStartDate
          ? String(rowData.contractStartDate).trim()
          : undefined,
        contractEndDate: rowData.contractEndDate
          ? String(rowData.contractEndDate).trim()
          : undefined,
        addressLine1: rowData.addressLine1 ? String(rowData.addressLine1).trim() : undefined,
        addressLine2: rowData.addressLine2 ? String(rowData.addressLine2).trim() : undefined,
        city: rowData.city ? String(rowData.city).trim() : undefined,
        state: rowData.state ? String(rowData.state).trim() : undefined,
        country: rowData.country ? String(rowData.country).trim() : undefined,
        postalCode,
        emergencyContactName: rowData.emergencyContactName
          ? String(rowData.emergencyContactName).trim()
          : undefined,
        emergencyContactPhone: rowData.emergencyContactPhone
          ? options.smartImport
            ? cleanSmartPlaceholder(String(rowData.emergencyContactPhone).trim())
            : String(rowData.emergencyContactPhone).trim()
          : undefined,
        emergencyContactRelationship: rowData.emergencyContactRelationship
          ? String(rowData.emergencyContactRelationship).trim()
          : undefined,
        skills: rowData.skills ? String(rowData.skills).trim() : undefined,
        notes: rowData.notes ? String(rowData.notes).trim() : undefined,
        status: rowStatus,
        issues,
        rawData: rowData,
        departmentId,
        designationId,
        locationId,
        resolvedReportingManagerId,
      });
    }

    if (parsedRows.length === 0) {
      throw new BadRequestError('The uploaded file contains no employee records.');
    }

    // ── Phase 2: Reporting Manager Validation & Graph Analysis ──
    const fileEmpMap = new Map<string, ParsedEmployeeRow>();
    const fileEmpRowsByNumber = new Map<string, ParsedEmployeeRow[]>();

    for (const r of parsedRows) {
      if (r.employeeNumber) {
        const lowerEmp = r.employeeNumber.trim().toLowerCase();
        fileEmpMap.set(lowerEmp, r);
        const list = fileEmpRowsByNumber.get(lowerEmp) || [];
        list.push(r);
        fileEmpRowsByNumber.set(lowerEmp, list);
      }
    }

    const existingEmpNumberMap = new Map<string, string>();
    for (const e of existingEmps) {
      existingEmpNumberMap.set(e.employeeNumber.trim().toLowerCase(), e.id);
      existingEmpNumberMap.set(e.id, e.id);
    }

    // Step 2.1: Individual Manager Reference & Cycle Validations
    for (const row of parsedRows) {
      if (!row.reportingManagerId) continue;
      const mgrRef = row.reportingManagerId.trim();
      const mgrLower = mgrRef.toLowerCase();
      const curEmpNoLower = row.employeeNumber ? row.employeeNumber.trim().toLowerCase() : '';

      // 1. Self-reporting check
      if (curEmpNoLower && mgrLower === curEmpNoLower) {
        row.issues.push({
          category: 'reference',
          field: 'Reporting Manager ID',
          message: 'An employee cannot be their own reporting manager.',
        });
        row.status = 'error';
        continue;
      }

      // 2. Existence check: in DB or in File
      const inDbId = existingEmpNumberMap.get(mgrLower);
      const inFileRows = fileEmpRowsByNumber.get(mgrLower);
      const inFileRow = inFileRows && inFileRows.length === 1 ? inFileRows[0] : undefined;

      if (!inDbId && !inFileRow) {
        row.issues.push({
          category: 'reference',
          field: 'Reporting Manager ID',
          message: `Reporting manager '${mgrRef}' not found.`,
        });
        row.status = 'error';
        continue;
      }

      // If in DB, store resolved ID
      if (inDbId) {
        row.resolvedReportingManagerId = inDbId;
        row.hierarchyDepth = 1;
      }

      // 3. Circular chain check for in-file manager references
      if (inFileRow) {
        row.inFileManagerEmployeeNumber = inFileRow.employeeNumber;
        const chainPath: string[] = [
          row.employeeNumber ? row.employeeNumber.trim() : `Row ${row.rowNumber}`,
        ];
        const visitedInChain = new Set<string>([
          row.employeeNumber ? curEmpNoLower : `row_${row.rowNumber}`,
        ]);

        let currStep: ParsedEmployeeRow | undefined = inFileRow;
        let cycleDetected = false;

        while (currStep) {
          const stepEmpNo = currStep.employeeNumber
            ? currStep.employeeNumber.trim()
            : `Row ${currStep.rowNumber}`;
          const stepEmpNoLower = stepEmpNo.toLowerCase();
          chainPath.push(stepEmpNo);

          if (visitedInChain.has(stepEmpNoLower)) {
            cycleDetected = true;
            break;
          }
          visitedInChain.add(stepEmpNoLower);

          if (!currStep.reportingManagerId) break;
          const nextMgrLower = currStep.reportingManagerId.trim().toLowerCase();
          currStep = fileEmpMap.get(nextMgrLower);
        }

        if (cycleDetected) {
          row.issues.push({
            category: 'reference',
            field: 'Reporting Manager ID',
            message: `Circular reporting chain detected (${chainPath.join(' -> ')}).`,
          });
          row.status = 'error';
          continue;
        }
      }
    }

    // Step 2.2: Manager Row Validation Failure Propagation
    // If a manager's own row fails validation, report its dependents as
    // "Reporting manager row N failed validation" instead of "not found".
    let propagated = true;
    while (propagated) {
      propagated = false;
      for (const row of parsedRows) {
        if (!row.reportingManagerId) continue;
        const mgrLower = row.reportingManagerId.trim().toLowerCase();
        const inFileRow = fileEmpMap.get(mgrLower);

        if (
          inFileRow &&
          (inFileRow.status === 'error' ||
            inFileRow.status === 'duplicate' ||
            inFileRow.issues.length > 0)
        ) {
          const alreadyHasManagerIssue = row.issues.some((i) => i.field === 'Reporting Manager ID');
          if (!alreadyHasManagerIssue) {
            row.issues.push({
              category: 'reference',
              field: 'Reporting Manager ID',
              message: `Reporting manager row ${inFileRow.rowNumber} failed validation.`,
            });
            row.status = 'error';
            propagated = true;
          }
        }
      }
    }

    // Step 2.3: Calculate hierarchy depth for topological sorting
    for (const row of parsedRows) {
      if (row.status !== 'valid') continue;
      if (!row.reportingManagerId) {
        row.hierarchyDepth = 0;
        continue;
      }
      let depth = 0;
      let curr: ParsedEmployeeRow | undefined = row;
      const seen = new Set<number>();
      while (curr && curr.reportingManagerId) {
        if (seen.has(curr.rowNumber)) break;
        seen.add(curr.rowNumber);
        depth++;
        const mgrLower = curr.reportingManagerId.trim().toLowerCase();
        curr = fileEmpMap.get(mgrLower);
      }
      row.hierarchyDepth = depth;
    }

    const totalRecords = parsedRows.length;
    const validRecords = parsedRows.filter((r) => r.status === 'valid').length;
    const duplicateRecords = parsedRows.filter((r) => r.status === 'duplicate').length;
    const errorRecords = parsedRows.filter((r) => r.status === 'error').length;

    // Create import record in DB
    const importId = `imp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    await this.repo.createImport({
      id: importId,
      tenantId,
      companyId,
      fileName: file.fileName,
      fileFormat: file.fileFormat,
      fileSize: file.fileSize,
      totalRecords,
      validRecords,
      errorRecords,
      duplicateRecords,
      importedRecords: 0,
      status: 'validated',
      options,
      createdByUserId: userId ?? null,
    });

    // Create row records
    const rowRecords = parsedRows.map((r) => ({
      id: `impr_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`,
      importId,
      rowNumber: r.rowNumber,
      employeeName: r.lastName ? `${r.firstName} ${r.lastName}` : r.firstName,
      employeeNumber: r.employeeNumber ?? null,
      workEmail: r.workEmail,
      status: r.status,
      issues: r.issues,
      rawData: { ...r.rawData, _parsed: r },
    }));

    await this.repo.createImportRows(rowRecords);

    return {
      id: importId,
      fileName: file.fileName,
      fileFormat: file.fileFormat,
      fileSize: file.fileSize,
      totalRecords,
      validRecords,
      errorRecords,
      duplicateRecords,
      status: 'validated',
      options,
      rows: parsedRows.map((r) => ({
        rowNumber: r.rowNumber,
        employeeName: r.lastName ? `${r.firstName} ${r.lastName}` : r.firstName,
        employeeNumber: r.employeeNumber,
        workEmail: r.workEmail,
        department: r.department,
        designation: r.designation,
        workLocation: r.workLocation,
        status: r.status,
        issues: r.issues,
        rawData: r.rawData,
      })),
    };
  }

  /**
   * Processes the validated batch and creates employees in MySQL.
   */
  async processImport(
    tenantId: string,
    companyId: string,
    _userId: string | undefined,
    importId: string,
    optionsOverride?: ImportOptions,
  ): Promise<ProcessImportResult> {
    const importRecord = await this.repo.getImportById(tenantId, companyId, importId);
    if (!importRecord) {
      throw new NotFoundError(`Import batch '${importId}' not found.`);
    }

    if (importRecord.status === 'completed' || importRecord.status === 'processing') {
      throw new BadRequestError(`Import batch is already ${importRecord.status}.`);
    }

    const options: ImportOptions = {
      ...(importRecord.options ?? {}),
      ...(optionsOverride ?? {}),
    };

    await this.repo.updateImport(importId, { status: 'processing' });

    const rows = await this.repo.getImportRows(importId);
    let importedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    const validRows = rows.filter((r) => r.status === 'valid');
    // Sort valid rows by hierarchy depth so managers land in earlier or same batch
    validRows.sort((a, b) => {
      const depthA = (a.rawData as { _parsed?: ParsedEmployeeRow })?._parsed?.hierarchyDepth ?? 0;
      const depthB = (b.rawData as { _parsed?: ParsedEmployeeRow })?._parsed?.hierarchyDepth ?? 0;
      return depthA - depthB;
    });

    const BATCH_SIZE = 50;
    const insertedEmpIdByNumber = new Map<string, string>();
    const insertedEmpIdByRowId = new Map<string, string>();
    const importedEmployees: ImportedEmployee[] = [];

    // 1. Process non-valid rows
    for (const row of rows) {
      if (row.status === 'duplicate') {
        skippedCount++;
        await this.repo.updateImportRowStatus(row.id, 'skipped');
      } else if (row.status === 'error') {
        errorCount++;
      }
    }

    // 2. Process valid rows in batches of BATCH_SIZE
    for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
      const batch = validRows.slice(i, i + BATCH_SIZE);
      for (const row of batch) {
        try {
          const rawParsed = (row.rawData as { _parsed?: ParsedEmployeeRow })?._parsed;
          if (!rawParsed) {
            throw new Error('Parsed employee payload missing');
          }

          let employeeNumber = rawParsed.employeeNumber;
          if (!employeeNumber || options.autoGenerateId) {
            const reserved = await workforceSettingsService.reserveNextEmployeeId(
              tenantId,
              companyId,
            );
            employeeNumber = reserved.nextId;
          }

          const empId = `emp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
          insertedEmpIdByNumber.set(employeeNumber.trim().toLowerCase(), empId);
          insertedEmpIdByRowId.set(row.id, empId);

          let initialManagerId = rawParsed.resolvedReportingManagerId ?? null;
          if (!initialManagerId && rawParsed.reportingManagerId) {
            const inMem = insertedEmpIdByNumber.get(
              rawParsed.reportingManagerId.trim().toLowerCase(),
            );
            if (inMem) {
              initialManagerId = inMem;
            }
          }

          await this.db.insert(employees).values({
            id: empId,
            tenantId,
            companyId,
            employeeNumber,
            firstName: rawParsed.firstName,
            lastName: rawParsed.lastName ?? null,
            email: rawParsed.workEmail,
            phone: rawParsed.phone ?? null,
            departmentId: rawParsed.departmentId ?? null,
            designationId: rawParsed.designationId ?? null,
            locationId: rawParsed.locationId ?? null,
            reportingManagerId: initialManagerId,
            joiningDate: rawParsed.dateOfJoining,
            probationEndDate: rawParsed.probationEndDate ?? null,
            confirmationDate: rawParsed.confirmationDate ?? null,
            contractEndDate: rawParsed.contractEndDate ?? null,
            employmentType: rawParsed.employmentType as
              'full_time' | 'part_time' | 'contract' | 'intern',
            employmentStatus: rawParsed.employeeStatus as
              'active' | 'probation' | 'pending_activation',
          });

          // Insert Personal details if any provided
          if (
            rawParsed.middleName ||
            rawParsed.gender ||
            rawParsed.dateOfBirth ||
            rawParsed.personalEmail ||
            rawParsed.addressLine1 ||
            rawParsed.city ||
            rawParsed.country
          ) {
            await this.db.insert(employeePersonalDetails).values({
              employeeId: empId,
              tenantId,
              companyId,
              middleName: rawParsed.middleName ?? null,
              gender: rawParsed.gender ?? null,
              dateOfBirth: rawParsed.dateOfBirth ?? null,
              personalEmail: rawParsed.personalEmail ?? null,
              addressStreet: rawParsed.addressLine1 ?? null,
              addressLine2: rawParsed.addressLine2 ?? null,
              addressCity: rawParsed.city ?? null,
              addressState: rawParsed.state ?? null,
              addressCountry: rawParsed.country ?? null,
              addressPostalCode: rawParsed.postalCode ?? null,
            });
          }

          // Insert Emergency contact if provided
          if (rawParsed.emergencyContactName || rawParsed.emergencyContactPhone) {
            await this.db.insert(employeeEmergencyContacts).values({
              id: `emc_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`,
              tenantId,
              companyId,
              employeeId: empId,
              priority: 'primary',
              name: rawParsed.emergencyContactName ?? 'Emergency Contact',
              relationship: rawParsed.emergencyContactRelationship ?? 'Other',
              phone: rawParsed.emergencyContactPhone ?? '',
            });
          }

          importedCount++;
          importedEmployees.push({
            id: empId,
            employeeNumber,
            email: rawParsed.workEmail,
            firstName: rawParsed.firstName,
            lastName: rawParsed.lastName ?? null,
            employmentStatus: rawParsed.employeeStatus,
          });
          await this.repo.updateImportRowStatus(row.id, 'imported');
        } catch {
          errorCount++;
          await this.repo.updateImportRowStatus(row.id, 'error');
        }
      }
    }

    // ── 3. Option (b): Final Link-Resolution Pass after all batches ──
    for (const row of validRows) {
      const empId = insertedEmpIdByRowId.get(row.id);
      if (!empId) continue;
      const rawParsed = (row.rawData as { _parsed?: ParsedEmployeeRow })?._parsed;
      if (!rawParsed?.reportingManagerId) continue;

      const mgrRef = rawParsed.reportingManagerId.trim();
      const mgrLower = mgrRef.toLowerCase();

      let targetManagerId = insertedEmpIdByNumber.get(mgrLower);
      if (!targetManagerId) {
        const [dbMgr] = await this.db
          .select({ id: employees.id })
          .from(employees)
          .where(
            and(
              eq(employees.tenantId, tenantId),
              eq(employees.companyId, companyId),
              or(eq(employees.employeeNumber, mgrRef), eq(employees.id, mgrRef)),
            ),
          )
          .limit(1);
        if (dbMgr) {
          targetManagerId = dbMgr.id;
        }
      }

      if (targetManagerId) {
        await this.db
          .update(employees)
          .set({ reportingManagerId: targetManagerId })
          .where(
            and(
              eq(employees.id, empId),
              eq(employees.tenantId, tenantId),
              eq(employees.companyId, companyId),
            ),
          );
      }
    }

    const finalStatus = errorCount > 0 ? 'completed_with_errors' : 'completed';
    await this.repo.updateImport(importId, {
      importedRecords: importedCount,
      status: finalStatus,
      completedAt: new Date(),
    });

    // ── 4. Portal invitations, only after every employee record is committed ──
    const invitationsRequested = options.sendInvitations === true;
    const invitations: InvitationOutcome = invitationsRequested
      ? await this.sendPortalInvitations(tenantId, companyId, importedEmployees)
      : { sent: 0, failed: 0, skipped: 0, failures: [] };

    let message = `Successfully processed import. ${importedCount} employees created.`;
    if (invitationsRequested) {
      message += ` ${invitations.sent} portal invitations sent`;
      if (invitations.failed > 0) message += `, ${invitations.failed} failed`;
      message += '.';
    }

    return {
      importId,
      totalRecords: importRecord.totalRecords,
      importedRecords: importedCount,
      skippedRecords: skippedCount,
      errorRecords: errorCount,
      status: finalStatus,
      message,
      invitationsRequested,
      invitationsSent: invitations.sent,
      invitationsFailed: invitations.failed,
      invitationsSkipped: invitations.skipped,
      invitationFailures: invitations.failures,
    };
  }

  /**
   * Gives each eligible imported employee an ESS login (User + `employee`
   * membership + `employees.userId` link, ADR-009) and emails them how to
   * sign in. Failures are isolated per employee: they are logged and counted,
   * and the employee record that was already imported is left untouched.
   */
  private async sendPortalInvitations(
    tenantId: string,
    companyId: string,
    imported: ImportedEmployee[],
  ): Promise<InvitationOutcome> {
    const outcome: InvitationOutcome = { sent: 0, failed: 0, skipped: 0, failures: [] };
    const eligible = imported.filter((emp) =>
      INVITATION_ELIGIBLE_STATUSES.has(emp.employmentStatus),
    );
    outcome.skipped = imported.length - eligible.length;
    if (eligible.length === 0) return outcome;

    const companyName = await this.getCompanyName(tenantId, companyId);

    for (const emp of eligible) {
      const fail = (stage: ImportInvitationFailure['stage'], reason: string) => {
        outcome.failed++;
        outcome.failures.push({
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          workEmail: emp.email,
          stage,
          reason,
        });
      };

      // Validation already rejects rows without a valid work email; guard anyway.
      if (!EMAIL_REGEX.test(emp.email)) {
        fail('provisioning', 'Work email is missing or invalid.');
        continue;
      }

      try {
        const userId = await this.provisionUser(tenantId, companyId, {
          id: emp.id,
          email: emp.email,
          firstName: emp.firstName,
          lastName: emp.lastName,
        });
        if (!userId) {
          throw new Error('User provisioning returned no user (database not configured).');
        }
      } catch (err) {
        console.warn(
          `[employee-import] Portal account provisioning failed for employee ${emp.id}:`,
          err instanceof Error ? err.message : err,
        );
        fail('provisioning', 'Portal account could not be created.');
        continue;
      }

      // sendSignInInvitation never throws; it logs and reports 'failed'.
      const delivery = await this.email.sendSignInInvitation({
        to: emp.email,
        firstName: emp.firstName,
        companyName,
        roleLabel: 'Employee Self-Service',
      });
      if (delivery === 'sent') {
        outcome.sent++;
      } else {
        console.warn(`[employee-import] Portal invitation email failed for employee ${emp.id}.`);
        fail('email', 'Invitation email could not be delivered.');
      }
    }

    return outcome;
  }

  private async getCompanyName(tenantId: string, companyId: string): Promise<string> {
    const [company] = await this.db
      .select({ name: companies.name })
      .from(companies)
      .where(and(eq(companies.id, companyId), eq(companies.tenantId, tenantId)))
      .limit(1);
    return company?.name ?? 'your company';
  }

  async getImportDetails(tenantId: string, companyId: string, importId: string) {
    const record = await this.repo.getImportById(tenantId, companyId, importId);
    if (!record) {
      throw new NotFoundError(`Import batch '${importId}' not found.`);
    }
    const rows = await this.repo.getImportRows(importId);
    return {
      ...record,
      rows: rows.map((r) => ({
        id: r.id,
        rowNumber: r.rowNumber,
        employeeName: r.employeeName,
        employeeNumber: r.employeeNumber,
        workEmail: r.workEmail,
        status: r.status,
        issues: r.issues,
        rawData: r.rawData,
      })),
    };
  }

  async listImports(tenantId: string, companyId: string) {
    return this.repo.listImports(tenantId, companyId);
  }

  async generateErrorReportCsv(
    tenantId: string,
    companyId: string,
    importId: string,
  ): Promise<string> {
    const record = await this.repo.getImportById(tenantId, companyId, importId);
    if (!record) {
      throw new NotFoundError(`Import batch '${importId}' not found.`);
    }

    const rows = await this.repo.getImportRows(importId);
    const issueRows = rows.filter(
      (r) => r.status === 'error' || r.status === 'duplicate' || r.status === 'skipped',
    );

    const headers = [
      'Row Number',
      'Employee ID',
      'Employee Name',
      'Work Email',
      'Status',
      'Category',
      'Field',
      'Issue',
    ];
    const lines: string[] = [headers.map((h) => `"${h}"`).join(',')];

    for (const row of issueRows) {
      const issues = (row.issues || []) as ImportIssue[];
      if (issues.length === 0) {
        lines.push(
          [
            row.rowNumber,
            row.employeeNumber || '',
            row.employeeName || '',
            row.workEmail || '',
            row.status,
            'duplicate',
            'Employee',
            'Skipped duplicate record',
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(','),
        );
      } else {
        for (const iss of issues) {
          lines.push(
            [
              row.rowNumber,
              row.employeeNumber || '',
              row.employeeName || '',
              row.workEmail || '',
              row.status,
              iss.category,
              iss.field,
              iss.message,
            ]
              .map((v) => `"${String(v).replace(/"/g, '""')}"`)
              .join(','),
          );
        }
      }
    }

    return lines.join('\n');
  }

  private normalizeHeader(header: string): string {
    const clean = header.toLowerCase().replace(/[^a-z0-9]/g, '');
    // Emergency-contact columns are resolved before anything else. Their
    // headers embed generic tokens that the employee's own fields below would
    // otherwise claim ("Emergency Contact Number" contains "contactnumber",
    // "Emergency Phone" contains "phone"), and because columns are applied in
    // order the emergency value would silently overwrite the employee's own
    // Phone Number. An emergency column we do not recognise is left unmapped
    // rather than allowed to fall through onto an employee field.
    if (clean.includes('emergency')) {
      if (clean.includes('relation')) return 'emergencyContactRelationship';
      if (clean.includes('name')) return 'emergencyContactName';
      if (
        clean.includes('phone') ||
        clean.includes('mobile') ||
        clean.includes('number') ||
        clean.endsWith('contact')
      )
        return 'emergencyContactPhone';
      return clean;
    }
    if (clean.includes('employeenumber') || clean.includes('employeeid') || clean === 'empid')
      return 'employeeNumber';
    if (clean.includes('firstname')) return 'firstName';
    if (clean.includes('middlename')) return 'middleName';
    if (clean.includes('lastname')) return 'lastName';
    if (clean.includes('workemail') || clean === 'email' || clean === 'officialemail')
      return 'workEmail';
    if (clean.includes('personalemail')) return 'personalEmail';
    if (clean.includes('phone') || clean.includes('contactnumber') || clean.includes('mobile'))
      return 'phone';
    if (clean.includes('department') || clean === 'dept' || clean === 'deptname')
      return 'department';
    if (clean.includes('designation') || clean.includes('jobtitle')) return 'designation';
    if (
      clean.includes('worklocation') ||
      clean.includes('location') ||
      clean.includes('branch') ||
      clean.includes('office')
    )
      return 'workLocation';
    if (clean.includes('dateofjoining') || clean.includes('joiningdate') || clean.includes('doj'))
      return 'dateOfJoining';
    if (clean.includes('employmenttype')) return 'employmentType';
    if (clean.includes('employeestatus') || clean === 'status') return 'employeeStatus';
    if (clean.includes('gender')) return 'gender';
    if (clean.includes('dateofbirth') || clean === 'dob') return 'dateOfBirth';
    if (clean.includes('joblevel') || clean === 'grade') return 'jobLevel';
    if (
      clean.includes('reportingmanager') ||
      clean.includes('managerid') ||
      clean.includes('manager')
    )
      return 'reportingManagerId';
    if (clean.includes('probationstart')) return 'probationStartDate';
    if (clean.includes('probationend')) return 'probationEndDate';
    if (clean.includes('confirmationdate')) return 'confirmationDate';
    if (clean.includes('contractstart')) return 'contractStartDate';
    if (clean.includes('contractend')) return 'contractEndDate';
    if (clean.includes('addressline1') || clean.includes('address1') || clean.includes('street'))
      return 'addressLine1';
    if (clean.includes('addressline2') || clean.includes('address2')) return 'addressLine2';
    if (clean.includes('city')) return 'city';
    if (clean.includes('state')) return 'state';
    if (clean.includes('country')) return 'country';
    if (clean.includes('postalcode') || clean.includes('zip') || clean.includes('pincode'))
      return 'postalCode';
    if (clean.includes('relationship')) return 'emergencyContactRelationship';
    if (clean.includes('skills')) return 'skills';
    if (clean.includes('notes') || clean.includes('remarks')) return 'notes';
    return clean;
  }

  private normalizeEmploymentType(raw: string): string {
    const val = raw.toLowerCase().replace(/[^a-z]/g, '');
    if (val.includes('part')) return 'part_time';
    if (val.includes('contract')) return 'contract';
    if (val.includes('intern')) return 'intern';
    return 'full_time';
  }

  private normalizeEmployeeStatus(raw: string): string {
    const val = raw.toLowerCase().replace(/[^a-z]/g, '');
    if (val.includes('probation')) return 'probation';
    if (val.includes('pending') || val.includes('activation')) return 'pending_activation';
    return 'active';
  }
}
