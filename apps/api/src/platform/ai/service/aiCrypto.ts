import crypto from 'node:crypto';
import { env } from '../../../app/config/env.js';

const ALGO = 'aes-256-gcm';

function deriveKey(): Buffer {
  const secret =
    process.env.AI_SETTINGS_ENCRYPTION_KEY ??
    env.otpSecret ??
    'bezent-dev-only-ai-settings-key-32bytes';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts a company AI provider API key using AES-256-GCM before persisting.
 */
export function encryptAiApiKey(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a stored company AI provider API key. Returns null if malformed.
 */
export function decryptAiApiKey(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) return null;
  try {
    const decipher = crypto.createDecipheriv(ALGO, deriveKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
