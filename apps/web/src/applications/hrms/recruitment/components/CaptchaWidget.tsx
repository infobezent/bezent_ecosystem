import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../../../design-system/components';

export type CaptchaProvider = 'turnstile' | 'recaptcha';

interface CaptchaRenderApi {
  render(container: HTMLElement, options: Record<string, unknown>): string | number;
  reset(widgetId?: string | number): void;
}

declare global {
  interface Window {
    turnstile?: CaptchaRenderApi & { remove?(widgetId: string | number): void };
    grecaptcha?: CaptchaRenderApi & { ready?(cb: () => void): void };
  }
}

const SCRIPT_SRC: Record<CaptchaProvider, string> = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  recaptcha: 'https://www.google.com/recaptcha/api.js?render=explicit',
};

const scriptLoads = new Map<CaptchaProvider, Promise<CaptchaRenderApi>>();

function providerApi(provider: CaptchaProvider): CaptchaRenderApi | undefined {
  return provider === 'turnstile' ? window.turnstile : window.grecaptcha;
}

/** Loads the provider script once per page and resolves with its render API. */
function loadCaptchaApi(provider: CaptchaProvider): Promise<CaptchaRenderApi> {
  const existing = scriptLoads.get(provider);
  if (existing) return existing;

  const load = new Promise<CaptchaRenderApi>((resolve, reject) => {
    const ready = () => {
      const api = providerApi(provider);
      if (!api) {
        reject(new Error('CAPTCHA script loaded without its API'));
        return;
      }
      if (provider === 'recaptcha' && window.grecaptcha?.ready) {
        window.grecaptcha.ready(() => resolve(api));
      } else {
        resolve(api);
      }
    };
    if (providerApi(provider)) {
      ready();
      return;
    }
    const script = document.createElement('script');
    script.src = SCRIPT_SRC[provider];
    script.async = true;
    script.defer = true;
    script.onload = ready;
    script.onerror = () => reject(new Error('CAPTCHA script failed to load'));
    document.head.appendChild(script);
  });
  // A failed load may be retried on the next mount.
  load.catch(() => scriptLoads.delete(provider));
  scriptLoads.set(provider, load);
  return load;
}

export interface CaptchaWidgetProps {
  provider: CaptchaProvider;
  siteKey: string;
  /** Receives the token, or null when it expires or the challenge errors. */
  onToken: (token: string | null) => void;
  /** Change this value to reset the widget (tokens are single use). */
  resetSignal?: number;
}

/**
 * Renders the Turnstile or reCAPTCHA challenge configured for the portal and
 * reports its token. The provider draws its own UI inside the container.
 */
export function CaptchaWidget({ provider, siteKey, onToken, resetSignal = 0 }: CaptchaWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | number | null>(null);
  const apiRef = useRef<CaptchaRenderApi | null>(null);
  const onTokenRef = useRef(onToken);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    loadCaptchaApi(provider)
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        apiRef.current = api;
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: siteKey,
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
      if (provider === 'turnstile' && widgetIdRef.current !== null) {
        window.turnstile?.remove?.(widgetIdRef.current);
      }
      widgetIdRef.current = null;
    };
  }, [provider, siteKey]);

  useEffect(() => {
    if (resetSignal === 0 || widgetIdRef.current === null || !apiRef.current) return;
    apiRef.current.reset(widgetIdRef.current);
    onTokenRef.current(null);
  }, [resetSignal]);

  if (loadError) {
    return (
      <Alert variant="danger">
        The verification check could not load. Check your connection and reload the page.
      </Alert>
    );
  }
  return <div ref={containerRef} data-testid="captcha-widget" />;
}
