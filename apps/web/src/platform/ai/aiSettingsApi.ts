import { appConfig } from '../../app/config/env';
import { authorizedFetch } from '../auth';

export interface CompanyAiSettings {
  enabled: boolean;
  strictLocalOnly: boolean;
  provider: 'gemini';
  model: string;
  hasApiKey: boolean;
  hasServerFallbackKey: boolean;
  features: {
    smartEmployeeImport: boolean;
  };
  updatedAt: string | null;
}

export interface UpdateCompanyAiSettingsPayload {
  enabled?: boolean;
  strictLocalOnly?: boolean;
  provider?: 'gemini';
  model?: string;
  apiKey?: string | null;
  features?: {
    smartEmployeeImport?: boolean;
  };
}

export async function fetchCompanyAiSettings(): Promise<CompanyAiSettings> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/settings`);
  const body = (await res.json().catch(() => null)) as {
    data?: CompanyAiSettings;
    error?: { message?: string };
  } | null;

  if (!res.ok || !body?.data) {
    throw new Error(body?.error?.message ?? 'Failed to load AI settings');
  }
  return body.data;
}

export async function updateCompanyAiSettings(
  payload: UpdateCompanyAiSettingsPayload,
): Promise<CompanyAiSettings> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as {
    data?: CompanyAiSettings;
    error?: { message?: string };
  } | null;

  if (!res.ok || !body?.data) {
    throw new Error(body?.error?.message ?? 'Failed to save AI settings');
  }
  return body.data;
}
