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
  currentText: string;
  affectsPay: boolean;
}

export interface SetupPlanGroup {
  id: string;
  label: string;
  pagePath: string;
  applies: 'at_once' | 'from_a_date';
  lines: SetupPlanLine[];
  questions: SetupPlanQuestion[];
  failed: boolean;
}

export interface SetupPlan {
  files: { name: string; readable: boolean }[];
  groups: SetupPlanGroup[];
  notPermitted: string[];
  unsupported: { label: string; source: SetupPlanSource }[];
}

/** Builds one settings plan from several policies (ADR-033). Nothing is saved. */
export async function buildSetupPlan(files: SetupPlanFile[]): Promise<SetupPlan> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/setup-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  });
  const body = (await res.json().catch(() => null)) as {
    data?: SetupPlan;
    error?: { message?: string; details?: Record<string, string> };
  } | null;
  if (!res.ok || !body?.data) {
    throw new Error(
      body?.error?.details?.files ??
        body?.error?.message ??
        'BEZENT AI could not read these policies.',
    );
  }
  return body.data;
}
