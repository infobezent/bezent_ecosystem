import { randomUUID } from 'node:crypto';
import { EssProfileRepository } from '../repository/essProfile.repository.js';
import { EssAttendanceRepository } from '../../attendance/repository/essAttendance.repository.js';
import { attendanceRegularizationService } from '../../attendance/service/attendanceRegularization.service.js';
import { essCompOffService } from '../../attendance/service/essCompOff.service.js';
import {
  ShiftResolutionService,
  shiftResolutionService,
} from '../../shifts/service/shiftResolution.service.js';
import {
  essNotificationRepository,
  type EssNotificationWriter,
} from '../../ess/shared/essNotification.repository.js';
import type { EmployeeContext } from '../../../../platform/auth/middleware/auth.middleware.js';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../../../app/errors/AppError.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';
import { parseAttachmentInput } from '../../documents/validation/employeeDocument.schema.js';
import {
  DOCUMENT_ATTACHMENT_EXT_BY_MIME,
  MAX_DOCUMENT_ATTACHMENT_BYTES,
} from '../../documents/types/employeeDocument.types.js';
import { documentAttachmentUrl } from '../../documents/service/employeeDocument.service.js';
import type {
  EssAssignedShift,
  EssFullProfile,
  EssCareerEvent,
  CreateProfileChangeRequestInput,
  UpdateContactDetailsInput,
  EmergencyContactItemInput,
  FamilyMemberItemInput,
  SubmitDocumentInput,
  EssDocumentDto,
  EssProfileChangeRequestDto,
} from '../types/essProfile.types.js';

/**
 * Employee Self-Service for the Workforce module: the signed-in employee's own
 * profile, career history, documents and requests. The requests ledger also
 * lists the employee's attendance requests, read through the Attendance
 * module's ESS repository.
 */
export class EssProfileService {
  constructor(
    private readonly repo: EssProfileRepository = new EssProfileRepository(),
    private readonly attendance: Pick<
      EssAttendanceRepository,
      | 'getAttendanceRegularizations'
      | 'getAttendanceOnDutyRequests'
      | 'getAttendanceOvertimeRequests'
      | 'getAttendanceCompOffRequests'
    > = new EssAttendanceRepository(),
    private readonly notifications: EssNotificationWriter = essNotificationRepository,
    private readonly shiftResolution: Pick<
      ShiftResolutionService,
      'resolveEmployeeShift'
    > = shiftResolutionService,
  ) {}

  async getFullProfile(ctx: EmployeeContext): Promise<EssFullProfile> {
    const profile = await this.repo.getFullProfile(ctx.id, ctx.tenantId, ctx.companyId);
    if (!profile) {
      throw new NotFoundError('Employee profile not found');
    }

    let assignedShift: EssAssignedShift | null = null;
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const resolved = await this.shiftResolution.resolveEmployeeShift(
        ctx.tenantId,
        ctx.companyId,
        ctx.id,
        todayIso,
      );
      if (resolved.shift && resolved.resolutionSource !== 'default_shift') {
        assignedShift = {
          id: resolved.shift.id,
          name: resolved.shift.name,
          code: resolved.shift.code ?? null,
          startTime: resolved.shift.startTime,
          endTime: resolved.shift.endTime,
          workingDays: resolved.schedule.workingDays,
          breakMinutes: resolved.schedule.breakMinutes,
          lunchMinutes: resolved.schedule.lunchMinutes,
          timeZone: resolved.schedule.timeZone ?? null,
          resolutionSource: resolved.resolutionSource,
        };
      } else if (resolved.resolutionSource === 'legacy_schedule' && profile.workSchedule) {
        const wsName =
          typeof profile.workSchedule.workSchedule === 'string' &&
          profile.workSchedule.workSchedule.trim()
            ? profile.workSchedule.workSchedule
            : 'Standard General Shift';
        assignedShift = {
          id: null,
          name: wsName,
          code: null,
          startTime: resolved.schedule.startTime,
          endTime: resolved.schedule.endTime,
          workingDays: resolved.schedule.workingDays,
          breakMinutes: resolved.schedule.breakMinutes,
          lunchMinutes: resolved.schedule.lunchMinutes,
          timeZone: resolved.schedule.timeZone ?? null,
          resolutionSource: resolved.resolutionSource,
        };
      }
    } catch {
      assignedShift = null;
    }

    return {
      ...profile,
      assignedShift,
    };
  }

  async getCareerHistory(ctx: EmployeeContext): Promise<EssCareerEvent[]> {
    return this.repo.getCareerHistory(ctx.tenantId, ctx.companyId, ctx.id);
  }

  async createProfileChangeRequest(
    ctx: EmployeeContext,
    input: CreateProfileChangeRequestInput,
  ): Promise<EssProfileChangeRequestDto> {
    if (!input.subject || !input.subject.trim()) {
      throw new BadRequestError('Subject is required for change request');
    }
    if (!input.section) {
      throw new BadRequestError('Section is required');
    }
    const validSections = ['personal', 'address', 'emergency_contact', 'bank_account'];
    if (!validSections.includes(input.section)) {
      throw new BadRequestError(`Invalid section. Must be one of: ${validSections.join(', ')}`);
    }

    // Security Gate: Reject unencrypted bank account updates through generic change-requests
    if (input.section === 'bank_account') {
      throw new BadRequestError(
        'Bank account modifications cannot be submitted through generic change requests. Salary bank account changes require official physical or verified proof submission to HR Administration for statutory compliance.',
      );
    }

    if (
      !input.changes ||
      typeof input.changes !== 'object' ||
      Object.keys(input.changes).length === 0
    ) {
      throw new BadRequestError('Changes payload cannot be empty');
    }

    // Validate fields inside changes based on section to prevent arbitrary junk injection
    const allowedFieldsBySection: Record<string, string[]> = {
      personal: [
        'field',
        'fieldLabel',
        'proposedValue',
        'name',
        'firstName',
        'lastName',
        'dateOfBirth',
        'gender',
        'maritalStatus',
        'bloodGroup',
        'nationality',
        'nativeLanguage',
      ],
      address: [
        'field',
        'fieldLabel',
        'proposedValue',
        'addressStreet',
        'addressLine2',
        'addressCity',
        'addressDistrict',
        'addressState',
        'addressPostalCode',
        'addressCountry',
        'permanentAddressStreet',
        'permanentAddressLine2',
        'permanentAddressCity',
        'permanentAddressDistrict',
        'permanentAddressState',
        'permanentAddressPostalCode',
        'permanentAddressCountry',
      ],
      emergency_contact: [
        'field',
        'fieldLabel',
        'proposedValue',
        'name',
        'emergencyContactName',
        'relationship',
        'emergencyContactRelationship',
        'phone',
        'emergencyContactPhone',
        'email',
        'address',
        'priority',
      ],
    };

    const allowed = allowedFieldsBySection[input.section] || [];
    const changeKeys = Object.keys(input.changes);
    const hasValidKey = changeKeys.some((k) => allowed.includes(k));
    if (!hasValidKey) {
      throw new BadRequestError(`No recognized fields provided for section '${input.section}'`);
    }

    // If explicit field key is passed in structured payload, validate against allowed section fields
    if (typeof input.changes.field === 'string') {
      const allowedSpecific = allowed.filter(
        (k) => !['field', 'fieldLabel', 'proposedValue'].includes(k),
      );
      if (!allowedSpecific.includes(input.changes.field)) {
        throw new BadRequestError(
          `Invalid field key '${input.changes.field}' for section '${input.section}'`,
        );
      }
    }

    const request = await this.repo.createRequest({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      requestType: 'profile_change',
      subject: input.subject.trim(),
      details: {
        section: input.section,
        changes: input.changes,
        reason: input.reason?.trim() || null,
      },
    });

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Profile Change Request Submitted',
      message: `Your request to update ${input.section} has been submitted for HR review.`,
      type: 'info',
      link: '/ess/profile',
    });

    return {
      id: request.id,
      requestType: request.requestType,
      subject: request.subject,
      section: input.section,
      reason: input.reason?.trim() || null,
      changes: this.sanitizeRequestChanges(input.section, input.changes),
      details: request.details as EssProfileChangeRequestDto['details'],
      status: request.status,
      reviewerNotes: request.reviewerNotes ?? null,
      createdAt:
        request.createdAt instanceof Date
          ? request.createdAt.toISOString()
          : new Date(request.createdAt).toISOString(),
      updatedAt:
        request.updatedAt instanceof Date
          ? request.updatedAt.toISOString()
          : new Date(request.updatedAt).toISOString(),
    };
  }

  async updateContactDetails(
    ctx: EmployeeContext,
    input: UpdateContactDetailsInput,
  ): Promise<EssFullProfile> {
    if (input.personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.personalEmail.trim())) {
      throw new BadRequestError('Invalid personal email format');
    }

    await this.repo.updateContactDetails(ctx.tenantId, ctx.companyId, ctx.id, {
      personalEmail: input.personalEmail?.trim() || null,
      homePhone: input.homePhone?.trim() || null,
      businessPhone: input.businessPhone?.trim() || null,
      workPhone: input.workPhone?.trim() || null,
      addressStreet: input.addressStreet?.trim() || null,
      addressLine2: input.addressLine2?.trim() || null,
      addressCity: input.addressCity?.trim() || null,
      addressDistrict: input.addressDistrict?.trim() || null,
      addressState: input.addressState?.trim() || null,
      addressPostalCode: input.addressPostalCode?.trim() || null,
      addressCountry: input.addressCountry?.trim() || null,
      isPermanentSameAsCurrent: input.isPermanentSameAsCurrent ?? true,
      permanentAddressStreet: input.isPermanentSameAsCurrent
        ? input.addressStreet?.trim() || null
        : input.permanentAddressStreet?.trim() || null,
      permanentAddressLine2: input.isPermanentSameAsCurrent
        ? input.addressLine2?.trim() || null
        : input.permanentAddressLine2?.trim() || null,
      permanentAddressCity: input.isPermanentSameAsCurrent
        ? input.addressCity?.trim() || null
        : input.permanentAddressCity?.trim() || null,
      permanentAddressDistrict: input.isPermanentSameAsCurrent
        ? input.addressDistrict?.trim() || null
        : input.permanentAddressDistrict?.trim() || null,
      permanentAddressState: input.isPermanentSameAsCurrent
        ? input.addressState?.trim() || null
        : input.permanentAddressState?.trim() || null,
      permanentAddressPostalCode: input.isPermanentSameAsCurrent
        ? input.addressPostalCode?.trim() || null
        : input.permanentAddressPostalCode?.trim() || null,
      permanentAddressCountry: input.isPermanentSameAsCurrent
        ? input.addressCountry?.trim() || null
        : input.permanentAddressCountry?.trim() || null,
    });

    return this.getFullProfile(ctx);
  }

  async updateEmergencyContacts(ctx: EmployeeContext, items: EmergencyContactItemInput[]) {
    if (!Array.isArray(items)) {
      throw new BadRequestError('Emergency contacts must be an array');
    }
    if (items.length > 2) {
      throw new BadRequestError(
        'At most two emergency contacts (one primary, one secondary) are allowed',
      );
    }

    const priorities = items.map((i) => i.priority);
    if (new Set(priorities).size !== priorities.length) {
      throw new BadRequestError('At most one primary and one secondary contact are allowed');
    }
    if (items.length > 0 && !priorities.includes('primary')) {
      throw new BadRequestError('A primary emergency contact is required');
    }

    for (const [i, item] of items.entries()) {
      if (!item) continue;
      if (!item.name || !item.name.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] name is required`);
      }
      if (!item.relationship || !item.relationship.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] relationship is required`);
      }
      if (!item.phone || !item.phone.trim()) {
        throw new BadRequestError(`Emergency contact [${i}] phone is required`);
      }
      if (item.priority !== 'primary' && item.priority !== 'secondary') {
        throw new BadRequestError(
          `Emergency contact [${i}] priority must be 'primary' or 'secondary'`,
        );
      }
    }

    await this.repo.updateEmergencyContacts(ctx.tenantId, ctx.companyId, ctx.id, items);
    return this.getFullProfile(ctx);
  }

  async updateFamilyMembers(ctx: EmployeeContext, items: FamilyMemberItemInput[]) {
    if (!Array.isArray(items)) {
      throw new BadRequestError('Family members must be an array');
    }
    if (items.length > 20) {
      throw new BadRequestError('Cannot exceed 20 family members');
    }

    const todayStr = this.getTodayDateString();
    for (const [i, item] of items.entries()) {
      if (!item) continue;
      if (!item.name || !item.name.trim()) {
        throw new BadRequestError(`Family member [${i}] name is required`);
      }
      if (!item.relationship || !item.relationship.trim()) {
        throw new BadRequestError(`Family member [${i}] relationship is required`);
      }
      if (item.dateOfBirth) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateOfBirth)) {
          throw new BadRequestError(`Family member [${i}] date of birth must be YYYY-MM-DD`);
        }
        if (item.dateOfBirth > todayStr) {
          throw new BadRequestError(`Family member [${i}] date of birth cannot be in the future`);
        }
      }
    }

    await this.repo.updateFamilyMembers(ctx.tenantId, ctx.companyId, ctx.id, items);
    return this.getFullProfile(ctx);
  }

  async getProfileChangeRequests(ctx: EmployeeContext): Promise<EssProfileChangeRequestDto[]> {
    const rawList = await this.repo.getProfileChangeRequests(ctx.tenantId, ctx.companyId, ctx.id);
    return rawList.map((r) => {
      const details = (r.details || {}) as Record<string, unknown>;
      const section = typeof details.section === 'string' ? details.section : 'personal';
      const rawChanges = (details.changes || {}) as Record<string, unknown>;
      const sanitizedChanges = this.sanitizeRequestChanges(section, rawChanges);

      return {
        id: r.id,
        requestType: r.requestType,
        subject: r.subject,
        section,
        reason: typeof details.reason === 'string' ? details.reason : null,
        changes: sanitizedChanges,
        details: {
          ...details,
          section,
          changes: sanitizedChanges,
        },
        status: r.status,
        reviewerNotes: r.reviewerNotes ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  }

  private sanitizeRequestChanges(
    section: string,
    rawChanges: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!rawChanges || typeof rawChanges !== 'object') return {};
    const sanitized: Record<string, unknown> = { ...rawChanges };

    const fieldName = String(rawChanges.field || '').toLowerCase();
    if (
      section === 'bank_account' ||
      fieldName.includes('bank') ||
      fieldName.includes('account') ||
      'accountNumber' in sanitized
    ) {
      if (typeof sanitized.proposedValue === 'string') {
        const val = sanitized.proposedValue.trim();
        sanitized.proposedValue = val.length > 4 ? `••••••••${val.slice(-4)}` : '••••••••';
      }
      if (typeof sanitized.accountNumber === 'string') {
        const val = sanitized.accountNumber.trim();
        sanitized.accountNumber = val.length > 4 ? `••••••••${val.slice(-4)}` : '••••••••';
      }
    }

    if (fieldName.includes('aadhaar')) {
      if (typeof sanitized.proposedValue === 'string') {
        const digits = sanitized.proposedValue.replace(/\D/g, '');
        sanitized.proposedValue = `•••• •••• ${digits.slice(-4) || '••••'}`;
      }
    } else if (fieldName.includes('pan')) {
      if (typeof sanitized.proposedValue === 'string') {
        const clean = sanitized.proposedValue.toUpperCase().replace(/\s/g, '');
        sanitized.proposedValue = clean.length >= 4 ? `••••••${clean.slice(-4)}` : '••••••••';
      }
    }

    return sanitized;
  }

  private maskDocumentIdentifier(
    documentName: string,
    rawNumber: string | null | undefined,
  ): string | null {
    if (!rawNumber || typeof rawNumber !== 'string') return null;
    const trimmed = rawNumber.trim();
    if (trimmed.length === 0) return null;

    const docNameLower = documentName.toLowerCase();

    // 1. Aadhaar Card (12 digits) - standard UIDAI masking: •••• •••• 1234
    if (docNameLower.includes('aadhaar') || docNameLower.includes('aadhar')) {
      const digitsOnly = trimmed.replace(/\D/g, '');
      const last4 = digitsOnly.slice(-4);
      return `•••• •••• ${last4.length === 4 ? last4 : '••••'}`;
    }

    // 2. PAN Card (10 chars, e.g. ABCDE1234F) - standard financial masking: ••••••1234F
    if (docNameLower.includes('pan')) {
      const clean = trimmed.toUpperCase().replace(/\s/g, '');
      if (clean.length >= 5) {
        return `••••••${clean.slice(-4)}`;
      }
      return '••••••••';
    }

    // 3. Passport (e.g. P1234567) - mask middle: P••••567
    if (docNameLower.includes('passport')) {
      const clean = trimmed.toUpperCase().replace(/\s/g, '');
      if (clean.length > 4) {
        return `${clean[0]}••••${clean.slice(-3)}`;
      }
      return '••••••••';
    }

    // 4. UAN, PF, ESI, Bank Account / Cheque
    if (
      docNameLower.includes('uan') ||
      docNameLower.includes('pf') ||
      docNameLower.includes('provident') ||
      docNameLower.includes('esi') ||
      docNameLower.includes('cheque') ||
      docNameLower.includes('passbook') ||
      docNameLower.includes('account')
    ) {
      const clean = trimmed.replace(/\s/g, '');
      if (clean.length > 4) {
        return `••••••••${clean.slice(-4)}`;
      }
      return '••••••••';
    }

    // 5. Generic fallback for other sensitive numbers
    const clean = trimmed.replace(/\s/g, '');
    if (clean.length > 4) {
      return `••••••••${clean.slice(-4)}`;
    }
    return '••••••••';
  }

  async getDocumentsWorkspace(ctx: EmployeeContext): Promise<{ documents: EssDocumentDto[] }> {
    const documents = await this.repo.getDocuments(ctx.tenantId, ctx.companyId, ctx.id);
    const safeDocuments: EssDocumentDto[] = documents.map((doc) => {
      const maskedNumber = this.maskDocumentIdentifier(doc.documentName, doc.documentNumber);
      // Only expose remarks if employee action/clarification is needed (rejected/resubmission)
      const safeRemarks =
        doc.status === 'resubmission_required' || doc.status === 'rejected'
          ? doc.verificationRemarks
          : null;
      const storageKey = doc.attachmentStorageKey ?? null;

      return {
        id: doc.id,
        category: doc.category,
        documentName: doc.documentName,
        documentNumber: maskedNumber,
        status: doc.status,
        expiryDate: doc.expiryDate ?? null,
        verificationRemarks: safeRemarks,
        attachmentName: doc.attachmentName ?? null,
        attachmentMimeType: doc.attachmentMimeType ?? null,
        attachmentSizeBytes: doc.attachmentSizeBytes ?? null,
        attachmentUrl: documentAttachmentUrl(storageKey),
        fileAvailable: Boolean(storageKey),
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
      };
    });
    return { documents: safeDocuments };
  }

  async submitDocument(ctx: EmployeeContext, input: SubmitDocumentInput): Promise<EssDocumentDto> {
    if (!input.category || !input.documentName) {
      throw new BadRequestError('Document category and name are required');
    }

    let uploadedMeta: {
      attachmentName: string;
      attachmentMimeType: string;
      attachmentSizeBytes: number;
      attachmentStorageKey: string;
    } | null = null;

    if (input.attachment !== undefined && input.attachment !== null) {
      const errors: Record<string, string> = {};
      const parsed = parseAttachmentInput(input.attachment, errors);
      if (!parsed || Object.keys(errors).length > 0) {
        throw new ValidationError('Validation failed for document upload', errors);
      }
      const ext = DOCUMENT_ATTACHMENT_EXT_BY_MIME[parsed.mimeType];
      const buffer = Buffer.from(parsed.dataBase64, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOCUMENT_ATTACHMENT_BYTES) {
        throw new ValidationError('Validation failed for document upload', {
          attachment: 'Attachment size must be between 1 byte and 5 MB',
        });
      }
      const storageKey = `tenants/${ctx.tenantId}/hrms/documents/${randomUUID()}${ext}`;
      const stored = await getStorageProvider().put({
        path: storageKey,
        data: buffer,
        contentType: parsed.mimeType,
      });
      uploadedMeta = {
        attachmentName: parsed.fileName,
        attachmentMimeType: parsed.mimeType,
        attachmentSizeBytes: buffer.byteLength,
        attachmentStorageKey: stored.key,
      };
    }

    let doc;
    try {
      doc = await this.repo.createDocument({
        tenantId: ctx.tenantId,
        companyId: ctx.companyId,
        employeeId: ctx.id,
        category: input.category,
        documentName: input.documentName.trim(),
        documentNumber: input.documentNumber?.trim(),
        expiryDate: input.expiryDate?.trim(),
        attachmentName: uploadedMeta?.attachmentName ?? null,
        attachmentMimeType: uploadedMeta?.attachmentMimeType ?? null,
        attachmentSizeBytes: uploadedMeta?.attachmentSizeBytes ?? null,
        attachmentStorageKey: uploadedMeta?.attachmentStorageKey ?? null,
      });
    } catch (err) {
      if (uploadedMeta?.attachmentStorageKey) {
        await getStorageProvider()
          .delete(uploadedMeta.attachmentStorageKey)
          .catch(() => {});
      }
      throw err;
    }

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Document Uploaded',
      message: `Your document "${input.documentName}" has been uploaded and queued for HR verification.`,
      type: 'info',
      link: '/ess/documents',
    });

    const storageKey = doc.attachmentStorageKey ?? null;
    return {
      id: doc.id,
      category: doc.category,
      documentName: doc.documentName,
      documentNumber: this.maskDocumentIdentifier(doc.documentName, doc.documentNumber),
      status: doc.status,
      expiryDate: doc.expiryDate ?? null,
      verificationRemarks: null,
      attachmentName: doc.attachmentName ?? null,
      attachmentMimeType: doc.attachmentMimeType ?? null,
      attachmentSizeBytes: doc.attachmentSizeBytes ?? null,
      attachmentUrl: documentAttachmentUrl(storageKey),
      fileAvailable: Boolean(storageKey),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async getRequestsWorkspace(ctx: EmployeeContext) {
    const [generalRequests, regularizations, onDutyList, overtimeList, compOffList] =
      await Promise.all([
        this.repo.getRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.attendance.getAttendanceRegularizations(ctx.tenantId, ctx.companyId, ctx.id),
        this.attendance.getAttendanceOnDutyRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.attendance.getAttendanceOvertimeRequests(ctx.tenantId, ctx.companyId, ctx.id),
        this.attendance.getAttendanceCompOffRequests(ctx.tenantId, ctx.companyId, ctx.id),
      ]);

    const mappedRegs = regularizations.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      companyId: r.companyId,
      employeeId: r.employeeId,
      requestType: 'attendance_regularization',
      subject: `Attendance Regularization for ${r.workday} (${r.requestNumber})`,
      status: (r.approvalStatus === 'submitted' ? 'pending' : r.approvalStatus) as
        'pending' | 'approved' | 'rejected' | 'cancelled',
      reviewerNotes: r.decisionReason ?? null,
      details: {
        requestNumber: r.requestNumber,
        workday: r.workday,
        regularizationType: r.requestType,
        proposedCheckIn: r.proposedCheckIn,
        proposedCheckOut: r.proposedCheckOut,
        reason: r.reason,
        decisionRemarks: r.decisionReason,
      },
      createdAt: r.submittedAt,
      updatedAt: r.updatedAt,
    }));

    const mappedOd = onDutyList.map((od) => {
      const isPending = od.status === 'submitted' || od.status === 'under_review';
      return {
        id: od.id,
        tenantId: od.tenantId,
        companyId: od.companyId,
        employeeId: od.employeeId,
        requestType: 'on_duty',
        subject: `On-Duty: ${od.odTypeName} (${od.startDate}${od.startDate !== od.endDate ? ` to ${od.endDate}` : ''})`,
        status: (isPending ? 'pending' : od.status) as
          'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: od.decisionReason ?? null,
        details: {
          requestNumber: od.requestNumber,
          startDate: od.startDate,
          endDate: od.endDate,
          durationType: od.durationType,
          odTypeName: od.odTypeName,
          reason: od.reason,
          decisionRemarks: od.decisionReason,
        },
        createdAt: od.submittedAt,
        updatedAt: od.reviewedAt ?? od.submittedAt,
      };
    });

    const mappedOt = overtimeList.map((ot) => {
      const isPending =
        ot.status === 'pending_approval' ||
        ot.status === 'submitted' ||
        (ot.status as string) === 'under_review';
      return {
        id: ot.id,
        tenantId: ot.tenantId,
        companyId: ot.companyId,
        employeeId: ot.employeeId,
        requestType: 'overtime',
        subject: `Overtime Request for ${ot.workDate} (${ot.requestNumber})`,
        status: (isPending ? 'pending' : ot.status) as
          'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: ot.reviewNotes ?? null,
        details: {
          requestNumber: ot.requestNumber,
          workDate: ot.workDate,
          claimedOtMinutes: ot.eligibleOtMinutes || ot.extraWorkedMinutes,
          approvedOtMinutes: ot.approvedOtMinutes,
          reason: ot.reason,
          decisionRemarks: ot.reviewNotes,
        },
        createdAt: ot.createdAt,
        updatedAt: ot.reviewedAt ?? ot.createdAt,
      };
    });

    const mappedCo = compOffList.map((co) => {
      const isPending =
        co.status === 'pending_approval' ||
        co.status === 'submitted' ||
        (co.status as string) === 'under_review';
      return {
        id: co.id,
        tenantId: co.tenantId,
        companyId: co.companyId,
        employeeId: co.employeeId,
        requestType: 'comp_off',
        subject: `Comp-Off Request for ${co.workDate} (${co.requestNumber})`,
        status: (isPending
          ? 'pending'
          : co.status === 'withdrawn' || co.status === 'cancelled'
            ? 'cancelled'
            : co.status) as 'pending' | 'approved' | 'rejected' | 'cancelled',
        reviewerNotes: co.reviewNotes ?? null,
        details: {
          requestNumber: co.requestNumber,
          workDate: co.workDate,
          requestedCreditDays: co.requestedCreditDays,
          approvedCreditDays: co.approvedCreditDays,
          reason: co.reason,
          decisionRemarks: co.reviewNotes,
        },
        createdAt: co.createdAt,
        updatedAt: co.reviewedAt ?? co.createdAt,
      };
    });

    const allRequests = [...generalRequests, ...mappedRegs, ...mappedOd, ...mappedOt, ...mappedCo];

    allRequests.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    return { requests: allRequests };
  }

  async createServiceRequest(
    ctx: EmployeeContext,
    input: {
      requestType: 'document_request' | 'general_service';
      subject: string;
      details?: Record<string, unknown>;
    },
  ) {
    if (!input.requestType || !input.subject) {
      throw new BadRequestError('Request type and subject are required');
    }
    const request = await this.repo.createRequest({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      requestType: input.requestType,
      subject: input.subject.trim(),
      details: input.details || {},
    });

    await this.notifications.createNotification({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      employeeId: ctx.id,
      title: 'Request Submitted',
      message: `Your request "${input.subject}" has been submitted for review.`,
      type: 'info',
      link: '/ess/requests',
    });

    return request;
  }

  async cancelRequest(ctx: EmployeeContext, requestId: string, actorUserId?: string) {
    if (requestId.startsWith('reg_')) {
      await attendanceRegularizationService.cancelRequest(
        ctx.tenantId,
        ctx.companyId,
        requestId,
        'Cancelled by employee via ESS',
        ctx.id,
      );
      return { id: requestId, status: 'cancelled' };
    }
    if (requestId.startsWith('att_co_req_')) {
      await essCompOffService.withdraw(
        ctx,
        requestId,
        'Cancelled by employee via ESS',
        actorUserId ?? ctx.id,
      );
      return { id: requestId, status: 'cancelled' };
    }
    const cancelled = await this.repo.cancelRequest(requestId, ctx.id);
    return cancelled;
  }

  private getTodayDateString(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
