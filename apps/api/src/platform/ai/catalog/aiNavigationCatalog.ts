import type { AiNavigationEntry } from '../types/ai.types.js';
import type { AiAssistantActionDefinition } from './aiAssistantCatalog.js';
import { AI_NAVIGATION_ENTRIES } from './aiNavigation.generated.js';

/**
 * Every product page the BEZENT AI Assistant knows (ADR-023), generated from
 * the web navigation catalogs into `aiNavigation.generated.ts`. Each page is
 * an action the assistant may suggest or offer to Gemini only after
 * `canOpenAction` confirms the caller holds its workspace and permissions.
 */
export interface AiNavigationPage {
  entry: AiNavigationEntry;
  action: AiAssistantActionDefinition;
}

/** "Leave → Requests", or just the area for a page without sub-pages. */
export function pageTitle(entry: AiNavigationEntry): string {
  return entry.area === entry.label ? entry.area : `${entry.area} → ${entry.label}`;
}

export const AI_NAVIGATION_PAGES: readonly AiNavigationPage[] = AI_NAVIGATION_ENTRIES.map(
  (entry) => ({
    entry,
    action: {
      id: entry.id,
      label: pageTitle(entry),
      path: entry.path,
      workspace: entry.workspace,
      anyPermission: [],
      permissionGroups: entry.permissionGroups,
    },
  }),
);
