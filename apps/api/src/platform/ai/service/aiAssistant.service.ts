import { leaveDraftPath, parseLeaveDraft } from '../rules/leaveDraft.js';
import { findPermission, type WorkspaceId } from '../../access/catalog/accessCatalog.js';
import {
  AI_ASSISTANT_FALLBACK_TOPIC_ID,
  AI_ASSISTANT_TOPICS,
  AI_SETTINGS_ACTION,
  AI_SETTINGS_LOCATION,
  type AiAssistantActionDefinition,
  type AiAssistantMode,
  type AiAssistantTopicDefinition,
  WORKSPACE_LABELS,
} from '../catalog/aiAssistantCatalog.js';
import {
  AI_NAVIGATION_PAGES,
  pageTitle,
  type AiNavigationPage,
} from '../catalog/aiNavigationCatalog.js';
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
  'You only explain how to use the product and where to find things, using the capabilities, actions and pages listed in the request.',
  'pages lists every product area and page this user can open; an area that is not listed is not available to this user: say so and suggest asking their administrator.',
  'You have NO access to employee records, salaries, payroll, bank details, email addresses, phone numbers or company master data.',
  'Never ask for, guess, repeat or invent such data, and never claim to have looked anything up.',
  'If the user asks for personal or company data, say you cannot access records and point them to the relevant area instead.',
  'Masked values such as [email] or [number] are intentional; do not try to reconstruct them.',
  "A capability with accessible:false is not part of this user's role: say so, suggest asking their administrator, and do not explain how to use it.",
  'Format the reply cleanly like a helpful Gemini answer using concise Markdown: lead with a brief direct sentence, use short ### headings only when dividing multiple topics, use **bold** for UI labels or key terms, ==highlight== for the single most important rule or takeaway when needed, `inline code` for file formats or exact values, numbered steps (`1. `) or bullets (`- `) for actions, and `> ` callouts for important access or privacy notes. Keep answers scannable and concise.',
  'Respond ONLY with JSON: {"reply": string, "actionIds": string[]} where actionIds are ids from the provided actions or pages (at most 4, most relevant first), or [] when none apply.',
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

/** Share of the question's meaningful words the chosen answer must explain to answer locally. */
const LOCAL_FIRST_MIN_COVERAGE = 0.5;

/** Folds simple plurals so "payslip" finds "Payslips" and "leaves" finds "leave". */
function singular(word: string): string {
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

/** Normalized words with plurals folded; the form keywords are matched in. */
function matchWords(text: string): string[] {
  return normalize(text).trim().split(' ').filter(Boolean).map(singular);
}

function toKeywords(raw: readonly string[]): string[] {
  return [...new Set(raw.map((k) => matchWords(k).join(' ')).filter(Boolean))];
}

/** Keywords (whole words or phrases) found in a question already in `matchWords` form. */
function keywordsIn(question: string, keywords: readonly string[]): string[] {
  return keywords.filter((keyword) => question.includes(` ${keyword} `));
}

function keywordScore(matched: readonly string[]): number {
  return matched.reduce((sum, k) => sum + k.split(' ').length, 0);
}

const TOPIC_KEYWORDS = new Map(AI_ASSISTANT_TOPICS.map((t) => [t.id, toKeywords(t.keywords)]));
const PAGE_KEYWORDS = AI_NAVIGATION_PAGES.map((page) => ({
  page,
  keywords: toKeywords(page.entry.keywords),
}));

interface TopicMatch {
  topic: AiAssistantTopicDefinition;
  /** Sum of the matched keywords' word counts; 0 means nothing matched (fallback topic). */
  score: number;
  /** Keywords of the chosen topic found in the question. */
  matchedKeywords: string[];
  /** Another specific topic also matched the question. */
  contested: boolean;
}

/**
 * The best specific topic (ties keep catalog order). The generic navigation
 * topic is chosen only when no specific topic matched.
 */
function scoreTopics(message: string): TopicMatch {
  const question = ` ${matchWords(message).join(' ')} `;
  const scored = AI_ASSISTANT_TOPICS.map((topic) => {
    const matchedKeywords = keywordsIn(question, TOPIC_KEYWORDS.get(topic.id) ?? []);
    return { topic, score: keywordScore(matchedKeywords), matchedKeywords };
  });
  const specific = scored.filter(
    (s) => s.score > 0 && s.topic.id !== AI_ASSISTANT_FALLBACK_TOPIC_ID,
  );
  let best: (typeof scored)[number] | undefined;
  for (const candidate of specific) {
    if (!best || candidate.score > best.score) best = candidate;
  }
  if (best) return { ...best, contested: specific.length > 1 };
  const navigation = scored.find((s) => s.topic.id === AI_ASSISTANT_FALLBACK_TOPIC_ID)!;
  return { ...navigation, contested: false };
}

interface PageMatch {
  page: AiNavigationPage;
  score: number;
  matchedKeywords: string[];
}

/** Pages whose area, label or keywords appear in the question, best first (catalog order on ties). */
function scorePages(message: string): PageMatch[] {
  const question = ` ${matchWords(message).join(' ')} `;
  return PAGE_KEYWORDS.map(({ page, keywords }) => {
    const matchedKeywords = keywordsIn(question, keywords);
    return { page, score: keywordScore(matchedKeywords), matchedKeywords };
  })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);
}

function topScored<T extends { score: number }>(matches: readonly T[]): T[] {
  const top = matches[0]?.score ?? 0;
  return matches.filter((m) => m.score === top);
}

/** A specific topic first, then matching pages, then the generic navigation topic. */
type LocalRoute = { kind: 'topic'; match: TopicMatch } | { kind: 'pages'; matches: PageMatch[] };

function routeQuestion(message: string): LocalRoute {
  const topic = scoreTopics(message);
  if (topic.topic.id !== AI_ASSISTANT_FALLBACK_TOPIC_ID) return { kind: 'topic', match: topic };
  const pages = scorePages(message);
  if (pages.length > 0) return { kind: 'pages', matches: pages };
  return { kind: 'topic', match: topic };
}

/** Whether the keywords explain at least half of the question's meaningful words. */
function explainsQuestion(message: string, matchedKeywords: readonly string[]): boolean {
  const meaningful = normalize(message)
    .trim()
    .split(' ')
    .filter((w) => w && !FILLER_WORDS.has(w) && !/^\d+$/.test(w))
    .map(singular);
  if (meaningful.length === 0) return true;
  const explained = new Set(matchedKeywords.flatMap((k) => k.split(' ')));
  const covered = meaningful.filter((w) => explained.has(w)).length;
  return covered / meaningful.length >= LOCAL_FIRST_MIN_COVERAGE;
}

/**
 * True when the deterministic answer is a sure fit, so the question need not
 * go to Gemini: either exactly one specific topic matched, or no topic but
 * some pages did (ADR-023), and the matched keywords explain at least half of
 * the question's meaningful words. Greetings, typos, unknown areas and long
 * or mixed questions are left to the model.
 */
export function isConfidentLocalMatch(message: string): boolean {
  const route = routeQuestion(message);
  if (route.kind === 'pages') {
    return explainsQuestion(
      message,
      topScored(route.matches).flatMap((m) => m.matchedKeywords),
    );
  }
  const { match } = route;
  if (match.score === 0 || match.contested) return false;
  return explainsQuestion(message, match.matchedKeywords);
}

function holdsPermission(held: ReadonlySet<string>, required: string): boolean {
  if (held.has(required)) return true;
  const def = findPermission(required);
  if (!def) return false;
  if (held.has(def.id)) return true;
  return Boolean(def.aliases?.some((alias) => held.has(alias)));
}

/**
 * Deny-by-default: the caller must hold the action's workspace, one of its
 * permissions, and one permission from each of its permission groups.
 */
export function canOpenAction(scope: AiCallerScope, action: AiAssistantActionDefinition): boolean {
  if (!scope.workspaces.includes(action.workspace)) return false;
  const held = new Set(scope.permissions);
  const holdsAny = (anyOf: readonly string[]) => anyOf.some((p) => holdsPermission(held, p));
  if (action.anyPermission.length > 0 && !holdsAny(action.anyPermission)) return false;
  return (action.permissionGroups ?? []).every(holdsAny);
}

function joinWithAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "Leave → Requests in HRMS; Leave in Employee Self-Service" */
function describePages(pages: readonly AiNavigationPage[]): string {
  const byWorkspace = new Map<WorkspaceId, string[]>();
  for (const { entry } of pages) {
    const titles = byWorkspace.get(entry.workspace) ?? [];
    titles.push(pageTitle(entry));
    byWorkspace.set(entry.workspace, titles);
  }
  return [...byWorkspace]
    .map(([workspace, titles]) => `${joinWithAnd(titles)} in ${WORKSPACE_LABELS[workspace]}`)
    .join('; ');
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
 *   the curated how-to topics, then over every product page from the
 *   generated navigation catalog (ADR-023); never any network call.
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
    // A leave draft is built locally from the person's own words; see withLeaveDraft.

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
  answerLocally(
    scope: AiCallerScope,
    message: string,
    mode: AiAssistantMode,
    today = new Date().toISOString().slice(0, 10),
  ): AiChatResponse {
    return this.withLeaveDraft(this.answerBase(scope, message, mode), scope, message, today);
  }

  /**
   * When someone asks to take leave and names dates, offer an Apply Leave link with those dates
   * filled in. The person still reviews and submits the form themselves.
   */
  private withLeaveDraft(
    response: AiChatResponse,
    scope: AiCallerScope,
    message: string,
    today: string,
  ): AiChatResponse {
    const route = routeQuestion(message);
    if (route.kind !== 'topic' || route.match.topic.id !== 'leave') return response;
    const apply = route.match.topic.actions.find((a) => a.id === 'ess_apply_leave');
    if (!apply || !canOpenAction(scope, apply)) return response;
    // Questions about leave ("how do I ...") get the explanation, not a prefilled form.
    if (/^\s*(how|what|when|why|where|who|which|can|could|does|do|is|are)\b/i.test(message))
      return response;
    const draft = parseLeaveDraft(message, today);
    if (!draft) return response;
    const range = draft.from === draft.to ? draft.from : `${draft.from} to ${draft.to}`;
    return {
      ...response,
      reply: `I've prepared a leave request for ${range}. Open it to pick the leave type, check the details and submit; nothing is sent until you do.`,
      suggestedActions: [
        { label: 'Review leave request', path: leaveDraftPath(draft) },
        ...response.suggestedActions.filter((a) => a.path !== apply.path),
      ].slice(0, MAX_SUGGESTED_ACTIONS),
    };
  }

  private answerBase(scope: AiCallerScope, message: string, mode: AiAssistantMode): AiChatResponse {
    const route = routeQuestion(message);
    if (route.kind === 'pages') return this.answerWithPages(scope, route.matches);

    const topic = route.match.topic;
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

  /**
   * Where to find the matching pages the caller can open (best matches
   * first), or, when they can open none, that the area is outside their access.
   */
  private answerWithPages(scope: AiCallerScope, matches: readonly PageMatch[]): AiChatResponse {
    const open = matches.filter((m) => canOpenAction(scope, m.page.action));
    if (open.length > 0) {
      const shown = topScored(open)
        .slice(0, MAX_SUGGESTED_ACTIONS)
        .map((m) => m.page);
      return {
        reply: `You can find it under ${describePages(shown)}. Use ${shown.length > 1 ? 'the shortcuts' : 'the shortcut'} below to open it.`,
        source: 'local',
        suggestedActions: shown.map((p) => toSuggested(p.action)),
      };
    }
    const titles = [...new Set(topScored(matches).map((m) => pageTitle(m.page.entry)))].slice(0, 3);
    return {
      reply: `${joinWithAnd(titles)} ${titles.length > 1 ? 'are' : 'is'} not part of your access in this company. Ask your administrator if you need it.`,
      source: 'local',
      suggestedActions: [],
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

    // Only pages the caller can open are named to the model (ADR-023).
    const areas = new Map<
      string,
      { area: string; workspace: string; description?: string; pages: object[] }
    >();
    for (const { entry, action } of AI_NAVIGATION_PAGES) {
      if (!canOpenAction(scope, action)) continue;
      allowedById.set(action.id, action);
      const key = `${entry.workspace}:${entry.area}`;
      const group = areas.get(key) ?? {
        area: entry.area,
        workspace: WORKSPACE_LABELS[entry.workspace],
        ...(entry.description ? { description: entry.description } : {}),
        pages: [],
      };
      group.pages.push({ id: action.id, label: entry.label });
      areas.set(key, group);
    }

    const payload = {
      question: maskForExternalModel(message),
      workspaces: callerWorkspaces(scope),
      capabilities,
      pages: [...areas.values()],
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
