import { getDeploymentEnv } from '../../app/config/env.js';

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
 * Blocked in NODE_ENV=production unless CAPTCHA_ALLOW_DEV_NOOP=true is set on a
 * non-production deployment (BEZENT_DEPLOYMENT_ENV such as uat/staging); it is never
 * honoured on a production deployment.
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

export type CaptchaProvider = 'turnstile' | 'recaptcha';

function isProductionDeployment(): boolean {
  const deployment = getDeploymentEnv();
  return deployment === 'production' || deployment === 'prod';
}

/** CAPTCHA_ALLOW_DEV_NOOP only counts outside a production deployment. */
function devNoOpAllowed(): boolean {
  return process.env.CAPTCHA_ALLOW_DEV_NOOP === 'true' && !isProductionDeployment();
}

/**
 * What a browser needs to render the widget. The site key is public by design;
 * the secret never leaves the server.
 */
export function getCaptchaPublicConfig(): {
  provider: CaptchaProvider | null;
  siteKey: string | null;
} {
  if (!isCaptchaConfigured()) return { provider: null, siteKey: null };
  const provider = (process.env.CAPTCHA_PROVIDER || '').trim().toLowerCase() as CaptchaProvider;
  const siteKey = (process.env.CAPTCHA_SITE_KEY || '').trim() || null;
  return { provider, siteKey };
}

/**
 * Startup check: a production API must be able to verify CAPTCHA tokens and the
 * careers page must be able to render the widget. Fails fast instead of returning
 * 500s to applicants.
 */
export function assertProductionCaptchaConfigured(): void {
  if (process.env.NODE_ENV !== 'production') return;
  if (devNoOpAllowed()) return;
  const missing: string[] = [];
  const provider = (process.env.CAPTCHA_PROVIDER || '').trim().toLowerCase();
  if (provider !== 'turnstile' && provider !== 'recaptcha') {
    missing.push('CAPTCHA_PROVIDER=turnstile|recaptcha');
  }
  if (!(process.env.CAPTCHA_SECRET_KEY || '').trim()) missing.push('CAPTCHA_SECRET_KEY');
  if (!(process.env.CAPTCHA_SITE_KEY || '').trim()) missing.push('CAPTCHA_SITE_KEY');
  if (missing.length > 0) {
    throw new Error(
      `[security] Public careers CAPTCHA is not configured for production: ${missing.join(', ')}`,
    );
  }
}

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
    if (devNoOpAllowed()) {
      return new DevNoOpCaptchaVerifier();
    }
    throw new Error(
      '[security] NODE_ENV=production requires CAPTCHA_PROVIDER (turnstile|recaptcha) + CAPTCHA_SECRET_KEY (CAPTCHA_ALLOW_DEV_NOOP=true is honoured only on non-production deployments).',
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
    !devNoOpAllowed()
  ) {
    throw new Error('DevNoOpCaptchaVerifier is blocked in production.');
  }
  activeCaptchaVerifier = verifier;
}
