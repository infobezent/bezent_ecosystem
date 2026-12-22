import type { CompanyAccess } from '../../../../platform/access/types/access.types.js';
import type { OperationsViewer } from './leaveOperations.service.js';

const HR_OVERRIDE_PERMISSIONS = ['hrms.leave.settings_manage', 'hrms.leave.settings.manage'];
/** Holding any of these makes the leave data scope company-wide; otherwise it is the reportees. */
const COMPANY_SCOPE_PERMISSIONS = [
  ...HR_OVERRIDE_PERMISSIONS,
  'hrms.leave.settings_view',
  'hrms.leave.settings.view',
  'hrms.leave.apply_on_behalf',
];

/** What the signed-in person may see and do in Leave Operations. */
export function viewerFor(access: CompanyAccess | undefined, userId: string): OperationsViewer {
  const permissions: string[] = access?.permissions ?? [];
  const has = (keys: string[]) => keys.some((p) => permissions.includes(p));
  const companyWide =
    !!access?.isTenantAdmin || !!access?.isPlatformOversight || has(COMPANY_SCOPE_PERMISSIONS);
  return {
    userId,
    scope: companyWide
      ? { kind: 'company' }
      : { kind: 'team', managerEmployeeId: access?.employeeId ?? null },
    isHrOverride: has(HR_OVERRIDE_PERMISSIONS),
    canBackdateOverride: has(['hrms.leave.backdated_override']),
    canPayrollOverride: has(['hrms.leave.payroll_override']),
  };
}
