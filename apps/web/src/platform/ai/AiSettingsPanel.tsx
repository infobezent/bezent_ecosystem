import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Inline,
  Input,
  LoadingState,
  Select,
  Stack,
  Switch,
} from '../../design-system/components';
import {
  fetchCompanyAiSettings,
  updateCompanyAiSettings,
  type CompanyAiSettings,
} from './aiSettingsApi';

/** Must match `GEMINI_MODELS` in the API's `platform/ai/service/aiGemini.ts`. */
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const GEMINI_MODEL_OPTIONS = [
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Recommended)' },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fastest)' },
];

export const AiSettingsPanel: React.FC = () => {
  const [settings, setSettings] = useState<CompanyAiSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [strictLocalOnly, setStrictLocalOnly] = useState(true);
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL);
  const [smartEmployeeImport, setSmartEmployeeImport] = useState(true);
  const [apiKeyInput, setApiKeyInput] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchCompanyAiSettings();
      setSettings(data);
      setEnabled(data.enabled);
      setStrictLocalOnly(data.strictLocalOnly);
      setModel(data.model);
      setSmartEmployeeImport(data.features.smartEmployeeImport);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      setSavedMessage(null);
      const updated = await updateCompanyAiSettings({
        enabled,
        strictLocalOnly,
        provider: 'gemini',
        model,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        features: { smartEmployeeImport },
      });
      setSettings(updated);
      setApiKeyInput('');
      setSavedMessage('AI & Privacy configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save AI configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    try {
      setSaving(true);
      setError(null);
      const updated = await updateCompanyAiSettings({ apiKey: null });
      setSettings(updated);
      setApiKeyInput('');
      setSavedMessage('Stored company API key removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear API key.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading AI Configuration..." minHeight="md" />;
  }

  return (
    <Stack gap="lg">
      <Card variant="default" padding="lg">
        <Stack gap="md">
          <Inline justify="between" align="center" wrap>
            <Stack gap="xs">
              <h3 className="bezent-heading-sm">AI & Data Privacy Configuration</h3>
              <p className="bezent-text-secondary bezent-text-sm">
                Control AI-assisted features for this company. Employee PII, salaries, bank details,
                and company master values are never transmitted to external models.
              </p>
            </Stack>
            <Badge variant={enabled ? 'success' : 'neutral'}>
              {enabled ? 'AI Enabled' : 'AI Disabled'}
            </Badge>
          </Inline>

          {error && <Alert variant="danger">{error}</Alert>}
          {savedMessage && <Alert variant="success">{savedMessage}</Alert>}

          <Divider />

          <Inline justify="between" align="center">
            <Stack gap="none">
              <span className="bezent-font-semibold">Enable AI Capabilities</span>
              <span className="bezent-text-secondary bezent-text-sm">
                Master switch for AI-assisted workflows across your workspace.
              </span>
            </Stack>
            <Switch
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              aria-label="Enable AI Capabilities"
            />
          </Inline>

          <Inline justify="between" align="center">
            <Stack gap="none">
              <span className="bezent-font-semibold">
                Strict Local-Only Mode (Zero External Calls)
              </span>
              <span className="bezent-text-secondary bezent-text-sm">
                When enabled, only local on-server heuristics run. No requests leave BEZENT servers.
              </span>
            </Stack>
            <Switch
              checked={strictLocalOnly}
              onChange={(e) => setStrictLocalOnly(e.target.checked)}
              aria-label="Strict Local-Only Mode"
            />
          </Inline>

          <Divider />

          <Inline justify="between" align="center">
            <Stack gap="none">
              <span className="bezent-font-semibold">Smart Employee Import Mapping</span>
              <span className="bezent-text-secondary bezent-text-sm">
                Auto-detect header rows, map custom column names, and normalize DD-MM-YYYY dates.
                Only unmapped header labels and synthetic shape tags are sent when external AI is
                active.
              </span>
            </Stack>
            <Switch
              checked={smartEmployeeImport}
              onChange={(e) => setSmartEmployeeImport(e.target.checked)}
              aria-label="Smart Employee Import Mapping"
            />
          </Inline>

          <Divider />

          <Select
            label="AI Provider"
            value="gemini"
            disabled
            options={[{ value: 'gemini', label: 'Google Gemini (Zero-PII Structure Mode)' }]}
          />

          <Select
            label="Model"
            value={model}
            disabled={strictLocalOnly}
            onChange={(e) => setModel(e.target.value)}
            options={GEMINI_MODEL_OPTIONS}
          />

          <Stack gap="xs">
            <Input
              label="Company Gemini API Key (AES-256-GCM Encrypted)"
              type="password"
              value={apiKeyInput}
              disabled={strictLocalOnly}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                settings?.hasApiKey
                  ? '•••••••••••••••••••• (stored securely)'
                  : settings?.hasServerFallbackKey
                    ? 'Using platform server key (optional override)'
                    : 'Paste Gemini API key (optional)'
              }
            />
            {settings?.hasApiKey && (
              <Inline justify="end">
                <Button variant="ghost" size="sm" onClick={handleClearKey} disabled={saving}>
                  Remove stored key
                </Button>
              </Inline>
            )}
          </Stack>

          <Inline justify="end">
            <Button variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save AI Settings'}
            </Button>
          </Inline>
        </Stack>
      </Card>
    </Stack>
  );
};
