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
import { AiAnswerCache } from './aiAnswerCache.js';
import {
  describeGeminiFetchError,
  describeGeminiHttpError,
  geminiThinkingConfig,
  readGeminiAnswer,
  type GeminiGenerateContentResponse,
} from './aiGemini.js';
import { aiSettingsService, AiSettingsService } from './aiSettings.service.js';

const MAX_SUGGESTED_ACTIONS = 4;
const MAX_REPLY_LENGTH = 2000;
const GEMINI_TIMEOUT_MS = 20_000;
/**
 * Thinking tokens count toward maxOutputTokens: leave room for the (short)
 * reply on top of the low thinking level `geminiThinkingConfig` sets.
 */
const GEMINI_MAX_OUTPUT_TOKENS = 2048;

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

/**
 * Words that say nothing about the topic on their own: question words,
 * pronouns, prepositions, greetings and generic verbs ("open", "fix").
 */
// prettier-ignore
const FILLER_WORDS = new Set([
  'a', 'an', 'the', 'i', 'me', 'my', 'mine', 'we', 'us', 'our', 'you', 'your', 'it', 'its',
  'this', 'that', 'these', 'those', 'here', 'there', 's', 't',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'done',
  'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'have', 'has',
  'how', 'what', 'where', 'when', 'why', 'which', 'who',
  'to', 'for', 'of', 'in', 'on', 'at', 'by', 'from', 'with', 'about', 'into', 'up',
  'and', 'or', 'but', 'so', 'if', 'then', 'not', 'any', 'some', 'all',
  'please', 'pls', 'hi', 'hello', 'hey', 'thanks', 'thank',
  'help', 'show', 'open', 'find', 'get', 'see', 'view', 'go', 'need', 'want', 'know', 'tell',
  'explain', 'use', 'fix', 'make', 'let', 'like',
]);

/** Share of the question's meaningful words the winning topic must explain to answer locally. */
const LOCAL_FIRST_MIN_COVERAGE = 0.5;

interface TopicMatch {
  topic: AiAssistantTopicDefinition;
  /** Sum of the matched keywords' word counts; 0 means nothing matched (fallback topic). */
  score: number;
  /** Normalized keywords of the winning topic found in the question. */
  matchedKeywords: string[];
  /** Another topic (other than the generic fallback) also matched the question. */
  contested: boolean;
}

function scoreTopics(message: string): TopicMatch {
  const text = normalize(message);
  const scored = AI_ASSISTANT_TOPICS.map((topic) => {
    const matchedKeywords = topic.keywords
      .map((keyword) => normalize(keyword).trim())
      .filter((needle) => needle && text.includes(` ${needle} `));
    const score = matchedKeywords.reduce((sum, k) => sum + k.split(' ').length, 0);
    return { topic, score, matchedKeywords };
  });

  let best: (typeof scored)[number] | undefined;
  for (const candidate of scored) {
    if (candidate.score > (best?.score ?? 0)) best = candidate;
  }
  if (!best) {
    return {
      topic: AI_ASSISTANT_TOPICS.find((t) => t.id === AI_ASSISTANT_FALLBACK_TOPIC_ID)!,
      score: 0,
      matchedKeywords: [],
      contested: false,
    };
  }
  const winner = best;
  const contested = scored.some(
    (s) => s !== winner && s.score > 0 && s.topic.id !== AI_ASSISTANT_FALLBACK_TOPIC_ID,
  );
  return { ...winner, contested };
}

/**
 * True when the deterministic catalog answer is a sure fit, so the question
 * need not go to Gemini: exactly one topic matched (the generic navigation
 * topic does not compete), and its keywords explain at least half of the
 * question's meaningful words. Greetings, typos, unknown areas and long or
 * mixed questions are left to the model.
 */
export function isConfidentLocalMatch(message: string): boolean {
  const match = scoreTopics(message);
  if (match.score === 0 || match.contested) return false;
  const meaningful = normalize(message)
    .trim()
    .split(' ')
    .filter((w) => w && !FILLER_WORDS.has(w) && !/^\d+$/.test(w));
  if (meaningful.length === 0) return true;
  const explained = new Set(match.matchedKeywords.flatMap((k) => k.split(' ')));
  const covered = meaningful.filter((w) => explained.has(w)).length;
  return covered / meaningful.length >= LOCAL_FIRST_MIN_COVERAGE;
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
  return scoreTopics(message).topic;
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
 * - Gemini mode, local first → a question the catalog answers confidently
 *   (`isConfidentLocalMatch`) gets the deterministic answer at once, with no
 *   network call.
 * - Gemini → everything else: the masked question plus the caller's allowed
 *   capabilities and action ids only. The model can only pick from those ids,
 *   so it can never suggest a destination the caller may not open. Successful
 *   answers are cached (`AiAnswerCache`) per tenant, company, model and
 *   permission set. Any provider failure falls back to the deterministic
 *   answer and is reported as `source: 'local'`; failures are never cached.
 *
 * Never reads or sends employee records, salaries, bank details, emails,
 * the caller's identity or company master data.
 */
export class AiAssistantService {
  constructor(
    private readonly settings: AiSettingsService = aiSettingsService,
    private readonly answerCache: AiAnswerCache = new AiAnswerCache(),
  ) {}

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
    if (isConfidentLocalMatch(request.message)) return local;

    const cacheKey = AiAnswerCache.key({
      tenantId,
      companyId,
      model: cfg.model,
      scope,
      question: normalize(maskForExternalModel(request.message)).trim(),
    });
    const cached = this.answerCache.get(cacheKey);
    if (cached) return cached;

    const remote = await this.answerWithGemini(
      { model: cfg.model, apiKey: cfg.apiKey },
      scope,
      request.message,
      local.suggestedActions,
    );
    if (!remote) return local;
    this.answerCache.set(cacheKey, remote);
    return remote;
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
        logGeminiFallback(cfg.model, await describeGeminiHttpError(response));
        return null;
      }

      const { text: rawText, finishReason } = readGeminiAnswer(
        (await response.json()) as GeminiGenerateContentResponse,
      );
      if (!rawText) {
        logGeminiFallback(cfg.model, `no reply text (finishReason ${finishReason})`);
        return null;
      }

      const parsed = JSON.parse(rawText) as { reply?: unknown; actionIds?: unknown } | null;
      if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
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
      logGeminiFallback(cfg.model, describeGeminiFetchError(err, GEMINI_TIMEOUT_MS));
      return null;
    }
  }
}

export const aiAssistantService = new AiAssistantService();
