import type {
  HeaderMappingInferenceRequest,
  HeaderMappingInferenceResult,
} from '../types/ai.types.js';
import { aiSettingsService, AiSettingsService } from './aiSettings.service.js';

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
      const timer = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: JSON.stringify(promptPayload) }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      }).finally(() => clearTimeout(timer));

      if (!response.ok) {
        return { mappings: {}, source: 'local' };
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        return { mappings: {}, source: 'local' };
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const mappings: Record<number, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && typeof v === 'string' && allowedTargets.has(v)) {
          mappings[idx] = v;
        }
      }

      return { mappings, source: 'gemini' };
    } catch {
      return { mappings: {}, source: 'local' };
    }
  }
}

export const aiGatewayService = new AiGatewayService();
