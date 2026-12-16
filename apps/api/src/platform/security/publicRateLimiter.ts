import { sql } from 'drizzle-orm';
import { getDb } from '../../db/connection.js';

export interface RateLimitRule {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
}

export interface RateLimitStore {
  readonly name: string;
  consume(key: string, rule: RateLimitRule, nowMs?: number): Promise<RateLimitDecision>;
  reset(): Promise<void>;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  consume(key: string, rule: RateLimitRule, nowMs = Date.now()): RateLimitDecision {
    const cutoff = nowMs - rule.windowMs;
    const list = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= rule.maxRequests) {
      this.buckets.set(key, list);
      return { allowed: false, remaining: 0 };
    }
    list.push(nowMs);
    this.buckets.set(key, list);
    return { allowed: true, remaining: Math.max(0, rule.maxRequests - list.length) };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export class InMemoryRateLimitStore implements RateLimitStore {
  readonly name = 'memory';
  private readonly inner = new SlidingWindowRateLimiter();

  async consume(key: string, rule: RateLimitRule, nowMs = Date.now()): Promise<RateLimitDecision> {
    return this.inner.consume(key, rule, nowMs);
  }

  async reset(): Promise<void> {
    this.inner.reset();
  }
}

export class DbRateLimitStore implements RateLimitStore {
  readonly name = 'db';

  async consume(key: string, rule: RateLimitRule, nowMs = Date.now()): Promise<RateLimitDecision> {
    const db = getDb();
    const nowDate = new Date(nowMs);
    const nextReset = new Date(nowMs + rule.windowMs);

    await db.execute(
      sql`INSERT INTO rate_limit_buckets (bucket_key, hits, window_reset_at)
          VALUES (${key}, 1, ${nextReset})
          ON DUPLICATE KEY UPDATE
            hits = IF(window_reset_at <= ${nowDate}, 1, hits + 1),
            window_reset_at = IF(window_reset_at <= ${nowDate}, ${nextReset}, window_reset_at)`,
    );

    const [rows] = (await db.execute(
      sql`SELECT hits FROM rate_limit_buckets WHERE bucket_key = ${key} LIMIT 1`,
    )) as unknown as [Array<{ hits: number | string }>, unknown];

    const hits = Number(rows?.[0]?.hits ?? 1);
    if (hits > rule.maxRequests) {
      return { allowed: false, remaining: 0 };
    }
    return { allowed: true, remaining: Math.max(0, rule.maxRequests - hits) };
  }

  async cleanupExpiredBuckets(nowMs = Date.now()): Promise<number> {
    const db = getDb();
    const [res] = (await db.execute(
      sql`DELETE FROM rate_limit_buckets WHERE window_reset_at <= ${new Date(nowMs)}`,
    )) as unknown as [{ affectedRows?: number }, unknown];
    return Number(res?.affectedRows ?? 0);
  }

  async reset(): Promise<void> {
    const db = getDb();
    await db.execute(sql`DELETE FROM rate_limit_buckets`);
  }
}

let activeStore: RateLimitStore | null = null;
let warnedMemoryInProd = false;

export function warnIfMemoryRateLimiterInProduction(): void {
  const mode = (process.env.RATE_LIMIT_STORE || '').trim().toLowerCase();
  if (process.env.NODE_ENV === 'production' && mode === 'memory' && !warnedMemoryInProd) {
    warnedMemoryInProd = true;
    console.warn(
      '[security] RATE_LIMIT_STORE=memory is active in production; use RATE_LIMIT_STORE=db for multi-instance enforcement.',
    );
  }
}

export function getRateLimitStore(): RateLimitStore {
  if (activeStore) return activeStore;
  const mode = (process.env.RATE_LIMIT_STORE || '').trim().toLowerCase();
  if (mode === 'db' || (process.env.NODE_ENV === 'production' && mode !== 'memory')) {
    activeStore = new DbRateLimitStore();
    return activeStore;
  }
  warnIfMemoryRateLimiterInProduction();
  activeStore = new InMemoryRateLimitStore();
  return activeStore;
}

export function setRateLimitStore(store: RateLimitStore | null): void {
  activeStore = store;
}

export const publicRateLimiter = {
  consume(key: string, rule: RateLimitRule) {
    return getRateLimitStore().consume(key, rule);
  },
  reset(): Promise<void> {
    return getRateLimitStore().reset();
  },
};
