import { ValidationError } from '../../../app/errors/AppError.js';
import type { PlanApproval } from '../setup/aiSetupApply.service.js';
import type { PolicyFileInput } from '../setup/aiSetupPlan.service.js';
import type { AiChatHistoryMessage, AiChatRequest } from '../types/ai.types.js';

export const AI_CHAT_MAX_MESSAGE_LENGTH = 1000;

/** Three questions and their answers (ADR-028). */
export const AI_CHAT_MAX_HISTORY = 6;

function parseHistory(value: unknown): AiChatHistoryMessage[] {
  if (value === undefined) return [];
  const invalid = () =>
    new ValidationError('Validation failed', {
      history: `History must be at most ${AI_CHAT_MAX_HISTORY} messages of at most ${AI_CHAT_MAX_MESSAGE_LENGTH} characters`,
    });
  if (!Array.isArray(value) || value.length > AI_CHAT_MAX_HISTORY) throw invalid();
  return value.map((item: unknown) => {
    const { role, text } = (item ?? {}) as Record<string, unknown>;
    if (role !== 'user' && role !== 'assistant') throw invalid();
    if (typeof text !== 'string' || !text.trim() || text.length > AI_CHAT_MAX_MESSAGE_LENGTH) {
      throw invalid();
    }
    return { role, text: text.trim() };
  });
}

/**
 * Validates `POST /platform/ai/chat`: `{ message, history? }`; the message is
 * 1–1000 chars after trimming.
 */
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
  const history = parseHistory((body as Record<string, unknown>).history);
  return history.length > 0 ? { message: trimmed, history } : { message: trimmed };
}

export const AI_POLICY_MAX_TEXT_LENGTH = 200000;
export const AI_SETUP_MAX_FILES = 15;
/** Together, so the request stays under the 10 MB body limit. */
export const AI_SETUP_MAX_TOTAL_LENGTH = 9_500_000;

/** Validates `POST /platform/ai/setup-plan`: `{ files: [{ name, text | fileBase64 }] }`. */
export function parseSetupPlanRequest(body: unknown): PolicyFileInput[] {
  const files = (body as { files?: unknown } | null)?.files;
  const invalid = (message: string) => new ValidationError('Validation failed', { files: message });
  if (!Array.isArray(files) || files.length === 0) throw invalid('Attach at least one policy file');
  if (files.length > AI_SETUP_MAX_FILES) {
    throw invalid(`Attach at most ${AI_SETUP_MAX_FILES} files at a time`);
  }
  let total = 0;
  return files.map((item: unknown) => {
    const { name, text, fileBase64 } = (item ?? {}) as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) throw invalid('Every file needs a name');
    const isPdf = typeof fileBase64 === 'string';
    const content = isPdf ? fileBase64 : text;
    if (typeof content !== 'string') throw invalid(`"${name.slice(0, 200)}" is empty`);
    total += content.length;
    if (total > AI_SETUP_MAX_TOTAL_LENGTH) throw invalid('These files are too large (max 7 MB)');
    const file = { name: name.trim().slice(0, 200) };
    return isPdf ? { ...file, fileBase64: content } : { ...file, text: content };
  });
}

/**
 * Validates `POST /platform/ai/setup-plan/:id/approve`:
 * `{ settingIds, answers, payApproved, startDate }`. The service checks them against the plan.
 */
export function parsePlanApproval(body: unknown): PlanApproval {
  const { settingIds, answers, payApproved, startDate } = (body ?? {}) as Record<string, unknown>;
  const isId = (id: unknown): id is string => typeof id === 'string' && id.length <= 64;
  if (!Array.isArray(settingIds) || settingIds.length > 200 || !settingIds.every(isId)) {
    throw new ValidationError('Validation failed', { settingIds: 'Choose the changes to save.' });
  }
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) {
    throw new ValidationError('Validation failed', { answers: 'Answers must be an object.' });
  }
  const parsed: PlanApproval['answers'] = {};
  for (const [id, raw] of Object.entries(answers)) {
    const { option, value } = (raw ?? {}) as Record<string, unknown>;
    if (Number.isInteger(option)) parsed[id] = { option: option as number };
    else if (typeof value === 'string' || typeof value === 'number') parsed[id] = { value };
    else throw new ValidationError('Validation failed', { answers: 'An answer is not valid.' });
  }
  const isDate =
    typeof startDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    !Number.isNaN(Date.parse(startDate)) &&
    new Date(startDate).toISOString().startsWith(startDate);
  if (startDate !== null && startDate !== undefined && !isDate) {
    throw new ValidationError('Validation failed', { startDate: 'Choose a valid start date.' });
  }
  return {
    settingIds,
    answers: parsed,
    payApproved: payApproved === true,
    startDate: isDate ? startDate : null,
  };
}

export function parsePolicyParseRequest(body: unknown): {
  policyText: string;
  fileBase64?: string;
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
  const targetModule =
    typeof r.targetModule === 'string' && r.targetModule.trim() ? r.targetModule.trim() : undefined;
  return { policyText, fileBase64, targetModule };
}
