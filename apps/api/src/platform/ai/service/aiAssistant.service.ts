import { findPermission, type WorkspaceId } from '../../access/catalog/accessCatalog.js';
import {
  AI_ASSISTANT_FALLBACK_TOPIC_ID,
  AI_ASSISTANT_TOPICS,
  AI_SETTINGS_ACTION,
  AI_SETTINGS_LOCATION,
  type AiAssistantActionDefinition,
  type AiAssistantMode,
  type AiAssistantTopicDefinition,
} from '../catalog/aiAssistantCatalog.js';
import type {
  AiCallerScope,
  AiChatRequest,
  AiChatResponse,
  AiSuggestedAction,
} from '../types/ai.types.js';
import { aiSettingsService, AiSettingsService } from './aiSettings.service.js';

const MAX_SUGGESTED_ACTIONS = 4;
const MAX_REPLY_LENGTH = 2000;
/** Gemini 2.5 Pro always thinks before answering; 10s was too short for it. */
const GEMINI_TIMEOUT_MS = 20_000;
/**
 * Thinking tokens count toward maxOutputTokens on Gemini 2.5. With a small cap
 * the model can spend it all thinking and return no text, so leave room for
 * the (short) reply on top of the thinking budget below.
 */
const GEMINI_MAX_OUTPUT_TOKENS = 2048;

/**
 * Navigation help needs no reasoning: 2.5 Flash can turn thinking off, 2.5 Pro
 * cannot and takes its minimum budget (128). Other models keep their defaults.
 */
export function geminiThinkingConfig(model: string): { thinkingBudget: number } | undefined {
  if (/^gemini-2\.5-pro/.test(model)) return { thinkingBudget: 128 };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  return undefined;
}

/** Why a Gemini answer was dropped; never includes the API key or the question. */
function logGeminiFallback(model: string, reason: string): void {
  console.warn(
    `[ai-assistant] Gemini (${model}) gave no usable answer: ${reason}. Answered locally.`,
  );
}

const GEMINI_SYSTEM_PROMPT = [
  'You are BEZENT AI, the in-product assistant of the BEZENT business platform.',
  'You only explain how to use the product and where to find things, using the capabilities and actions listed in the request.',
  'You have NO access to employee records, salaries, payroll, bank details, email addresses, phone numbers or company master data.',
  'Never ask for, guess, repeat or invent such data, and never claim to have looked anything up.',
  'If the user asks for personal or company data, say you cannot access records and point them to the relevant area instead.',
  'Masked values such as [email] or [number] are intentional; do not try to reconstruct them.',
  "A capability with accessible:false is not part of this user's role: say so, suggest asking their administrator, and do not explain how to use it.",
  'Answer in at most 4 short sentences of plain text (no markdown).',
  'Respond ONLY with JSON: {"reply": string, "actionIds": string[]} where actionIds are ids from the provided actions (at most 4, most relevant first), or [] when none apply.',
].join(' ');

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
/** Any run of 4+ digits, optionally separated (phones, IDs, account numbers, amounts, dates). */
const NUMBER_PATTERN = /\+?\d[\d\s().,/-]{2,}\d/g;

/**
 * Best-effort masking of identifiers a user may type into a question before it
 * leaves BEZENT. Questions are the only free text sent to an external model.
 */
export function maskForExternalModel(text: string): string {
  return text.replace(EMAIL_PATTERN, '[email]').replace(NUMBER_PATTERN, '[number]');
}

function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

function holdsPermission(held: ReadonlySet<string>, required: string): boolean {
  if (held.has(required)) return true;
  const def = findPermission(required);
  if (!def) return false;
  if (held.has(def.id)) return true;
  return Boolean(def.aliases?.some((alias) => held.has(alias)));
}

/** Deny-by-default: the caller must hold the action's workspace and one of its permissions. */
export function canOpenAction(scope: AiCallerScope, action: AiAssistantActionDefinition): boolean {
  if (!scope.workspaces.includes(action.workspace)) return false;
  if (action.anyPermission.length === 0) return true;
  const held = new Set(scope.permissions);
  return action.anyPermission.some((p) => holdsPermission(held, p));
}

function toSuggested(action: AiAssistantActionDefinition): AiSuggestedAction {
  return { label: action.label, path: action.path };
}

/** Highest keyword score wins; ties keep catalog order; no match → fallback topic. */
export function matchTopic(message: string): AiAssistantTopicDefinition {
  const text = normalize(message);
  let best: AiAssistantTopicDefinition | undefined;
  let bestScore = 0;
  for (const topic of AI_ASSISTANT_TOPICS) {
    let score = 0;
    for (const keyword of topic.keywords) {
      const needle = normalize(keyword);
      if (needle.trim() && text.includes(needle)) {
        score += needle.trim().split(' ').length;
      }
    }
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best ?? AI_ASSISTANT_TOPICS.find((t) => t.id === AI_ASSISTANT_FALLBACK_TOPIC_ID)!;
}

function callerWorkspaces(scope: AiCallerScope): WorkspaceId[] {
  return scope.workspaces.filter((w): w is WorkspaceId =>
    ['super_admin', 'company_admin', 'hrms', 'ess'].includes(w),
  );
}

interface GeminiConfig {
  model: string;
  apiKey: string;
}

/**
 * BEZENT AI Assistant (ADR-022): answers product how-to and navigation
 * questions, scoped to the caller's own permissions and workspaces.
 *
 * - Disabled company AI → a fixed message pointing admins to the settings.
 * - Strict local-only (or no API key) → deterministic keyword matching over
 *   the declarative catalog; never any network call.
 * - Gemini → the masked question plus the caller's allowed capabilities and
 *   action ids only. The model can only pick from those ids, so it can never
 *   suggest a destination the caller may not open. Any provider failure falls
 *   back to the deterministic answer and is reported as `source: 'local'`.
 *
 * Never reads or sends employee records, salaries, bank details, emails,
 * the caller's identity or company master data.
 */
export class AiAssistantService {
  constructor(private readonly settings: AiSettingsService = aiSettingsService) {}

  async chat(
    tenantId: string,
    companyId: string,
    scope: AiCallerScope,
    request: AiChatRequest,
  ): Promise<AiChatResponse> {
    const cfg = await this.settings.resolveRuntimeConfig(tenantId, companyId);

    if (!cfg.enabled) {
      return {
        reply: `BEZENT AI is turned off for your company. An administrator can switch it on in ${AI_SETTINGS_LOCATION}.`,
        source: 'local',
        suggestedActions: canOpenAction(scope, AI_SETTINGS_ACTION)
          ? [toSuggested(AI_SETTINGS_ACTION)]
          : [],
      };
    }

    if (cfg.strictLocalOnly) {
      return this.answerLocally(scope, request.message, 'strict_local');
    }
    if (!cfg.apiKey) {
      return this.answerLocally(scope, request.message, 'local_no_key');
    }

    const local = this.answerLocally(scope, request.message, 'gemini');
    const remote = await this.answerWithGemini(
      { model: cfg.model, apiKey: cfg.apiKey },
      scope,
      request.message,
      local.suggestedActions,
    );
    return remote ?? local;
  }

  /** Deterministic answer: no I/O, uses only the caller's permissions and workspaces. */
  answerLocally(scope: AiCallerScope, message: string, mode: AiAssistantMode): AiChatResponse {
    const topic = matchTopic(message);
    const allowedActions = topic.actions.filter((a) => canOpenAction(scope, a));
    const allowedIds = new Set(allowedActions.map((a) => a.id));
    const reply = topic.answer({
      allowed: (id) => allowedIds.has(id),
      workspaces: callerWorkspaces(scope),
      mode,
    });
    return {
      reply,
      source: 'local',
      suggestedActions: allowedActions.slice(0, MAX_SUGGESTED_ACTIONS).map(toSuggested),
    };
  }

  private async answerWithGemini(
    cfg: GeminiConfig,
    scope: AiCallerScope,
    message: string,
    defaultActions: AiSuggestedAction[],
  ): Promise<AiChatResponse | null> {
    const allowedById = new Map<string, AiAssistantActionDefinition>();
    const capabilities = AI_ASSISTANT_TOPICS.map((topic) => {
      const actions = topic.actions.filter((a) => canOpenAction(scope, a));
      for (const a of actions) allowedById.set(a.id, a);
      return {
        capability: topic.capability,
        accessible: Boolean(topic.informational) || actions.length > 0,
        actions: actions.map((a) => ({ id: a.id, label: a.label })),
      };
    });

    const payload = {
      question: maskForExternalModel(message),
      workspaces: callerWorkspaces(scope),
      capabilities,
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
          systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
            responseMimeType: 'application/json',
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        }),
      }).finally(() => clearTimeout(timer));

      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: { status?: unknown };
        } | null;
        const status = typeof err?.error?.status === 'string' ? ` ${err.error.status}` : '';
        logGeminiFallback(cfg.model, `HTTP ${response.status}${status}`);
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const candidate = data.candidates?.[0];
      const rawText = candidate?.content?.parts?.find((p) => p.text && !p.thought)?.text;
      if (!rawText) {
        logGeminiFallback(
          cfg.model,
          `no reply text (finishReason ${candidate?.finishReason ?? 'none'})`,
        );
        return null;
      }

      const parsed = JSON.parse(rawText) as { reply?: unknown; actionIds?: unknown };
      if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
        logGeminiFallback(cfg.model, 'reply missing from JSON');
        return null;
      }

      const picked = Array.isArray(parsed.actionIds)
        ? parsed.actionIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => allowedById.get(id))
            .filter((a): a is AiAssistantActionDefinition => Boolean(a))
        : [];
      const unique = [...new Map(picked.map((a) => [a.id, a])).values()];

      return {
        reply: parsed.reply.trim().slice(0, MAX_REPLY_LENGTH),
        source: 'gemini',
        suggestedActions:
          unique.length > 0
            ? unique.slice(0, MAX_SUGGESTED_ACTIONS).map(toSuggested)
            : defaultActions,
      };
    } catch (err) {
      // Error names only: fetch errors can carry the request URL, which holds the key.
      const name = err instanceof Error ? err.name : 'unknown error';
      logGeminiFallback(
        cfg.model,
        name === 'AbortError' ? `timed out after ${GEMINI_TIMEOUT_MS / 1000}s` : name,
      );
      return null;
    }
  }
}

export const aiAssistantService = new AiAssistantService();
