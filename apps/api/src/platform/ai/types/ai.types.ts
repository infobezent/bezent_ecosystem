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
