import { randomUUID } from 'node:crypto';
import {
  EmployeeDocumentRepository,
  type EmployeeDocumentRow,
  type ExpiryWindow,
} from '../repository/employeeDocument.repository.js';
import { EmployeeRepository } from '../../employees/repository/employee.repository.js';
import {
  validateCreateEmployeeDocument,
  validateListEmployeeDocumentsQuery,
  validateUpdateEmployeeDocument,
} from '../validation/employeeDocument.schema.js';
import {
  DOCUMENT_ATTACHMENT_EXT_BY_MIME,
  EXPIRY_WARNING_DAYS,
  MAX_DOCUMENT_ATTACHMENT_BYTES,
  type EmployeeDocumentAttachmentInput,
  type EmployeeDocumentListItem,
  type ExpiryState,
  type PaginatedEmployeeDocumentsResult,
  type PersistedEmployeeDocumentAttachment,
} from '../types/employeeDocument.types.js';
import { NotFoundError, ValidationError } from '../../../../app/errors/AppError.js';
import { getStorageProvider } from '../../../../platform/data/files/fileStorage.js';

/** Where a stored employee document file is served from. */
export function documentAttachmentUrl(storageKey: string | null): string | null {
  return storageKey ? `/api/v1/platform/media/${storageKey}` : null;
}

/** Server-local calendar date as YYYY-MM-DD. */
export function todayIsoDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function expiryWindow(today: string): ExpiryWindow {
  return { today, warningUntil: addDays(today, EXPIRY_WARNING_DAYS) };
}

/** Expiry state from the real expiry date only; documents without one have none. */
export function expiryStateOf(expiryDate: string | null, window: ExpiryWindow): ExpiryState {
  if (!expiryDate) return null;
  if (expiryDate < window.today) return 'expired';
  if (expiryDate <= window.warningUntil) return 'expiring';
  return 'valid';
}

/**
 * Documents domain service — the canonical employee-document lifecycle.
 * Stores optional binary attachments via the platform file storage provider.
 */
export class EmployeeDocumentService {
  constructor(
    private readonly repo = new EmployeeDocumentRepository(),
    private readonly employeeRepo = new EmployeeRepository(),
    private readonly today: () => string = todayIsoDate,
  ) {}

  private toItem(row: EmployeeDocumentRow, window: ExpiryWindow): EmployeeDocumentListItem {
    const attachmentStorageKey = row.attachmentStorageKey ?? null;
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeNumber: row.employeeNumber,
      employeeName: row.employeeLastName
        ? `${row.employeeFirstName} ${row.employeeLastName}`
        : row.employeeFirstName,
      departmentId: row.departmentId,
      departmentName: row.departmentName,
      category: row.category,
      documentName: row.documentName,
      documentNumber: row.documentNumber,
      status: row.status,
      expiryDate: row.expiryDate,
      expiryState: expiryStateOf(row.expiryDate, window),
      verificationRemarks: row.verificationRemarks,
      attachmentName: row.attachmentName ?? null,
      attachmentMimeType: row.attachmentMimeType ?? null,
      attachmentSizeBytes: row.attachmentSizeBytes ?? null,
      attachmentUrl: documentAttachmentUrl(attachmentStorageKey),
      fileAvailable: Boolean(attachmentStorageKey),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async listDocuments(
    tenantId: string,
    companyId: string,
    query: Record<string, unknown> = {},
  ): Promise<PaginatedEmployeeDocumentsResult> {
    const params = validateListEmployeeDocumentsQuery(query);
    const window = expiryWindow(this.today());
    const { rows, totalItems, counts } = await this.repo.list(tenantId, companyId, params, window);

    return {
      items: rows.map((row) => this.toItem(row, window)),
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / params.pageSize) || 1,
      },
      counts,
    };
  }

  async getDocument(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<EmployeeDocumentListItem> {
    const row = await this.repo.getById(tenantId, companyId, id);
    if (!row) {
      throw new NotFoundError(`Employee document not found for ID: ${id}`);
    }
    return this.toItem(row, expiryWindow(this.today()));
  }

  private async uploadAttachment(
    tenantId: string,
    attachment: EmployeeDocumentAttachmentInput,
  ): Promise<PersistedEmployeeDocumentAttachment> {
    const ext = DOCUMENT_ATTACHMENT_EXT_BY_MIME[attachment.mimeType];
    const buffer = Buffer.from(attachment.dataBase64, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOCUMENT_ATTACHMENT_BYTES) {
      throw new ValidationError('Validation failed for employee document', {
        attachment: 'Attachment size must be between 1 byte and 5 MB',
      });
    }
    const storageKey = `tenants/${tenantId}/hrms/documents/${randomUUID()}${ext}`;
    const stored = await getStorageProvider().put({
      path: storageKey,
      data: buffer,
      contentType: attachment.mimeType,
    });
    return {
      attachmentName: attachment.fileName,
      attachmentMimeType: attachment.mimeType,
      attachmentSizeBytes: buffer.byteLength,
      attachmentStorageKey: stored.key,
    };
  }

  /** Records document metadata and optional file attachment for an employee of the active company (status Pending). */
  async createDocument(
    tenantId: string,
    companyId: string,
    input: unknown,
  ): Promise<EmployeeDocumentListItem> {
    const dto = validateCreateEmployeeDocument(input);
    const employee = await this.employeeRepo.getById(tenantId, companyId, dto.employeeId);
    if (!employee) {
      throw new NotFoundError(`Employee not found for ID: ${dto.employeeId}`);
    }

    let attachmentMeta: PersistedEmployeeDocumentAttachment | null = null;
    if (dto.attachment) {
      attachmentMeta = await this.uploadAttachment(tenantId, dto.attachment);
    }

    try {
      const id = await this.repo.create(tenantId, companyId, dto, attachmentMeta);
      return await this.getDocument(tenantId, companyId, id);
    } catch (err) {
      if (attachmentMeta?.attachmentStorageKey) {
        await getStorageProvider()
          .delete(attachmentMeta.attachmentStorageKey)
          .catch(() => {});
      }
      throw err;
    }
  }

  /** Updates metadata, verification fields, or stored file on an existing document/manual record. */
  async updateDocument(
    tenantId: string,
    companyId: string,
    id: string,
    input: unknown,
  ): Promise<EmployeeDocumentListItem> {
    const existing = await this.repo.getById(tenantId, companyId, id);
    if (!existing) {
      throw new NotFoundError(`Employee document not found for ID: ${id}`);
    }

    const dto = validateUpdateEmployeeDocument(input);
    let attachmentUpdate: PersistedEmployeeDocumentAttachment | null | undefined;

    if (dto.attachment) {
      attachmentUpdate = await this.uploadAttachment(tenantId, dto.attachment);
    } else if (dto.removeAttachment) {
      attachmentUpdate = null;
    }

    try {
      await this.repo.update(tenantId, companyId, id, dto, attachmentUpdate);
    } catch (err) {
      if (attachmentUpdate && attachmentUpdate.attachmentStorageKey) {
        await getStorageProvider()
          .delete(attachmentUpdate.attachmentStorageKey)
          .catch(() => {});
      }
      throw err;
    }

    // Delete replaced/removed binary only after DB update commits safely.
    const previousKey = existing.attachmentStorageKey;
    if (
      previousKey &&
      attachmentUpdate !== undefined &&
      previousKey !== attachmentUpdate?.attachmentStorageKey
    ) {
      await getStorageProvider()
        .delete(previousKey)
        .catch(() => {});
    }

    return this.getDocument(tenantId, companyId, id);
  }
}
