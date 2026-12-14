import { ValidationError } from '../../../app/errors/AppError.js';
import type { AiChatRequest } from '../types/ai.types.js';

export const AI_CHAT_MAX_MESSAGE_LENGTH = 1000;

/** Validates `POST /platform/ai/chat`: `{ message: string }`, 1–1000 chars after trimming. */
export function parseAiChatRequest(body: unknown): AiChatRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('Invalid request body');
  }
  const message = (body as Record<string, unknown>).message;
  if (typeof message !== 'string' || !message.trim()) {
    throw new ValidationError('Validation failed', { message: 'Message is required' });
  }
  const trimmed = message.trim();
  if (trimmed.length > AI_CHAT_MAX_MESSAGE_LENGTH) {
    throw new ValidationError('Validation failed', {
      message: `Message must be at most ${AI_CHAT_MAX_MESSAGE_LENGTH} characters`,
    });
  }
  return { message: trimmed };
}
