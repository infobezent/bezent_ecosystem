export interface CaptchaVerificationResult {
  ok: boolean;
  engine: string;
  reason?: string;
}

export interface CaptchaVerifier {
  readonly name: string;
  readonly isProductionEngine: boolean;
  verify(token: string | undefined, remoteIp?: string): Promise<CaptchaVerificationResult>;
}

/**
 * [DEV-ONLY NO-OP] Development/test CAPTCHA verifier.
 * Blocked in NODE_ENV=production unless CAPTCHA_ALLOW_DEV_NOOP=true is explicitly set.
 */
export class DevNoOpCaptchaVerifier implements CaptchaVerifier {
  readonly name = 'dev-noop-captcha';
  readonly isProductionEngine = false;

  async verify(_token: string | undefined): Promise<CaptchaVerificationResult> {
    return {
      ok: true,
      engine: this.name,
      reason: '[DEV-ONLY NO-OP] CAPTCHA bypassed in dev/test mode',
    };
  }
}

export class TurnstileCaptchaVerifier implements CaptchaVerifier {
  readonly name = 'turnstile';
  readonly isProductionEngine = true;

  constructor(private readonly secretKey: string) {}

  async verify(token: string | undefined, remoteIp?: string): Promise<CaptchaVerificationResult> {
    if (!token || !token.trim()) {
      return { ok: false, engine: this.name, reason: 'CAPTCHA token is required' };
    }
    try {
      const body = new URLSearchParams({
        secret: this.secretKey,
        response: token.trim(),
        ...(remoteIp ? { remoteip: remoteIp } : {}),
      });
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      if (!res.ok) {
        return { ok: false, engine: this.name, reason: `Turnstile HTTP ${res.status}` };
      }
      const data = (await res.json()) as { success?: boolean };
      return data.success
        ? { ok: true, engine: this.name }
        : { ok: false, engine: this.name, reason: 'Turnstile verification failed' };
    } catch {
      return { ok: false, engine: this.name, reason: 'Turnstile verification request failed' };
    }
  }
}

export class RecaptchaVerifier implements CaptchaVerifier {
  readonly name = 'recaptcha';
  readonly isProductionEngine = true;

  constructor(private readonly secretKey: string) {}

  async verify(token: string | undefined, remoteIp?: string): Promise<CaptchaVerificationResult> {
    if (!token || !token.trim()) {
      return { ok: false, engine: this.name, reason: 'CAPTCHA token is required' };
    }
    try {
      const body = new URLSearchParams({
        secret: this.secretKey,
        response: token.trim(),
        ...(remoteIp ? { remoteip: remoteIp } : {}),
      });
      const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      if (!res.ok) {
        return { ok: false, engine: this.name, reason: `reCAPTCHA HTTP ${res.status}` };
      }
      const data = (await res.json()) as { success?: boolean };
      return data.success
        ? { ok: true, engine: this.name }
        : { ok: false, engine: this.name, reason: 'reCAPTCHA verification failed' };
    } catch {
      return { ok: false, engine: this.name, reason: 'reCAPTCHA verification request failed' };
    }
  }
}

let activeCaptchaVerifier: CaptchaVerifier | null = null;

export function isCaptchaConfigured(): boolean {
  const provider = (process.env.CAPTCHA_PROVIDER || '').trim().toLowerCase();
  const secret = (process.env.CAPTCHA_SECRET_KEY || '').trim();
  return (provider === 'turnstile' || provider === 'recaptcha') && Boolean(secret);
}

export function getCaptchaVerifier(): CaptchaVerifier {
  const provider = (process.env.CAPTCHA_PROVIDER || '').trim().toLowerCase();
  const secret = (process.env.CAPTCHA_SECRET_KEY || '').trim();

  if (process.env.NODE_ENV === 'production') {
    if (activeCaptchaVerifier && activeCaptchaVerifier.isProductionEngine) {
      return activeCaptchaVerifier;
    }
    if (provider === 'turnstile' && secret) {
      return new TurnstileCaptchaVerifier(secret);
    }
    if (provider === 'recaptcha' && secret) {
      return new RecaptchaVerifier(secret);
    }
    if (process.env.CAPTCHA_ALLOW_DEV_NOOP === 'true') {
      return new DevNoOpCaptchaVerifier();
    }
    throw new Error(
      '[security] NODE_ENV=production requires CAPTCHA_PROVIDER (turnstile|recaptcha) + CAPTCHA_SECRET_KEY, or explicit CAPTCHA_ALLOW_DEV_NOOP=true.',
    );
  }

  if (activeCaptchaVerifier) {
    return activeCaptchaVerifier;
  }
  if (provider === 'turnstile' && secret) {
    return new TurnstileCaptchaVerifier(secret);
  }
  if (provider === 'recaptcha' && secret) {
    return new RecaptchaVerifier(secret);
  }
  return new DevNoOpCaptchaVerifier();
}

export function setCaptchaVerifier(verifier: CaptchaVerifier | null): void {
  if (
    process.env.NODE_ENV === 'production' &&
    verifier &&
    !verifier.isProductionEngine &&
    process.env.CAPTCHA_ALLOW_DEV_NOOP !== 'true'
  ) {
    throw new Error('DevNoOpCaptchaVerifier is blocked in production.');
  }
  activeCaptchaVerifier = verifier;
}
