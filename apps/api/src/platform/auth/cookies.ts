import type { Request, Response } from 'express';
import { getDeploymentEnv } from '../../app/config/env.js';

/** HttpOnly cookie carrying the session token (ADR-018). Never readable by JS. */
export const SESSION_COOKIE_NAME = 'bezent_session';

/** HttpOnly cookie carrying the bound device token for attendance device binding. */
export const DEVICE_COOKIE_NAME = 'bezent_device_id';

const LOCAL_DEPLOYMENT_ENVS = new Set(['development', 'test', 'local']);

interface SessionCookieAttributes {
  readonly sameSite: 'lax' | 'none';
  readonly secure: boolean;
}

/**
 * Local development serves the web app and API from different ports of the
 * same host (same-site): `SameSite=Lax` over plain HTTP works and avoids
 * requiring HTTPS locally. Every deployed environment (UAT included, where
 * `bezent-uat-web` and `bezent-uat-api` are distinct hosts) is cross-site and
 * needs `SameSite=None; Secure`.
 */
function sessionCookieAttributes(): SessionCookieAttributes {
  const isLocal = LOCAL_DEPLOYMENT_ENVS.has(getDeploymentEnv());
  return isLocal ? { sameSite: 'lax', secure: false } : { sameSite: 'none', secure: true };
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  const { sameSite, secure } = sessionCookieAttributes();
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite,
    expires: expiresAt,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  const { sameSite, secure } = sessionCookieAttributes();
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
  });
}

export function setDeviceCookie(res: Response, token: string): void {
  const { sameSite, secure } = sessionCookieAttributes();
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;
  res.cookie(DEVICE_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: oneYearMs,
    path: '/',
  });
}

function readCookie(req: Request, cookieName: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== cookieName) continue;
    const value = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

/**
 * Reads the session token from the raw `Cookie` request header. Deliberately
 * dependency-free: the token is always a 64-char hex string (security.ts),
 * so a minimal split is enough and a `cookie-parser` dependency isn't needed.
 */
export function readSessionCookie(req: Request): string | undefined {
  return readCookie(req, SESSION_COOKIE_NAME);
}

export function readDeviceCookie(req: Request): string | undefined {
  return readCookie(req, DEVICE_COOKIE_NAME);
}
