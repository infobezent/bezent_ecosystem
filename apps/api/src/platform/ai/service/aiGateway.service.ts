import type {
  HeaderMappingInferenceRequest,
  HeaderMappingInferenceResult,
} from '../types/ai.types.js';
import { aiSettingsService, AiSettingsService } from './aiSettings.service.js';
import {
  describeGeminiFetchError,
  describeGeminiHttpError,
  geminiThinkingConfig,
  readGeminiAnswer,
  type GeminiGenerateContentResponse,
} from './aiGemini.js';

/** Thinking models can need well over 8s; matches the AI assistant drawer. */
const GEMINI_TIMEOUT_MS = 20_000;

/**
 * Logs why Gemini's mapping was dropped and returns the local-only result.
 * The line names the model and the reason only: never the API key, request URL
 * or headers, nor the column labels.
 */
function fallBackToLocal(model: string, reason: string): HeaderMappingInferenceResult {
  console.warn(
    `[ai-gateway] Gemini (${model}) gave no usable header mapping: ${reason}. Using local header aliases only.`,
  );
  return { mappings: {}, source: 'local' };
}

/** The model's reply as a plain JSON object, or null if it is anything else. */
function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Zero-PII AI Gateway (ADR-022).
 * Only structural metadata (column header labels + synthetic shape tags) is
 * ever sent to an external provider — never employee rows, PII, or company
 * master values.
 */
export class AiGatewayService {
  constructor(private readonly settings: AiSettingsService = aiSettingsService) {}

  async inferHeaderMapping(
    tenantId: string,
    companyId: string,
    request: HeaderMappingInferenceRequest,
  ): Promise<HeaderMappingInferenceResult> {
    if (request.headers.length === 0) {
      return { mappings: {}, source: 'local' };
    }

    const cfg = await this.settings.resolveRuntimeConfig(tenantId, companyId);
    if (!cfg.enabled || cfg.strictLocalOnly || !cfg.features.smartEmployeeImport || !cfg.apiKey) {
      return { mappings: {}, source: 'local' };
    }

    const allowedTargets = new Set(request.targetFields);
    const promptPayload = {
      instruction:
        'Map spreadsheet column headers (with synthetic column data shape tags) to the closest targetField name. Return ONLY a JSON object mapping column index (string) to targetField, or omit unmappable columns.',
      targetFields: request.targetFields,
      columns: request.headers.map((h) => ({
        index: h.index,
        header: h.header.slice(0, 80),
        shape: h.shape,
      })),
    };

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      const thinkingConfig = geminiThinkingConfig(cfg.model);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: JSON.stringify(promptPayload) }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        }),
      }).finally(() => clearTimeout(timer));

      if (!response.ok) {
        return fallBackToLocal(cfg.model, await describeGeminiHttpError(response));
      }

      const answer = readGeminiAnswer((await response.json()) as GeminiGenerateContentResponse);
      if (!answer.text) {
        return fallBackToLocal(cfg.model, `no reply text (finishReason ${answer.finishReason})`);
      }

      const parsed = parseJsonObject(answer.text);
      if (!parsed) {
        return fallBackToLocal(cfg.model, 'reply was not a JSON object');
      }

      const mappings: Record<number, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && typeof v === 'string' && allowedTargets.has(v)) {
          mappings[idx] = v;
        }
      }

      return { mappings, source: 'gemini' };
    } catch (err) {
      return fallBackToLocal(cfg.model, describeGeminiFetchError(err, GEMINI_TIMEOUT_MS));
    }
  }
}

export const aiGatewayService = new AiGatewayService();
