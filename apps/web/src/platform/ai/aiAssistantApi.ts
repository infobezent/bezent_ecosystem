import { appConfig } from '../../app/config/env';
import { authorizedFetch } from '../auth';

/** `records`: read from the person's own BEZENT records; must never be sent to a model (ADR-029). */
export type AiAnswerSource = 'local' | 'gemini' | 'records';

/** A navigation shortcut the server allowed for the caller's own permissions. */
export interface AiSuggestedAction {
  label: string;
  path: string;
}

/** A leave request the server read from the question, for the person to submit (ADR-030). */
export interface AiLeaveRequestCard {
  type: 'leave_request';
  from: string;
  to: string;
  leaveType?: string;
  session?: 'first_half' | 'second_half';
}

export interface AiChatReply {
  reply: string;
  source: AiAnswerSource;
  suggestedActions: AiSuggestedAction[];
  card?: AiLeaveRequestCard;
}

/** Max question length accepted by `POST /platform/ai/chat`. */
export const AI_CHAT_MAX_MESSAGE_LENGTH = 1000;

/** Most earlier messages the API accepts with a question (ADR-028). */
export const AI_CHAT_MAX_HISTORY = 6;

export interface AiChatHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * Sends one question to the BEZENT AI Assistant for the active company, with
 * the recent conversation so it can understand a follow-up.
 */
export async function sendAiChatMessage(
  message: string,
  history: readonly AiChatHistoryMessage[] = [],
): Promise<AiChatReply> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(history.length > 0 ? { message, history } : { message }),
  });
  const body = (await res.json().catch(() => null)) as {
    data?: AiChatReply;
    error?: { message?: string; details?: Record<string, string> };
  } | null;

  if (!res.ok || !body?.data) {
    throw new Error(
      body?.error?.details?.message ?? body?.error?.message ?? 'BEZENT AI could not answer.',
    );
  }
  return body.data;
}

export type PolicyTargetModule = 'hiring' | 'leave' | 'attendance' | 'workforce';

export interface PolicySettingChange {
  key: string;
  label: string;
  value: string | number | boolean;
  reason: string;
}

export interface PolicyModuleProposal {
  module: PolicyTargetModule;
  moduleLabel: string;
  summary: string;
  changes: PolicySettingChange[];
}

export interface PolicyParseResult {
  module: PolicyTargetModule;
  moduleLabel: string;
  summary: string;
  source: 'local';
  changes: PolicySettingChange[];
  modules?: PolicyModuleProposal[];
}

export async function parseAiPolicy(payload: {
  policyText?: string;
  fileBase64?: string;
  targetModule?: PolicyTargetModule | 'auto';
}): Promise<PolicyParseResult> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/parse-policy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as {
    data?: PolicyParseResult;
    error?: { message?: string; details?: Record<string, string> };
  } | null;

  if (!res.ok || !body?.data) {
    throw new Error(
      body?.error?.details?.policyText ??
        body?.error?.message ??
        'BEZENT AI could not parse policy.',
    );
  }
  return body.data;
}

export type SetupPlanFile = { name: string; text: string } | { name: string; fileBase64: string };

export interface SetupPlanSource {
  file: string;
  quote: string;
}

export interface SetupPlanLine {
  settingId: string;
  label: string;
  currentText: string;
  text: string;
  sources: SetupPlanSource[];
  alreadySet: boolean;
  affectsPay: boolean;
}

export interface SetupPlanQuestion {
  settingId: string;
  label: string;
  text: string;
  reason: 'missing' | 'files_disagree';
  options: { text: string; sources: SetupPlanSource[] }[];
  /** Set when the answer is typed in instead of chosen. */
  answer?: { type: 'number'; min: number; max: number } | { type: 'time' };
  currentText: string;
  affectsPay: boolean;
}

export interface SetupPlanGroup {
  id: string;
  label: string;
  pagePath: string;
  applies: 'at_once' | 'from_a_date';
  target: string | null;
  lines: SetupPlanLine[];
  questions: SetupPlanQuestion[];
  failed: boolean;
}

export interface SetupPlanSettingResult {
  settingId: string;
  label: string;
  text: string;
  oldText: string;
  /** `changed` and `kept`: somebody else changed it, so it was not saved or not undone. */
  status: 'waiting' | 'saved' | 'changed' | 'failed' | 'undone' | 'kept';
}

export interface SetupPlanGroupResult {
  id: string;
  label: string;
  pagePath: string;
  startDate: string | null;
  settings: SetupPlanSettingResult[];
  message: string | null;
}

export interface SetupPlan {
  id: string;
  status: 'ready' | 'applying' | 'applied' | 'undoing';
  /** Today at the company, the earliest start date. */
  today: string;
  results: SetupPlanGroupResult[] | null;
  files: { name: string; readable: boolean }[];
  groups: SetupPlanGroup[];
  notPermitted: string[];
  unsupported: { label: string; source: SetupPlanSource }[];
}

export type SetupPlanAnswer = { option: number } | { value: string | number };

/** What HR approves. The server checks it against the plan it stored. */
export interface SetupPlanApproval {
  settingIds: string[];
  answers: Record<string, SetupPlanAnswer>;
  payApproved: boolean;
  startDate: string | null;
}

async function planRequest<T>(path: string, body?: object): Promise<T> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/setup-plan${path}`, {
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string; details?: Record<string, string> };
  } | null;
  if (!res.ok || json?.data === undefined) {
    throw new Error(
      Object.values(json?.error?.details ?? {})[0] ??
        json?.error?.message ??
        'BEZENT AI could not do this. Please try again.',
    );
  }
  return json.data;
}

/** Builds one settings plan from several policies (ADR-033). No setting is changed. */
export const buildSetupPlan = (files: SetupPlanFile[]) => planRequest<SetupPlan>('', { files });

const planPath = (id: string) => `/${encodeURIComponent(id)}`;

export const getSetupPlan = (id: string) => planRequest<SetupPlan>(planPath(id));

/** The plan the person approved last, or null. */
export const getLastSetupPlan = () => planRequest<SetupPlan | null>('/last');

/** Starts saving the approved changes; follow it with `getSetupPlan`. */
export const approveSetupPlan = (id: string, approval: SetupPlanApproval) =>
  planRequest<SetupPlan>(`${planPath(id)}/approve`, approval);

export const retrySetupPlan = (id: string) => planRequest<SetupPlan>(`${planPath(id)}/retry`, {});

export const undoSetupPlan = (id: string) => planRequest<SetupPlan>(`${planPath(id)}/undo`, {});
