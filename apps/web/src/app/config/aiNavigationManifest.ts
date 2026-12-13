import type { BezentApplication } from '../../shared/types/application';
import type { NavDestination } from '../../shared/types/navigation';
import { destinationPath } from '../../shared/utils/navigation';

/**
 * Builds the BEZENT AI navigation manifest (ADR-023) from the registered
 * applications' navigation catalogs, so the assistant knows every page
 * without a second hand-written list. The manifest is written to
 * `apps/api/src/platform/ai/catalog/aiNavigation.generated.ts` by
 * `aiNavigationManifest.test.ts`; the API never imports web code.
 *
 * Product metadata only: labels, descriptions, keywords, paths and the
 * permissions that gate each page. The API re-checks every permission.
 */

/** Assistant workspace (API `WorkspaceId`) per registered application id. */
const WORKSPACE_BY_APPLICATION: Readonly<Record<string, AiNavigationWorkspace>> = {
  hrms: 'hrms',
  ess: 'ess',
  'company-admin': 'company_admin',
  'super-admin': 'super_admin',
};

/** The sidebar also shows any `hrms.*` destination to holders of this permission. */
const HRMS_ADMINISTRATION_PERMISSION = 'hrms.administration.view';

export type AiNavigationWorkspace = 'hrms' | 'ess' | 'company_admin' | 'super_admin';

export interface AiNavigationEntry {
  /** `<application>.<destination>[.<child>]`; the id an AI model may pick. */
  id: string;
  workspace: AiNavigationWorkspace;
  /** The destination's label, e.g. "Leave". */
  area: string;
  /** The page's own label: a child's label, or the area for a page without children. */
  label: string;
  description?: string;
  /** Lower-case words and phrases that point to this page. */
  keywords: string[];
  path: string;
  /** Every group must be met by holding at least one of its permissions. */
  permissionGroups: string[][];
}

function destinationGroups(destination: NavDestination): string[][] {
  const key = destination.permissionKey;
  if (!key) return [];
  return [key.startsWith('hrms.') ? [key, HRMS_ADMINISTRATION_PERMISSION] : [key]];
}

/** A label, its parts ("Roles & Permissions" → roles, permissions) and its id as words. */
function namesOf(label: string, id: string): string[] {
  const parts = label.split(/\s*[&/,]\s*/);
  return [label, ...(parts.length > 1 ? parts : []), id.replace(/[-_]+/g, ' ')];
}

function keywordsOf(...sources: Array<string | readonly string[] | undefined>): string[] {
  const words = sources.flatMap((s) => (s === undefined ? [] : typeof s === 'string' ? [s] : s));
  return [...new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean))];
}

function withGroup(groups: string[][], permissionKey: string | undefined): string[][] {
  if (!permissionKey || groups.some((g) => g.length === 1 && g[0] === permissionKey)) {
    return groups;
  }
  return [...groups, [permissionKey]];
}

export function buildAiNavigationManifest(
  applications: readonly BezentApplication[],
): AiNavigationEntry[] {
  const entries: AiNavigationEntry[] = [];
  for (const app of applications) {
    const workspace = WORKSPACE_BY_APPLICATION[app.id];
    if (!workspace) continue;

    for (const destination of app.navigation.destinations) {
      const area = destination.label;
      const description = destination.description?.trim() || undefined;
      const groups = destinationGroups(destination);
      const areaKeywords = [
        namesOf(area, destination.id),
        destination.flyoutTitle,
        destination.keywords,
      ];

      if (!destination.children?.length) {
        entries.push({
          id: `${app.id}.${destination.id}`,
          workspace,
          area,
          label: area,
          ...(description ? { description } : {}),
          keywords: keywordsOf(...areaKeywords),
          path: destinationPath(app.basePath, destination),
          permissionGroups: groups,
        });
        continue;
      }

      for (const child of destination.children) {
        entries.push({
          id: `${app.id}.${destination.id}.${child.id}`,
          workspace,
          area,
          label: child.label,
          ...(description ? { description } : {}),
          keywords: keywordsOf(...areaKeywords, namesOf(child.label, child.id)),
          path: destinationPath(app.basePath, destination, child.id),
          permissionGroups: withGroup(groups, child.permissionKey),
        });
      }
    }
  }
  return entries;
}

/** Source of the API's generated module; formatting is fixed so the snapshot is stable. */
export function renderAiNavigationModule(entries: readonly AiNavigationEntry[]): string {
  return [
    '// GENERATED FILE: do not edit. Source: the web navigation catalogs (ADR-023).',
    '// Regenerate: npm run test --workspace=apps/web -- -u src/app/config/aiNavigationManifest.test.ts',
    "import type { AiNavigationEntry } from '../types/ai.types.js';",
    '',
    `export const AI_NAVIGATION_ENTRIES: readonly AiNavigationEntry[] = ${JSON.stringify(entries, null, 2)};`,
    '',
  ].join('\n');
}
