import { appConfig } from '../../app/config/env';
import { authorizedFetch } from '../auth';

export type AiAnswerSource = 'local' | 'gemini';

/** A navigation shortcut the server allowed for the caller's own permissions. */
export interface AiSuggestedAction {
  label: string;
  path: string;
}

export interface AiChatReply {
  reply: string;
  source: AiAnswerSource;
  suggestedActions: AiSuggestedAction[];
}

/** Max question length accepted by `POST /platform/ai/chat`. */
export const AI_CHAT_MAX_MESSAGE_LENGTH = 1000;

/** Sends one question to the BEZENT AI Assistant for the active company. */
export async function sendAiChatMessage(message: string): Promise<AiChatReply> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/platform/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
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
