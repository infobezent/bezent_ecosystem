export type AiProvider = 'gemini';

export interface AiFeatureToggles {
  smartEmployeeImport: boolean;
}

export interface CompanyAiSettingsDto {
  enabled: boolean;
  strictLocalOnly: boolean;
  provider: AiProvider;
  model: string;
  hasApiKey: boolean;
  hasServerFallbackKey: boolean;
  features: AiFeatureToggles;
  updatedAt: string | null;
}

export interface UpdateCompanyAiSettingsInput {
  enabled?: boolean;
  strictLocalOnly?: boolean;
  provider?: AiProvider;
  model?: string;
  apiKey?: string | null;
  features?: Partial<AiFeatureToggles>;
}

export type ColumnShapeTag =
  'empty' | 'email' | 'phone' | 'date_iso' | 'date_dmy' | 'date_mdy' | 'number' | 'text';

export interface HeaderMappingInferenceRequest {
  headers: Array<{ index: number; header: string; shape: ColumnShapeTag }>;
  targetFields: string[];
}

export interface HeaderMappingInferenceResult {
  mappings: Record<number, string>;
  source: 'local' | 'gemini';
}

/* ── BEZENT AI Assistant (POST /api/v1/platform/ai/chat) ───────────── */

/** `records`: read from the caller's own records; never cached or sent to a model (ADR-029). */
export type AiAnswerSource = 'local' | 'gemini' | 'records';

/** An earlier message of the same conversation, as the browser remembers it (ADR-028). */
export interface AiChatHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiChatRequest {
  /** The caller's question, trimmed (1–1000 characters). */
  message: string;
  /** Oldest first. Client-supplied and untrusted: context for the model only. */
  history?: AiChatHistoryMessage[];
}

/** A navigation shortcut the caller's own permissions allow them to open. */
export interface AiSuggestedAction {
  label: string;
  path: string;
}

/** A leave request read from the question, for the person to check and submit (ADR-030). */
export interface AiLeaveRequestCard {
  type: 'leave_request';
  from: string;
  to: string;
  /** A word from the leave type's name, such as "sick". */
  leaveType?: string;
  session?: 'first_half' | 'second_half';
}

export interface AiChatResponse {
  reply: string;
  source: AiAnswerSource;
  suggestedActions: AiSuggestedAction[];
  card?: AiLeaveRequestCard;
}

/**
 * The only facts about the caller the assistant may use: effective
 * permission ids and workspace ids from `req.access`. Never names, emails,
 * employee records or company master data.
 */
export interface AiCallerScope {
  permissions: readonly string[];
  workspaces: readonly string[];
}

/**
 * One product page from the web navigation catalogs (ADR-023), as listed in
 * the generated `catalog/aiNavigation.generated.ts`. Product metadata only.
 */
export interface AiNavigationEntry {
  /** `<application>.<destination>[.<child>]`; the id an AI model may pick. */
  id: string;
  workspace: 'hrms' | 'ess' | 'company_admin' | 'super_admin';
  /** The destination's label, e.g. "Leave". */
  area: string;
  /** The page's own label: a sub-page's label, or the area for a page without sub-pages. */
  label: string;
  description?: string;
  /** Lower-case words and phrases that point to this page. */
  keywords: readonly string[];
  path: string;
  /** Every group must be met by holding at least one of its permissions. */
  permissionGroups: readonly (readonly string[])[];
}
