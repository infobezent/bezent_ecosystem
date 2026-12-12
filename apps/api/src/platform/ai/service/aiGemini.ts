/**
 * Helpers for the Gemini `generateContent` calls the platform AI services make
 * (ADR-022). Each service still owns its prompt, limits and local fallback;
 * these only shape the request and read the response the same way, and turn
 * failures into log-safe reasons.
 */

/** Matches Google error statuses and system error codes, e.g. RESOURCE_EXHAUSTED, ENOTFOUND. */
const ERROR_CODE = /^[A-Z][A-Z0-9_]*$/;

/**
 * Thinking tokens count toward maxOutputTokens on Gemini 2.5, and 2.5 Pro can
 * think past a short timeout. The platform's calls are lookups that need no
 * reasoning: 2.5 Flash can turn thinking off, 2.5 Pro cannot and takes its
 * minimum budget (128). Other models keep their defaults.
 */
export function geminiThinkingConfig(model: string): { thinkingBudget: number } | undefined {
  if (/^gemini-2\.5-pro/.test(model)) return { thinkingBudget: 128 };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  return undefined;
}

/** The parts of a `generateContent` response the platform reads. */
export interface GeminiGenerateContentResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

/**
 * The first candidate's answer text, skipping thought parts, and why the model
 * stopped (MAX_TOKENS, SAFETY, …) for the fallback log when there is no text.
 */
export function readGeminiAnswer(data: GeminiGenerateContentResponse): {
  text: string | undefined;
  finishReason: string;
} {
  const candidate = data.candidates?.[0];
  return {
    text: candidate?.content?.parts?.find((part) => part.text && !part.thought)?.text,
    finishReason: candidate?.finishReason ?? 'none',
  };
}

/**
 * A non-OK response as "HTTP 429 RESOURCE_EXHAUSTED": the status code and
 * Google's error status only, never the error message.
 */
export async function describeGeminiHttpError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { status?: unknown };
  } | null;
  const status = body?.error?.status;
  return typeof status === 'string' && ERROR_CODE.test(status)
    ? `HTTP ${response.status} ${status}`
    : `HTTP ${response.status}`;
}

/**
 * A thrown error as a log-safe reason: the timeout, or the error name plus any
 * system error code (e.g. "TypeError (ENOTFOUND)"). Never the message: fetch
 * errors can carry the request URL, which holds the API key.
 */
export function describeGeminiFetchError(err: unknown, timeoutMs: number): string {
  if (!(err instanceof Error)) return 'unknown error';
  if (err.name === 'AbortError') return `timed out after ${timeoutMs / 1000}s`;
  const code = (err.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' && ERROR_CODE.test(code) ? `${err.name} (${code})` : err.name;
}
