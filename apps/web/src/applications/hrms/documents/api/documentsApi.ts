import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';

/**
 * Documents API client — the canonical employee-document lifecycle.
 * Real backend only; failures surface as `DocumentsApiError`, never as
 * fallback data.
 */

export type DocumentCategory =
  | 'personal_identity'
  | 'address_proof'
  | 'education'
  | 'previous_employment'
  | 'bank_payroll'
  | 'tax_other';

export type DocumentStatus =
  'pending' | 'under_review' | 'verified' | 'rejected' | 'resubmission_required' | 'expired';

export type DocumentView = 'all' | 'pending_review' | 'expiring' | 'expired';

export type ExpiryState = 'expired' | 'expiring' | 'valid' | null;

export interface EmployeeDocumentAttachmentInput {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface SelectedDocumentAttachment extends EmployeeDocumentAttachmentInput {
  sizeBytes: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export function inferDocumentMimeType(file: File): string {
  const normalized = file.type.trim().toLowerCase();
  if (ALLOWED_DOCUMENT_MIME_TYPES.has(normalized)) return normalized;
  const dotIdx = file.name.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = file.name.slice(dotIdx).toLowerCase();
    return MIME_BY_EXT[ext] ?? normalized;
  }
  return normalized;
}

export function readFileAsDocumentAttachment(file: File): Promise<SelectedDocumentAttachment> {
  const mimeType = inferDocumentMimeType(file);
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
    return Promise.reject(
      new Error('Unsupported file format. Please upload a PDF, PNG, JPG, or WEBP file.'),
    );
  }
  if (file.size === 0 || file.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return Promise.reject(new Error('File size must be greater than 0 bytes and at most 5 MB.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] || '' : result;
      if (!base64) {
        reject(new Error('Could not read the selected file.'));
        return;
      }
      resolve({
        fileName: file.name,
        mimeType,
        dataBase64: base64,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  departmentId: string | null;
  departmentName: string | null;
  category: DocumentCategory;
  documentName: string;
  documentNumber: string | null;
  status: DocumentStatus;
  expiryDate: string | null;
  expiryState: ExpiryState;
  verificationRemarks: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  attachmentUrl?: string | null;
  fileAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export function resolveDocumentAttachmentHref(attachmentUrl?: string | null): string | null {
  if (!attachmentUrl) return null;
  if (attachmentUrl.startsWith('/api/v1/')) {
    return `${appConfig.apiBaseUrl.replace(/\/+$/, '')}${attachmentUrl.slice('/api/v1'.length)}`;
  }
  return attachmentUrl;
}

export interface DocumentsPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface DocumentListResponse {
  data: EmployeeDocument[];
  pagination: DocumentsPagination;
  counts: Record<DocumentView, number>;
}

export interface ListDocumentsQuery {
  view?: DocumentView;
  search?: string;
  category?: DocumentCategory;
  status?: DocumentStatus;
  departmentId?: string;
  employeeId?: string;
  page?: number;
  pageSize?: number;
}

export class DocumentsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'DocumentsApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}${path}`, options);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const error = (body as { error?: { message?: string; code?: string } } | null)?.error;
    throw new DocumentsApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }
  return body as T;
}

export async function fetchDocuments(
  query: ListDocumentsQuery = {},
): Promise<DocumentListResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return request<DocumentListResponse>(`/hrms/employee-documents${qs ? `?${qs}` : ''}`);
}

export async function fetchDocument(id: string): Promise<EmployeeDocument> {
  const body = await request<{ data: EmployeeDocument }>(
    `/hrms/employee-documents/${encodeURIComponent(id)}`,
  );
  return body.data;
}

export interface CreateEmployeeDocumentInput {
  employeeId: string;
  category: DocumentCategory;
  documentName: string;
  documentNumber?: string | null;
  expiryDate?: string | null;
  attachment?: EmployeeDocumentAttachmentInput;
}

export async function createDocument(
  input: CreateEmployeeDocumentInput,
): Promise<EmployeeDocument> {
  const body = await request<{ data: EmployeeDocument }>('/hrms/employee-documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return body.data;
}

export interface UpdateEmployeeDocumentInput {
  category?: DocumentCategory;
  documentName?: string;
  documentNumber?: string | null;
  expiryDate?: string | null;
  status?: DocumentStatus;
  verificationRemarks?: string | null;
  attachment?: EmployeeDocumentAttachmentInput;
  removeAttachment?: boolean;
}

export async function updateDocument(
  id: string,
  input: UpdateEmployeeDocumentInput,
): Promise<EmployeeDocument> {
  const body = await request<{ data: EmployeeDocument }>(
    `/hrms/employee-documents/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return body.data;
}
