import { AppError, NotFoundError } from '../../../../app/errors/AppError.js';
import { accessResolverService } from '../../../../platform/access/service/accessResolver.service.js';
import type { AuthenticatedUser } from '../../../../platform/auth/types/auth.types.js';
import type { MediaAccessRule } from '../../../../platform/data/files/mediaAccessRules.js';
import { leaveOperationsRepository } from '../repository/leaveOperations.repository.js';
import { leaveApprovalsService } from './leaveApprovals.service.js';
import { leaveOperationsService } from './leaveOperations.service.js';
import { viewerFor } from './leaveViewer.js';

const LEAVE_READ = ['hrms.leave.view', 'hrms.leave.approve'];

/**
 * A leave attachment (often a medical certificate) is readable by the employee, the people asked
 * to decide the request (including their delegates), and anyone who can open it in Leave
 * Operations. Everyone else in the company is refused.
 */
export async function canReadLeaveAttachment(
  user: AuthenticatedUser,
  tenantId: string,
  storageKey: string,
): Promise<boolean> {
  const request = await leaveOperationsRepository.findByAttachmentKey(tenantId, storageKey);
  if (!request) return false;
  const { companyId, requestId } = request;

  let access;
  try {
    access = await accessResolverService.resolveCompanyAccess(user, companyId);
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 403) return false;
    throw err;
  }

  const actor = await leaveApprovalsService.resolveActor(tenantId, companyId, user.id, false);
  if (actor.employeeId === request.employeeId) return true;

  const approverIds = [actor.employeeId, ...(actor.delegatorIds ?? [])];
  const steps = await leaveOperationsRepository.listApprovalActors(requestId);
  const involved = steps.some(
    (s) =>
      s.actedByUserId === user.id ||
      (s.approverEmployeeId !== null && approverIds.includes(s.approverEmployeeId)) ||
      (s.approverRoleId !== null && (actor.roleIds ?? []).includes(s.approverRoleId)),
  );
  if (involved) return true;

  if (!LEAVE_READ.some((p) => (access.permissions as string[]).includes(p))) return false;
  try {
    const viewer = viewerFor(access, user.id);
    await leaveOperationsService.getRequest(tenantId, companyId, viewer, requestId);
    return true;
  } catch (err) {
    if (err instanceof NotFoundError) return false;
    throw err;
  }
}

export const leaveAttachmentAccessRule: MediaAccessRule = {
  folder: 'ess/leave/',
  canRead: canReadLeaveAttachment,
};
