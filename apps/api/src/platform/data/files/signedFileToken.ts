import crypto from 'node:crypto';
import { ForbiddenError } from '../../../app/errors/AppError.js';

export interface SignedFileTokenPayload {
  tenantId: string;
  companyId: string;
  candidateId: string;
  storageKey: string;
  inline: boolean;
  exp: number;
}

const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 120;
const DEFAULT_TTL_SECONDS = 90;

let ephemeralDevSecret: string | null = null;

/** The deployment's file-signing secret. Throws in production when none is configured. */
export function resolveFileSigningSecret(): string {
  const fromEnv = (
    process.env.FILE_SIGNING_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.JWT_SECRET ||
    ''
  ).trim();
  if (fromEnv) return fromEnv;

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      '[security] FILE_SIGNING_SECRET (or SESSION_SECRET/JWT_SECRET) is required in production.',
    );
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function clampSignedUrlTtlSeconds(ttlSeconds?: number): number {
  const raw = ttlSeconds ?? DEFAULT_TTL_SECONDS;
  if (!Number.isFinite(raw)) return DEFAULT_TTL_SECONDS;
  return Math.min(MAX_TTL_SECONDS, Math.max(MIN_TTL_SECONDS, Math.round(raw)));
}

export function signFileToken(
  payload: Omit<SignedFileTokenPayload, 'exp'>,
  ttlSeconds = DEFAULT_TTL_SECONDS,
  nowMs = Date.now(),
): string {
  const clampedTtl = clampSignedUrlTtlSeconds(ttlSeconds);
  const fullPayload: SignedFileTokenPayload = {
    ...payload,
    exp: Math.floor(nowMs / 1000) + clampedTtl,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', resolveFileSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyFileToken(token: string, nowMs = Date.now()): SignedFileTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new ForbiddenError('Invalid signed file token', 'INVALID_FILE_TOKEN');
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', resolveFileSigningSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ForbiddenError('Invalid signed file signature', 'INVALID_FILE_TOKEN');
  }

  let parsed: SignedFileTokenPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedFileTokenPayload;
  } catch {
    throw new ForbiddenError('Malformed signed file token', 'INVALID_FILE_TOKEN');
  }

  if (
    !parsed ||
    typeof parsed.exp !== 'number' ||
    !parsed.tenantId ||
    !parsed.companyId ||
    !parsed.candidateId ||
    !parsed.storageKey
  ) {
    throw new ForbiddenError('Incomplete signed file token', 'INVALID_FILE_TOKEN');
  }

  if (Math.floor(nowMs / 1000) > parsed.exp) {
    throw new ForbiddenError('Signed file URL has expired', 'EXPIRED_FILE_TOKEN');
  }

  return parsed;
}
