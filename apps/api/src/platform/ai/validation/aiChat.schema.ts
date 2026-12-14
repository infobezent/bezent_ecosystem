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

export const AI_POLICY_MAX_TEXT_LENGTH = 200000;

export function parsePolicyParseRequest(body: unknown): {
  policyText: string;
  fileBase64?: string;
  fileName?: string;
  targetModule?: string;
} {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('Invalid request body');
  }
  const r = body as Record<string, unknown>;
  const policyText = typeof r.policyText === 'string' ? r.policyText.trim() : '';
  const fileBase64 = typeof r.fileBase64 === 'string' ? r.fileBase64.trim() : undefined;

  if (!policyText && !fileBase64) {
    throw new ValidationError('Validation failed', {
      policyText: 'Policy text or file is required',
    });
  }
  if (policyText.length > AI_POLICY_MAX_TEXT_LENGTH) {
    throw new ValidationError('Validation failed', {
      policyText: `Policy text must be at most ${AI_POLICY_MAX_TEXT_LENGTH} characters`,
    });
  }
  if (fileBase64 && fileBase64.length > 10 * 1024 * 1024) {
    throw new ValidationError('Validation failed', {
      policyText: 'Uploaded file is too large (max 7 MB)',
    });
  }
  const fileName =
    typeof r.fileName === 'string' && r.fileName.trim() ? r.fileName.trim() : undefined;
  const targetModule =
    typeof r.targetModule === 'string' && r.targetModule.trim() ? r.targetModule.trim() : undefined;
  return { policyText, fileBase64, fileName, targetModule };
}
