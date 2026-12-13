import { describe, expect, it } from 'vitest';
import { APPLICATIONS } from './applications';
import { buildAiNavigationManifest, renderAiNavigationModule } from './aiNavigationManifest';

/** The API's copy of the manifest (ADR-023); written by `vitest -u` on this file. */
const API_GENERATED_MODULE = '../../../../api/src/platform/ai/catalog/aiNavigation.generated.ts';

describe('BEZENT AI navigation manifest (ADR-023)', () => {
  const entries = buildAiNavigationManifest(APPLICATIONS);
  const byId = new Map(entries.map((e) => [e.id, e]));

  it('matches the API generated module (after changing navigation, rerun this test with -u)', async () => {
    await expect(renderAiNavigationModule(entries)).toMatchFileSnapshot(API_GENERATED_MODULE);
  });

  it('covers every assistant workspace and leaves tenant administration out', () => {
    const workspaces = new Set(entries.map((e) => e.workspace));
    expect([...workspaces].sort()).toEqual(['company_admin', 'ess', 'hrms', 'super_admin']);
    expect(entries.some((e) => e.id.startsWith('tenant-admin.'))).toBe(false);
  });

  it('gives every page a unique id and a path inside its application', () => {
    expect(byId.size).toBe(entries.length);
    const basePath = new Map(APPLICATIONS.map((app) => [app.id, app.basePath]));
    for (const entry of entries) {
      const appId = entry.id.split('.')[0]!;
      expect(entry.path.startsWith(`${basePath.get(appId)}/`), entry.id).toBe(true);
    }
  });

  it('resolves sub-pages to the same paths as the sidebar', () => {
    expect(byId.get('hrms.leave.requests')?.path).toBe('/hrms/leave/requests');
    expect(byId.get('hrms.payroll')?.path).toBe('/hrms/payroll');
    expect(byId.get('ess.leave')?.path).toBe('/ess/leave');
  });

  it('gates an hrms.* page on its own permission only, as the sidebar does', () => {
    expect(byId.get('hrms.payroll')?.permissionGroups).toEqual([['hrms.payroll.view']]);
    for (const entry of entries) {
      for (const group of entry.permissionGroups) expect(group, entry.id).toHaveLength(1);
    }
  });

  it('requires the sub-page permission on top of the area permission, once', () => {
    const roles = byId.get('company-admin.access.roles')!;
    expect(roles.permissionGroups.at(-1)).toEqual(['company.roles.view']);
    for (const entry of entries) {
      const groups = entry.permissionGroups.map((g) => g.join('|'));
      expect(new Set(groups).size, entry.id).toBe(groups.length);
    }
  });

  it('makes pages findable by area, label, label parts, ids and catalog keywords', () => {
    const offers = byId.get('hrms.recruitment.offers')!;
    expect(offers.area).toBe('Hiring');
    expect(offers.label).toBe('Offers');
    expect(offers.keywords).toEqual(expect.arrayContaining(['hiring', 'recruitment', 'offers']));
    expect(byId.get('company-admin.access.roles')!.keywords).toEqual(
      expect.arrayContaining(['roles & permissions', 'roles', 'permissions']),
    );
    expect(byId.get('hrms.attendance.regularization')!.keywords).toContain('regularization');
  });
});
