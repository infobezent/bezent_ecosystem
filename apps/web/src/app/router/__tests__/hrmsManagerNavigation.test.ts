import { describe, it, expect } from 'vitest';
import { hrmsApplication } from '../../../applications/hrms';
import { holdsPermission } from '../../../platform/auth/AuthProvider';
import { toShellLauncher, toShellNavItems } from '../shellNavigation';

/**
 * The system `manager` role (API `SYSTEM_ROLES`) as `/access` sends it, aliases
 * expanded. `hrms.employees.view` brings its legacy alias `hrms.administration.view`
 * with it, which once showed line managers every HRMS module.
 */
const LINE_MANAGER = new Set([
  'hrms.administration.read',
  'hrms.administration.view',
  'hrms.attendance.manage',
  'hrms.attendance.read',
  'hrms.attendance.regularize',
  'hrms.attendance.view',
  'hrms.employees.read',
  'hrms.employees.view',
  'hrms.leave.approve',
  'hrms.leave.read',
  'hrms.leave.view',
  'hrms.team.read',
  'hrms.team.view',
]);

const canFor = (held: ReadonlySet<string>) => (permission: string) =>
  holdsPermission(held, permission);

describe('HRMS navigation for a line manager', () => {
  const can = canFor(LINE_MANAGER);

  it('does not treat hrms.administration.view as a grant for other HRMS permissions', () => {
    expect(can('hrms.employees.view')).toBe(true);
    expect(can('hrms.leave.approve')).toBe(true);
    expect(can('hrms.payroll.view')).toBe(false);
    expect(can('hrms.dashboard.view')).toBe(false);
    expect(can('hrms.employees.create')).toBe(false);
    expect(can('hrms.employees.update')).toBe(false);
    expect(can('hrms.settings.manage')).toBe(false);
  });

  it('still accepts the read/view and update/edit spellings', () => {
    expect(holdsPermission(new Set(['hrms.leave.read']), 'hrms.leave.view')).toBe(true);
    expect(holdsPermission(new Set(['hrms.employees.edit']), 'hrms.employees.update')).toBe(true);
  });

  it('shows only the HRMS destinations the role grants in the sidebar', () => {
    const ids = toShellNavItems(hrmsApplication, undefined, can).map((item) => item.id);
    expect(ids.sort()).toEqual(['attendance', 'leave', 'workforce']);
  });

  it('offers only those destinations in the More launcher', () => {
    const launcher = toShellLauncher(hrmsApplication, undefined, () => {}, can);
    const ids = launcher.items.map((item) => item.id);
    expect(ids).not.toContain('payroll');
    expect(ids).not.toContain('compensation');
    expect(ids.every((id) => ['attendance', 'leave', 'workforce'].includes(id))).toBe(true);
  });

  it('shows a module once the role grants its own permission', () => {
    const withPayroll = canFor(new Set([...LINE_MANAGER, 'hrms.payroll.view']));
    const launcher = toShellLauncher(hrmsApplication, undefined, () => {}, withPayroll);
    expect(launcher.items.map((item) => item.id)).toContain('payroll');
  });
});
