import { AppError } from '../../../../app/errors/AppError.js';
import { accessResolverService } from '../../../../platform/access/service/accessResolver.service.js';
import type { AuthenticatedUser } from '../../../../platform/auth/types/auth.types.js';
import type { MediaAccessRule } from '../../../../platform/data/files/mediaAccessRules.js';
import { EmployeeDocumentRepository } from '../repository/employeeDocument.repository.js';

const DOCUMENT_READ_PERMISSIONS = ['hrms.documents.read', 'hrms.documents.manage'];
const defaultRepo = new EmployeeDocumentRepository();

/**
 * Employee document files may contain sensitive PII (passports, tax IDs, bank
 * proof). Allow reads only for the employee who owns the document or users in
 * the owning company holding `hrms.documents.read` / `hrms.documents.manage`.
 */
export async function canReadEmployeeDocumentAttachment(
  user: AuthenticatedUser,
  tenantId: string,
  storageKey: string,
  repo: EmployeeDocumentRepository = defaultRepo,
): Promise<boolean> {
  const doc = await repo.findByAttachmentKey(tenantId, storageKey);
  if (!doc) return false;

  let access;
  try {
    access = await accessResolverService.resolveCompanyAccess(user, doc.companyId);
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 403) return false;
    throw err;
  }

  if (doc.employeeUserId && doc.employeeUserId === user.id) {
    return true;
  }

  return DOCUMENT_READ_PERMISSIONS.some((p) => (access.permissions as string[]).includes(p));
}

export const employeeDocumentAttachmentAccessRule: MediaAccessRule = {
  folder: 'hrms/documents/',
  canRead: canReadEmployeeDocumentAttachment,
};
