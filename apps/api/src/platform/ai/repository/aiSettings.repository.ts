import { and, eq } from 'drizzle-orm';
import { getDb, isDatabaseConfigured } from '../../../db/connection.js';
import { companyAiSettings, type CompanyAiSettingsRow } from '../../../db/schema.js';
import { generateSurrogateId } from '../../auth/security.js';
import type { AiFeatureToggles, AiProvider } from '../types/ai.types.js';

export class AiSettingsRepository {
  async findByCompany(tenantId: string, companyId: string): Promise<CompanyAiSettingsRow | null> {
    if (!isDatabaseConfigured) return null;
    const db = getDb();
    const [row] = await db
      .select()
      .from(companyAiSettings)
      .where(
        and(eq(companyAiSettings.tenantId, tenantId), eq(companyAiSettings.companyId, companyId)),
      )
      .limit(1);
    return row ?? null;
  }

  async upsert(input: {
    tenantId: string;
    companyId: string;
    enabled: boolean;
    strictLocalOnly: boolean;
    provider: AiProvider;
    model: string;
    encryptedApiKey: string | null;
    features: AiFeatureToggles;
    updatedByUserId: string | null;
  }): Promise<CompanyAiSettingsRow> {
    const db = getDb();
    const existing = await this.findByCompany(input.tenantId, input.companyId);

    if (existing) {
      await db
        .update(companyAiSettings)
        .set({
          enabled: input.enabled,
          strictLocalOnly: input.strictLocalOnly,
          provider: input.provider,
          model: input.model,
          encryptedApiKey: input.encryptedApiKey,
          features: input.features,
          updatedByUserId: input.updatedByUserId,
        })
        .where(
          and(
            eq(companyAiSettings.id, existing.id),
            eq(companyAiSettings.tenantId, input.tenantId),
            eq(companyAiSettings.companyId, input.companyId),
          ),
        );
      const updated = await this.findByCompany(input.tenantId, input.companyId);
      return updated ?? existing;
    }

    const id = generateSurrogateId('ais');
    await db.insert(companyAiSettings).values({
      id,
      tenantId: input.tenantId,
      companyId: input.companyId,
      enabled: input.enabled,
      strictLocalOnly: input.strictLocalOnly,
      provider: input.provider,
      model: input.model,
      encryptedApiKey: input.encryptedApiKey,
      features: input.features,
      updatedByUserId: input.updatedByUserId,
    });

    const created = await this.findByCompany(input.tenantId, input.companyId);
    if (!created) {
      throw new Error('Failed to persist company AI settings');
    }
    return created;
  }
}

export const aiSettingsRepository = new AiSettingsRepository();
