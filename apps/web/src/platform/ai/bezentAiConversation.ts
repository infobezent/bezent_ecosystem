import type { CompanionActivity } from '../../design-system/components';
import {
  AI_CHAT_MAX_HISTORY,
  AI_CHAT_MAX_MESSAGE_LENGTH,
  type AiAnswerSource,
  type AiChatHistoryMessage,
  type AiChatReply,
  type AiLeaveRequestCard,
  type AiSuggestedAction,
} from './aiAssistantApi';

export type AiConversationMessage =
  | { id: number; role: 'user'; text: string }
  | {
      id: number;
      role: 'assistant';
      text: string;
      source: AiAnswerSource;
      actions: AiSuggestedAction[];
      card?: AiLeaveRequestCard;
    };

export interface AiConversationFailure {
  message: string;
  /** The question to resend on "Try again". */
  question: string;
}

export interface AiConversationState {
  messages: AiConversationMessage[];
  pending: boolean;
  failure: AiConversationFailure | null;
  /** Bumped by `reset`, so an answer to a discarded conversation is dropped. */
  epoch: number;
  nextId: number;
}

export type AiConversationEvent =
  | { type: 'asked'; question: string }
  | { type: 'retried' }
  | { type: 'answered'; epoch: number; reply: AiChatReply }
  | { type: 'failed'; epoch: number; message: string; question: string }
  | { type: 'reset' };

export const initialAiConversation: AiConversationState = {
  messages: [],
  pending: false,
  failure: null,
  epoch: 0,
  nextId: 1,
};

/** Stands in for an answer read from the person's records, whose text never leaves BEZENT. */
const RECORD_ANSWER_PLACEHOLDER = '[Answered from the person’s own records; not shared]';
/** Stands in for both sides of a leave request, which may mention health. */
const LEAVE_REQUEST_PLACEHOLDER = '[Leave request details; not shared]';

/**
 * The end of the conversation, in the form and size the API accepts. History
 * may reach an external model, so answers from records (ADR-029) and leave
 * requests (ADR-030) are left out.
 */
export function recentHistory(messages: readonly AiConversationMessage[]): AiChatHistoryMessage[] {
  const isLeaveRequest = (message: AiConversationMessage | undefined) =>
    message?.role === 'assistant' && Boolean(message.card);
  const text = (message: AiConversationMessage, index: number) => {
    if (isLeaveRequest(message)) return LEAVE_REQUEST_PLACEHOLDER;
    if (message.role === 'user') {
      return isLeaveRequest(messages[index + 1]) ? LEAVE_REQUEST_PLACEHOLDER : message.text;
    }
    return message.source === 'records' ? RECORD_ANSWER_PLACEHOLDER : message.text;
  };
  return messages
    .map((message, index) => ({
      role: message.role,
      text: text(message, index).slice(0, AI_CHAT_MAX_MESSAGE_LENGTH),
    }))
    .slice(-AI_CHAT_MAX_HISTORY);
}

/** Pure state machine for the BEZENT AI drawer conversation (in memory only). */
export function aiConversationReducer(
  state: AiConversationState,
  event: AiConversationEvent,
): AiConversationState {
  switch (event.type) {
    case 'asked':
      return {
        ...state,
        messages: [...state.messages, { id: state.nextId, role: 'user', text: event.question }],
        nextId: state.nextId + 1,
        pending: true,
        failure: null,
      };
    case 'retried':
      return { ...state, pending: true, failure: null };
    case 'answered':
      if (event.epoch !== state.epoch) return state;
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            id: state.nextId,
            role: 'assistant',
            text: event.reply.reply,
            source: event.reply.source,
            actions: event.reply.suggestedActions,
            card: event.reply.card,
          },
        ],
        nextId: state.nextId + 1,
        pending: false,
      };
    case 'failed':
      if (event.epoch !== state.epoch) return state;
      return {
        ...state,
        pending: false,
        failure: { message: event.message, question: event.question },
      };
    case 'reset':
      return { ...initialAiConversation, epoch: state.epoch + 1, nextId: state.nextId };
    default:
      return state;
  }
}

/**
 * What the drawer's companion should express, read from the real request state.
 * Answers arrive whole rather than streamed, so `responding` marks one landing.
 */
export function companionActivity({
  messages,
  pending,
  failure,
  policyParsing = false,
  policyProposal = null,
  policyStatus = null,
}: Pick<AiConversationState, 'messages' | 'pending' | 'failure'> & {
  policyParsing?: boolean;
  policyProposal?: object | null;
  policyStatus?: { type: 'success' | 'error' } | null;
}): CompanionActivity {
  if (pending || policyParsing) return 'thinking';
  if (failure) return 'error';
  if (policyStatus) return policyStatus.type;
  const answered = policyProposal !== null || messages.at(-1)?.role === 'assistant';
  return answered ? 'responding' : 'attentive';
}
