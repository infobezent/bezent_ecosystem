/**
 * Candidate contact normalization & DB duplicate-key helpers for race-safe deduplication.
 */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Normalizes phone numbers to E.164 format, with first-class support for Indian numbers:
 * - `+91 98765 43210` -> `+919876543210`
 * - `91-9876543210` -> `+919876543210`
 * - `09876543210` -> `+919876543210`
 * - `98765 43210` -> `+919876543210`
 * - Other `+<country><digits>` E.164 numbers -> `+<digits>`
 */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed) return null;

  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  if (hasLeadingPlus) {
    // Handle +9109876543210 or +919876543210
    if (digits.startsWith('910') && digits.length === 13 && /^[6-9]/.test(digits.slice(3))) {
      return `+91${digits.slice(3)}`;
    }
    if (digits.length >= 8 && digits.length <= 15) {
      return `+${digits}`;
    }
    return null;
  }

  // Indian 10-digit mobile: 9876543210
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }

  // Indian 11-digit with leading 0: 09876543210
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }

  // Indian 12-digit with 91 prefix (without +): 919876543210
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }

  // International 00-prefixed numbers
  if (digits.startsWith('00') && digits.length >= 10 && digits.length <= 17) {
    return `+${digits.slice(2)}`;
  }

  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }

  return null;
}

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; errno?: number; cause?: unknown };
  if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) return true;
  if (e.cause && e.cause !== err) return isDuplicateKeyError(e.cause);
  return false;
}
