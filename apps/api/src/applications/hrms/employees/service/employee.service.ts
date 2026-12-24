import { EmployeeRepository, type DbExecutor } from '../repository/employee.repository.js';
import { EmployeeProfileService } from './employeeProfile.service.js';
import { OrganizationRepository } from '../../../../platform/organization/repository/organization.repository.js';
import {
  validateCreateEmployee,
  validateUpdateEmployee,
  validateListEmployeesParams,
  validateDistributionTrendsQuery,
} from '../validation/employee.schema.js';
import type {
  EmployeeDetails,
  PaginatedEmployeesResult,
  EmploymentStatus,
  DistributionTrendsResult,
} from '../types/employee.types.js';
import { NotFoundError, ConflictError, BadRequestError } from '../../../../app/errors/AppError.js';
import { provisionUserForEmployee, syncLinkedUserEmail } from './employeeUserBridge.service.js';
import { workforceSettingsService } from '../../workforce/service/workforceSettings.service.js';
import { auditService, AuditService } from '../../../../platform/audit/service/audit.service.js';
import { emailService, EmailService } from '../../../../platform/email/service/email.service.js';
import { NotificationSettingsRepository } from '../../settings/onboarding/repository/notificationSettings.repository.js';
import { DEFAULT_EMAIL_TEMPLATES } from '../../settings/onboarding/service/notificationSettings.defaults.js';

export interface EmployeeUpdateActor {
  userId?: string | null;
  email?: string | null;
}

function addDays(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  const y = parts[0] ?? 2000;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export class EmployeeService {
  constructor(
    private readonly repo = new EmployeeRepository(),
    private readonly orgRepo = new OrganizationRepository(),
    private readonly profileService = new EmployeeProfileService(),
    private readonly audit: AuditService = auditService,
    private readonly email: EmailService = emailService,
    private readonly notificationSettingsRepo = new NotificationSettingsRepository(),
  ) {}

  private async validateOrgAssignments(
    tenantId: string,
    companyId: string,
    dto: {
      departmentId?: string | null;
      designationId?: string | null;
      locationId?: string | null;
    },
  ): Promise<void> {
    if (!dto.departmentId && !dto.designationId && !dto.locationId) {
      return;
    }

    const masters = await this.orgRepo.getMasters(tenantId, companyId);

    if (dto.departmentId) {
      const validDept = masters.departments.some((d: { id: string }) => d.id === dto.departmentId);
      if (!validDept) {
        throw new BadRequestError(
          `Department '${dto.departmentId}' does not exist or does not belong to this company`,
          'INVALID_DEPARTMENT',
        );
      }
    }

    if (dto.designationId) {
      const validDesig = masters.designations.some(
        (d: { id: string }) => d.id === dto.designationId,
      );
      if (!validDesig) {
        throw new BadRequestError(
          `Designation '${dto.designationId}' does not exist or does not belong to this company`,
          'INVALID_DESIGNATION',
        );
      }
    }

    if (dto.locationId) {
      const validLoc = masters.locations.some((l: { id: string }) => l.id === dto.locationId);
      if (!validLoc) {
        throw new BadRequestError(
          `Location '${dto.locationId}' does not exist or does not belong to this company`,
          'INVALID_LOCATION',
        );
      }
    }
  }

  private async validateReportingManager(
    tenantId: string,
    companyId: string,
    reportingManagerId: string | null | undefined,
  ): Promise<void> {
    if (!reportingManagerId) {
      return;
    }
    const managerRecord = await this.repo.getById(tenantId, companyId, reportingManagerId);
    if (!managerRecord) {
      throw new BadRequestError(
        `Reporting manager '${reportingManagerId}' does not exist or does not belong to this company`,
        'INVALID_REPORTING_MANAGER',
      );
    }
  }

  /** Shows the number the next employee will get, without consuming it. */
  async previewNextEmployeeNumber(
    tenantId: string,
    companyId: string,
  ): Promise<{ employeeNumber: string }> {
    const preview = await workforceSettingsService.previewNextEmployeeId(tenantId, companyId);
    return { employeeNumber: preview.nextId };
  }

  /**
   * Generates a unique company email address for an employee being registered,
   * using the company's configured email/website domain (or code/name slug)
   * and deduplicating against existing company employees.
   */
  async previewNextCompanyEmail(
    tenantId: string,
    companyId: string,
    params: { firstName?: string; lastName?: string; employeeNumber?: string },
  ): Promise<{ email: string }> {
    const profile = await this.orgRepo.getProfile(tenantId, companyId);
    let domain = '';

    if (profile?.primaryEmail && profile.primaryEmail.includes('@')) {
      const candidateDomain = profile.primaryEmail.split('@')[1]?.trim().toLowerCase() ?? '';
      if (candidateDomain && candidateDomain.includes('.')) {
        domain = candidateDomain;
      }
    }

    if (!domain && profile?.website) {
      try {
        const rawUrl = profile.website.trim();
        const url = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
        const host = url.hostname.replace(/^www\./i, '').toLowerCase();
        if (host && host.includes('.')) {
          domain = host;
        }
      } catch {
        // Fall through to company code/name slug
      }
    }

    if (!domain) {
      const slug = (profile?.code || profile?.name || 'company')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      domain = `${slug || 'company'}.com`;
    }

    const first = (params.firstName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const last = (params.lastName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const empNum = (params.employeeNumber || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    let localPart = 'employee';
    if (first && last) {
      localPart = `${first}.${last}`;
    } else if (first) {
      localPart = first;
    } else if (last) {
      localPart = last;
    } else if (empNum) {
      localPart = empNum;
    }

    let suffix = 0;
    let candidate = `${localPart}@${domain}`;
    while (await this.repo.getByEmail(tenantId, companyId, candidate)) {
      suffix += 1;
      candidate = `${localPart}${suffix}@${domain}`;
    }

    return { email: candidate };
  }

  async getNextEmployeeNumber(
    tenantId: string,
    companyId: string,
    tx?: unknown,
  ): Promise<{ employeeNumber: string }> {
    const reserved = await workforceSettingsService.reserveNextEmployeeId(tenantId, companyId, tx);
    return { employeeNumber: reserved.nextId };
  }

  async resolveReferral(
    tenantId: string,
    companyId: string,
    referralCode: string,
  ): Promise<{
    id: string;
    employeeNumber: string;
    name: string;
    designationName: string | null;
    departmentName: string | null;
  }> {
    if (!referralCode || !referralCode.trim()) {
      throw new BadRequestError('Referral code is required', 'MISSING_REFERRAL_CODE');
    }
    const employee = await this.repo.getByReferralCode(tenantId, companyId, referralCode.trim());
    if (!employee) {
      throw new NotFoundError(`No eligible employee found with referral code '${referralCode}'`);
    }
    const name = employee.lastName
      ? `${employee.firstName} ${employee.lastName}`
      : employee.firstName;
    return {
      id: employee.id,
      employeeNumber: employee.employeeNumber,
      name,
      designationName: employee.designationName,
      departmentName: employee.departmentName,
    };
  }

  async createEmployee(
    tenantId: string,
    companyId: string,
    input: unknown,
    tx?: unknown,
    actor?: EmployeeUpdateActor | string,
  ): Promise<EmployeeDetails> {
    const inputObj =
      input && typeof input === 'object'
        ? { ...(input as Record<string, unknown>) }
        : ({} as Record<string, unknown>);

    // The registration form shows a previewed number. Submitting exactly that number is not a
    // manual override: the sequence is reserved now, at creation, so previews never burn numbers.
    // Fetch workforce general numbering settings for this company
    const wfGeneralSettings = await workforceSettingsService.getGeneralSettings(
      tenantId,
      companyId,
    );
    if (
      typeof inputObj.employeeNumber === 'string' &&
      inputObj.employeeNumber.trim().length > 0 &&
      inputObj.employeeNumber.trim() === wfGeneralSettings.nextSuggestedId
    ) {
      delete inputObj.employeeNumber;
    }

    const hasManualNumber =
      typeof inputObj.employeeNumber === 'string' && inputObj.employeeNumber.trim().length > 0;
    const isAutoNumber = !hasManualNumber;

    // Validate payload first using a temporary placeholder so that validation
    // failures do NOT consume an employee sequence number.
    const validatedDto = validateCreateEmployee(
      isAutoNumber ? { ...inputObj, employeeNumber: '__TEMP_RESERVED_PLACEHOLDER__' } : inputObj,
    );

    // 1. Check duplicate email within company early
    const existingByEmail = await this.repo.getByEmail(tenantId, companyId, validatedDto.email);
    if (existingByEmail) {
      throw new ConflictError(
        `Employee with email '${validatedDto.email}' already exists`,
        'EMPLOYEE_EMAIL_EXISTS',
      );
    }

    // 2. Verify organization masters (dept, desig, loc) and reporting manager early
    await this.validateOrgAssignments(tenantId, companyId, validatedDto);
    await this.validateReportingManager(tenantId, companyId, validatedDto.reportingManagerId);

    // 2b. Verify referring employee early if referredByEmployeeId is passed
    if (validatedDto.referredByEmployeeId) {
      const referring = await this.repo.getById(
        tenantId,
        companyId,
        validatedDto.referredByEmployeeId,
      );
      if (!referring) {
        throw new BadRequestError(
          `Referring employee '${validatedDto.referredByEmployeeId}' does not exist or does not belong to this company`,
          'INVALID_REFERRING_EMPLOYEE',
        );
      }
    }

    // 1. Enforce generationMode: 'manual' (P0)
    if (wfGeneralSettings.generationMode === 'manual' && !hasManualNumber) {
      throw new BadRequestError(
        'Employee number is required when workforce numbering mode is set to manual',
        'EMPLOYEE_NUMBER_REQUIRED',
      );
    }

    // 2. Enforce allowManualOverride: false (P0)
    if (
      wfGeneralSettings.generationMode === 'automatic' &&
      hasManualNumber &&
      !wfGeneralSettings.allowManualOverride
    ) {
      throw new BadRequestError(
        'Manual employee number override is not permitted by company workforce settings',
        'MANUAL_NUMBER_OVERRIDE_PROHIBITED',
      );
    }

    // 3. Atomically reserve sequence or validate provided manual number
    let employeeNumber: string;
    if (isAutoNumber) {
      const generated = await this.getNextEmployeeNumber(tenantId, companyId, tx);
      employeeNumber = generated.employeeNumber;
    } else {
      employeeNumber = validatedDto.employeeNumber!;
      const existingByNumber = await this.repo.getByEmployeeNumber(
        tenantId,
        companyId,
        employeeNumber,
      );
      if (existingByNumber) {
        throw new ConflictError(
          `Employee number '${employeeNumber}' is already in use`,
          'EMPLOYEE_NUMBER_EXISTS',
        );
      }
    }
    validatedDto.employeeNumber = employeeNumber;

    // 3a. Activation timing (Workforce Settings): a new hire left at "pending activation"
    // is activated on creation ("instant") or when the joining date has arrived ("joining_date").
    // "manual" leaves HR to activate them.
    if (validatedDto.employmentStatus === 'pending_activation') {
      const timing = wfGeneralSettings.activationTiming ?? 'instant';
      const joined =
        !!validatedDto.joiningDate &&
        validatedDto.joiningDate <= new Date().toISOString().slice(0, 10);
      if (timing === 'instant' || (timing === 'joining_date' && joined)) {
        const policy = await workforceSettingsService.getProbationPolicy(tenantId, companyId);
        const probationDays =
          typeof policy?.defaultProbationDays === 'number' ? policy.defaultProbationDays : 90;
        validatedDto.employmentStatus =
          validatedDto.probationEndDate || probationDays > 0 ? 'probation' : 'active';
      }
    }

    // 3b. Probation defaulting (P1): Calculate probationEndDate from joiningDate + defaultProbationDays
    if (validatedDto.employmentStatus === 'probation' && !validatedDto.probationEndDate) {
      const probationPolicy = await workforceSettingsService.getProbationPolicy(
        tenantId,
        companyId,
      );
      const days =
        typeof probationPolicy?.defaultProbationDays === 'number' &&
        !isNaN(probationPolicy.defaultProbationDays) &&
        probationPolicy.defaultProbationDays >= 0
          ? probationPolicy.defaultProbationDays
          : 90;

      if (days > 0 && validatedDto.joiningDate) {
        validatedDto.probationEndDate = addDays(validatedDto.joiningDate, days);
      }
    }

    // 3c. Auto-assign referral code for this new employee if none provided
    if (!validatedDto.referralCode) {
      const cleanNum = employeeNumber.replace(/[^A-Za-z0-9]/g, '');
      validatedDto.referralCode = `REF-${cleanNum}`;
    }

    // 4. Validate optional employee record details (conversion-ready payload)
    const details = await this.profileService.prepareDetails(
      tenantId,
      companyId,
      (input as { details?: unknown }).details,
    );
    const hasDetails = Object.keys(details).length > 0;

    // 5. Create the employee and its detail records in one transaction
    const created = hasDetails
      ? await this.profileService.runInTransaction(async (innerTx) => {
          const employee = await this.repo.create(tenantId, companyId, validatedDto, innerTx);
          await this.profileService.writeDetails(
            innerTx,
            { tenantId, companyId, employeeId: employee.id },
            details,
          );
          return employee;
        })
      : tx
        ? await this.repo.create(tenantId, companyId, validatedDto, tx as any)
        : await this.repo.create(tenantId, companyId, validatedDto);

    // Auto-provision User login and company membership if requested or configured by workforce settings
    let shouldAutoProvision = Boolean(inputObj.autoProvisionUser || inputObj.enablePortalAccess);
    if (!shouldAutoProvision && inputObj.autoProvisionUser === undefined) {
      try {
        if (wfGeneralSettings.autoProvisionUser) {
          shouldAutoProvision = true;
        }
      } catch {
        // workforce settings optional fallback
      }
    }
    if (shouldAutoProvision) {
      try {
        const bridgeEmp = {
          id: created.id,
          email: validatedDto.email,
          firstName: validatedDto.firstName,
          lastName: validatedDto.lastName ?? null,
          userId: created.userId,
        };
        await (tx
          ? provisionUserForEmployee(tenantId, companyId, bridgeEmp, tx as DbExecutor)
          : provisionUserForEmployee(tenantId, companyId, bridgeEmp));
        try {
          const defaultWelcomeTpl = DEFAULT_EMAIL_TEMPLATES.find(
            (t) => t.id === 'tpl_employee_welcome',
          );
          let welcomeTpl = defaultWelcomeTpl;
          try {
            const templates = await this.notificationSettingsRepo.getEmailTemplates(
              tenantId,
              companyId,
            );
            const matched = templates.find(
              (t) => t.id === 'tpl_employee_welcome' || t.relatedEvent === 'employee_created',
            );
            if (matched) welcomeTpl = matched;
          } catch {
            // Fall back to default template when settings lookup is unavailable
          }

          if (!welcomeTpl || welcomeTpl.isActive) {
            const fullName = [validatedDto.firstName, validatedDto.lastName]
              .filter(Boolean)
              .join(' ');
            const vars: Record<string, string> = {
              first_name: validatedDto.firstName,
              employee_name: fullName || validatedDto.firstName,
              employee_number: created.employeeNumber,
              work_email: validatedDto.email,
              company_name: 'BEZENT',
              joining_date: validatedDto.joiningDate,
            };
            const render = (tplText: string) =>
              tplText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => vars[k] ?? '');
            const escapeHtml = (s: string) =>
              s
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            const renderHtml = (tplHtml: string) =>
              tplHtml.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) =>
                escapeHtml(vars[k] ?? ''),
              );

            const subject = render(
              welcomeTpl?.subject ||
                'Welcome to {{company_name}} — Your Employee Self-Service Account is Ready',
            );
            const text = render(
              welcomeTpl?.body ||
                `Hi {{first_name}},\n\nWelcome to {{company_name}}! Your Employee Self-Service (ESS) portal account has been created.\n\nEmployee ID: {{employee_number}}\nWork Email: {{work_email}}\n\nYou can sign in anytime using your Work Email and a one-time sign-in code on the BEZENT portal.\n`,
            );
            const html = welcomeTpl?.htmlBody ? renderHtml(welcomeTpl.htmlBody) : undefined;

            await this.email.send({
              to: validatedDto.email,
              subject,
              text,
              ...(html ? { html } : {}),
            });
          }
        } catch (emailErr) {
          console.warn(
            `[email:welcome] Failed to send welcome email to ${validatedDto.email}:`,
            emailErr,
          );
        }
      } catch (err) {
        console.warn(
          `[auth:bridge] Failed to auto-provision user for employee ${validatedDto.email}:`,
          err,
        );
      }
    }

    // 5b. Record employee_created in platform audit logs
    const actorUserId = typeof actor === 'string' ? actor : (actor?.userId ?? null);
    const actorEmail = typeof actor === 'object' && actor !== null ? (actor.email ?? null) : null;

    await this.audit.logEvent(
      {
        actorUserId,
        actorEmail,
        action: 'employee_created',
        targetType: 'employee',
        targetId: created.id,
        tenantId,
        companyId,
        metadata: {
          employeeNumber: created.employeeNumber,
          email: created.email,
          firstName: created.firstName,
          lastName: created.lastName,
          employmentStatus: created.employmentStatus,
          joiningDate: created.joiningDate,
        },
      },
      tx,
    );

    // 6. Return full detailed representation
    const fullDetails = await (tx
      ? this.repo.getById(tenantId, companyId, created.id, tx as DbExecutor)
      : this.repo.getById(tenantId, companyId, created.id));
    if (!fullDetails) {
      throw new Error('Failed to load created employee details');
    }

    return fullDetails;
  }

  async getDistributionTrends(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown>,
  ): Promise<DistributionTrendsResult> {
    const granularity = validateDistributionTrendsQuery(query);
    return this.repo.getDistributionTrends(tenantId, companyId, granularity);
  }

  async getEmployeeById(tenantId: string, companyId: string, id: string): Promise<EmployeeDetails> {
    const employee = await this.repo.getById(tenantId, companyId, id);
    if (!employee) {
      throw new NotFoundError(`Employee with ID '${id}' not found`);
    }
    return employee;
  }

  async getEmployeeByNumber(
    tenantId: string,
    companyId: string,
    employeeNumber: string,
  ): Promise<EmployeeDetails> {
    const employee = await this.repo.getByEmployeeNumber(tenantId, companyId, employeeNumber);
    if (!employee) {
      throw new NotFoundError(`Employee with number '${employeeNumber}' not found`);
    }
    const details = await this.repo.getById(tenantId, companyId, employee.id);
    if (!details) {
      throw new NotFoundError(`Employee with number '${employeeNumber}' not found`);
    }
    return details;
  }

  private lastActivationSweep = new Map<string, number>();

  /**
   * Activation timing "joining_date" (Workforce Settings): hires created ahead of their start
   * date stay pending until the day arrives, then move to probation/active. Run lazily (at most
   * once a minute per company) so it needs no scheduler and stays inside the HRMS layer.
   */
  async activateDueEmployees(tenantId: string, companyId: string): Promise<number> {
    const key = `${tenantId}:${companyId}`;
    const now = Date.now();
    const throttleMs = process.env.NODE_ENV === 'test' ? 0 : 60_000;
    if (now - (this.lastActivationSweep.get(key) ?? 0) < throttleMs) return 0;
    this.lastActivationSweep.set(key, now);

    // Probation policy: auto-confirm employees whose probation has ended.
    try {
      const { EmployeeActionService } =
        await import('../../employee-administration/service/employeeAction.service.js');
      await new EmployeeActionService().autoConfirmDueProbations(tenantId, companyId);
    } catch {
      // never block the directory on the sweep
    }

    const general = await workforceSettingsService.getGeneralSettings(tenantId, companyId);
    const timing = general.activationTiming ?? 'instant';
    if (timing === 'manual') return 0;

    const today = new Date().toISOString().slice(0, 10);
    const due = await this.repo.listDueForActivation(tenantId, companyId, today);
    if (due.length === 0) return 0;

    const policy = await workforceSettingsService.getProbationPolicy(tenantId, companyId);
    const probationDays =
      typeof policy?.defaultProbationDays === 'number' ? policy.defaultProbationDays : 90;
    for (const row of due) {
      const probationEndDate =
        row.probationEndDate ??
        (probationDays > 0 ? addDays(row.joiningDate, probationDays) : null);
      await this.repo.updateEmploymentFields(undefined, tenantId, companyId, row.id, {
        employmentStatus: probationEndDate ? 'probation' : 'active',
        probationEndDate,
      });
    }
    return due.length;
  }

  async listEmployees(
    tenantId: string,
    companyId: string,
    params: Record<string, unknown> = {},
  ): Promise<PaginatedEmployeesResult> {
    await this.activateDueEmployees(tenantId, companyId).catch(() => 0);
    const validatedParams = validateListEmployeesParams(params);
    return this.repo.listPaginated(tenantId, companyId, validatedParams);
  }

  async exportEmployees(
    tenantId: string,
    companyId: string,
    params: Record<string, unknown> = {},
  ): Promise<EmployeeDetails[]> {
    const validatedParams = validateListEmployeesParams(params);
    return this.repo.listForExport(tenantId, companyId, validatedParams);
  }

  async updateEmployee(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: EmployeeUpdateActor | string,
  ): Promise<EmployeeDetails> {
    const existing = await this.repo.getById(tenantId, companyId, id);
    if (!existing) {
      throw new NotFoundError(`Employee with ID '${id}' not found`);
    }

    const validatedDto = validateUpdateEmployee(input);

    // Validate employment status transition if status is being updated (P0)
    if (
      validatedDto.employmentStatus &&
      validatedDto.employmentStatus !== existing.employmentStatus
    ) {
      this.validateStatusTransition(existing.employmentStatus, validatedDto.employmentStatus);
    }

    // Check email uniqueness if email is changed
    if (validatedDto.email && validatedDto.email !== existing.email) {
      const emailTaken = await this.repo.getByEmail(tenantId, companyId, validatedDto.email);
      if (emailTaken && emailTaken.id !== id) {
        throw new ConflictError(
          `Employee with email '${validatedDto.email}' already exists`,
          'EMPLOYEE_EMAIL_EXISTS',
        );
      }
    }

    // Verify organization assignments and reporting manager if provided
    await this.validateOrgAssignments(tenantId, companyId, validatedDto);
    if (validatedDto.reportingManagerId === id) {
      throw new BadRequestError(
        'An employee cannot report to themselves',
        'INVALID_REPORTING_MANAGER',
      );
    }
    await this.validateReportingManager(tenantId, companyId, validatedDto.reportingManagerId);

    // Compute changed fields diff (capture previous and new values, exclude unchanged)
    const previousValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};
    const changedFields: string[] = [];

    for (const [key, val] of Object.entries(validatedDto)) {
      if (val !== undefined) {
        const existingVal = (existing as unknown as Record<string, unknown>)[key] ?? null;
        const normalizedVal = val ?? null;

        if (existingVal !== normalizedVal) {
          previousValues[key] = existingVal;
          newValues[key] = normalizedVal;
          changedFields.push(key);
        }
      }
    }

    const actorUserId = typeof actor === 'string' ? actor : (actor?.userId ?? null);
    const actorEmail = typeof actor === 'object' && actor !== null ? (actor.email ?? null) : null;

    const performUpdate = async (tx?: unknown) => {
      const updated = await this.repo.update(tenantId, companyId, id, validatedDto, tx as any);
      if (!updated) {
        throw new NotFoundError(`Employee with ID '${id}' not found`);
      }

      if (validatedDto.email && validatedDto.email !== existing.email && existing.userId) {
        await syncLinkedUserEmail(existing.userId, validatedDto.email, tx as any);
      }

      if (changedFields.length > 0) {
        await this.audit.logEvent(
          {
            actorUserId,
            actorEmail,
            action: 'employee_updated',
            targetType: 'employee',
            targetId: id,
            tenantId,
            companyId,
            metadata: {
              employeeNumber: existing.employeeNumber,
              changedFields,
              previousValues,
              newValues,
            },
          },
          tx,
        );
      }

      return updated;
    };

    if (typeof (this.repo as any).transaction === 'function') {
      return (this.repo as any).transaction(performUpdate);
    }

    return performUpdate();
  }

  /**
   * Atomically updates core employee fields and employee-owned detail sections
   * in a single database transaction so partial saves never occur.
   */
  async updateEmployeeWorkspace(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
    actor?: EmployeeUpdateActor | string,
  ): Promise<EmployeeDetails> {
    const body = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    const coreInput = body.core && typeof body.core === 'object' ? body.core : {};
    const detailsInput = body.details;

    const existing = await this.repo.getById(tenantId, companyId, id);
    if (!existing) {
      throw new NotFoundError(`Employee with ID '${id}' not found`);
    }

    const validatedDto = validateUpdateEmployee(coreInput);
    if (
      validatedDto.employmentStatus &&
      validatedDto.employmentStatus !== existing.employmentStatus
    ) {
      this.validateStatusTransition(existing.employmentStatus, validatedDto.employmentStatus);
    }
    if (validatedDto.email && validatedDto.email !== existing.email) {
      const emailTaken = await this.repo.getByEmail(tenantId, companyId, validatedDto.email);
      if (emailTaken && emailTaken.id !== id) {
        throw new ConflictError(
          `Employee with email '${validatedDto.email}' already exists`,
          'EMPLOYEE_EMAIL_EXISTS',
        );
      }
    }
    await this.validateOrgAssignments(tenantId, companyId, validatedDto);
    if (validatedDto.reportingManagerId === id) {
      throw new BadRequestError(
        'An employee cannot report to themselves',
        'INVALID_REPORTING_MANAGER',
      );
    }
    await this.validateReportingManager(tenantId, companyId, validatedDto.reportingManagerId);

    const preparedDetails = detailsInput
      ? await this.profileService.prepareDetails(tenantId, companyId, detailsInput)
      : {};

    const actorUserId = typeof actor === 'string' ? actor : (actor?.userId ?? null);
    const actorEmail = typeof actor === 'object' && actor !== null ? (actor.email ?? null) : null;

    return this.profileService.runInTransaction(async (tx) => {
      if (Object.keys(validatedDto).length > 0) {
        await this.repo.update(tenantId, companyId, id, validatedDto, tx as DbExecutor);
        await this.audit.logEvent(
          {
            actorUserId,
            actorEmail,
            action: 'employee_updated',
            targetType: 'employee',
            targetId: id,
            tenantId,
            companyId,
            metadata: {
              employeeNumber: existing.employeeNumber,
              changedFields: Object.keys(validatedDto),
            },
          },
          tx,
        );
      }

      if (Object.keys(preparedDetails).length > 0) {
        await this.profileService.writeDetails(
          tx as DbExecutor,
          { tenantId, companyId, employeeId: id },
          preparedDetails,
        );
      }

      const updated = await this.repo.getById(tenantId, companyId, id, tx as DbExecutor);
      if (!updated) {
        throw new NotFoundError(`Employee with ID '${id}' not found`);
      }
      return updated;
    });
  }

  /**
   * Validates employee lifecycle state transitions grounded in enterprise HR workflows (P0).
   * Rejects invalid transitions such as terminated -> active or active -> probation.
   */
  private validateStatusTransition(
    currentStatus: EmploymentStatus,
    targetStatus: EmploymentStatus,
  ): void {
    if (currentStatus === targetStatus) return;

    const allowedTransitions: Record<EmploymentStatus, EmploymentStatus[]> = {
      pending_activation: ['probation', 'active', 'terminated'],
      probation: ['active', 'notice', 'terminated', 'suspended', 'resigned'],
      active: ['notice', 'suspended', 'terminated', 'resigned'],
      notice: ['active', 'probation', 'resigned', 'terminated'],
      suspended: ['active', 'probation', 'notice', 'terminated', 'resigned'],
      resigned: [],
      terminated: [],
    };

    const allowed = allowedTransitions[currentStatus] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new BadRequestError(
        `Invalid employment status transition from '${currentStatus}' to '${targetStatus}'. Direct transition is not permitted by workforce lifecycle rules.`,
        'INVALID_STATUS_TRANSITION',
      );
    }
  }
}
