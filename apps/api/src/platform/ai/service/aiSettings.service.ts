import { BadRequestError } from '../../../app/errors/AppError.js';
import { auditService } from '../../audit/service/audit.service.js';
import { aiSettingsRepository, AiSettingsRepository } from '../repository/aiSettings.repository.js';
import type {
  AiFeatureToggles,
  AiProvider,
  CompanyAiSettingsDto,
  UpdateCompanyAiSettingsInput,
} from '../types/ai.types.js';
import { decryptAiApiKey, encryptAiApiKey } from './aiCrypto.js';
import { DEFAULT_GEMINI_MODEL, isSupportedGeminiModel, resolveGeminiModel } from './aiGemini.js';

const DEFAULT_FEATURES: AiFeatureToggles = {
  smartEmployeeImport: true,
};

function parseUpdateInput(rawInput: unknown): UpdateCompanyAiSettingsInput {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    throw new BadRequestError('Invalid AI settings payload', 'INVALID_AI_SETTINGS');
  }
  const obj = rawInput as Record<string, unknown>;
  const out: UpdateCompanyAiSettingsInput = {};

  if (obj.enabled !== undefined) {
    if (typeof obj.enabled !== 'boolean') {
      throw new BadRequestError('enabled must be a boolean', 'INVALID_AI_SETTINGS');
    }
    out.enabled = obj.enabled;
  }
  if (obj.strictLocalOnly !== undefined) {
    if (typeof obj.strictLocalOnly !== 'boolean') {
      throw new BadRequestError('strictLocalOnly must be a boolean', 'INVALID_AI_SETTINGS');
    }
    out.strictLocalOnly = obj.strictLocalOnly;
  }
  if (obj.provider !== undefined) {
    if (obj.provider !== 'gemini') {
      throw new BadRequestError('Unsupported AI provider', 'INVALID_AI_SETTINGS');
    }
    out.provider = obj.provider;
  }
  if (obj.model !== undefined) {
    const model = typeof obj.model === 'string' ? obj.model.trim() : obj.model;
    if (!isSupportedGeminiModel(model)) {
      throw new BadRequestError('Unsupported model', 'INVALID_AI_SETTINGS');
    }
    out.model = model;
  }
  if (obj.apiKey !== undefined) {
    if (obj.apiKey !== null && (typeof obj.apiKey !== 'string' || obj.apiKey.length > 256)) {
      throw new BadRequestError('Invalid API key format', 'INVALID_AI_SETTINGS');
    }
    out.apiKey = obj.apiKey === null ? null : obj.apiKey.trim();
  }
  if (obj.features !== undefined) {
    if (!obj.features || typeof obj.features !== 'object' || Array.isArray(obj.features)) {
      throw new BadRequestError('features must be an object', 'INVALID_AI_SETTINGS');
    }
    const f = obj.features as Record<string, unknown>;
    if (f.smartEmployeeImport !== undefined && typeof f.smartEmployeeImport !== 'boolean') {
      throw new BadRequestError(
        'features.smartEmployeeImport must be a boolean',
        'INVALID_AI_SETTINGS',
      );
    }
    out.features = {
      ...(f.smartEmployeeImport !== undefined
        ? { smartEmployeeImport: f.smartEmployeeImport }
        : {}),
    };
  }
  return out;
}

export class AiSettingsService {
  constructor(private readonly repo: AiSettingsRepository = aiSettingsRepository) {}

  private hasServerFallbackKey(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  async getSettings(tenantId: string, companyId: string): Promise<CompanyAiSettingsDto> {
    const row = await this.repo.findByCompany(tenantId, companyId);
    if (!row) {
      return {
        enabled: false,
        strictLocalOnly: true,
        provider: 'gemini',
        model: DEFAULT_GEMINI_MODEL,
        hasApiKey: false,
        hasServerFallbackKey: this.hasServerFallbackKey(),
        features: { ...DEFAULT_FEATURES },
        updatedAt: null,
      };
    }

    return {
      enabled: row.enabled,
      strictLocalOnly: row.strictLocalOnly,
      provider: (row.provider as AiProvider) || 'gemini',
      model: resolveGeminiModel(row.model),
      hasApiKey: Boolean(row.encryptedApiKey),
      hasServerFallbackKey: this.hasServerFallbackKey(),
      features: {
        smartEmployeeImport: row.features?.smartEmployeeImport ?? true,
      },
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }

  async updateSettings(
    tenantId: string,
    companyId: string,
    actorUserId: string | undefined,
    actorEmail: string | undefined,
    rawInput: unknown,
  ): Promise<CompanyAiSettingsDto> {
    const input = parseUpdateInput(rawInput);
    const existing = await this.repo.findByCompany(tenantId, companyId);

    const enabled = input.enabled ?? existing?.enabled ?? false;
    const strictLocalOnly = input.strictLocalOnly ?? existing?.strictLocalOnly ?? true;
    const provider: AiProvider = input.provider ?? (existing?.provider as AiProvider) ?? 'gemini';
    // A saved model Google has retired is replaced on the next save.
    const model = input.model ?? resolveGeminiModel(existing?.model);
    const features: AiFeatureToggles = {
      smartEmployeeImport:
        input.features?.smartEmployeeImport ?? existing?.features?.smartEmployeeImport ?? true,
    };

    let encryptedApiKey = existing?.encryptedApiKey ?? null;
    if (input.apiKey === null || input.apiKey === '') {
      encryptedApiKey = null;
    } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
      encryptedApiKey = encryptAiApiKey(input.apiKey.trim());
    }

    const saved = await this.repo.upsert({
      tenantId,
      companyId,
      enabled,
      strictLocalOnly,
      provider,
      model,
      encryptedApiKey,
      features,
      updatedByUserId: actorUserId ?? null,
    });

    await auditService.logEvent({
      actorUserId: actorUserId ?? null,
      actorEmail: actorEmail ?? null,
      action: 'ai_settings_updated',
      targetType: 'company_ai_settings',
      targetId: saved.id,
      metadata: {
        tenantId,
        companyId,
        enabled,
        strictLocalOnly,
        provider,
        model,
        features,
        apiKeyUpdated: input.apiKey !== undefined,
      },
    });

    return this.getSettings(tenantId, companyId);
  }

  /**
   * Internal-only resolver for platform/ai gateway; never exposed via HTTP.
   */
  async resolveRuntimeConfig(
    tenantId: string,
    companyId: string,
  ): Promise<{
    enabled: boolean;
    strictLocalOnly: boolean;
    provider: AiProvider;
    model: string;
    apiKey: string | null;
    features: AiFeatureToggles;
  }> {
    const row = await this.repo.findByCompany(tenantId, companyId);
    const decrypted = decryptAiApiKey(row?.encryptedApiKey);
    const serverFallback = process.env.GEMINI_API_KEY?.trim() || null;

    return {
      enabled: row?.enabled ?? false,
      strictLocalOnly: row?.strictLocalOnly ?? true,
      provider: (row?.provider as AiProvider) || 'gemini',
      model: resolveGeminiModel(row?.model),
      apiKey: decrypted ?? serverFallback,
      features: {
        smartEmployeeImport: row?.features?.smartEmployeeImport ?? true,
      },
    };
  }
}

export const aiSettingsService = new AiSettingsService();
