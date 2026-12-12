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

export type AiAnswerSource = 'local' | 'gemini';

export interface AiChatRequest {
  /** The caller's question, trimmed (1–1000 characters). */
  message: string;
}

/** A navigation shortcut the caller's own permissions allow them to open. */
export interface AiSuggestedAction {
  label: string;
  path: string;
}

export interface AiChatResponse {
  reply: string;
  source: AiAnswerSource;
  suggestedActions: AiSuggestedAction[];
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
