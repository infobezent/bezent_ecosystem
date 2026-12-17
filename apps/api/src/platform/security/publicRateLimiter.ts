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

const BUCKET_CLEANUP_BATCH = 5000;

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

  /** Deletes expired buckets in bounded batches so a large backlog never holds long locks. */
  async cleanupExpiredBuckets(nowMs = Date.now()): Promise<number> {
    const db = getDb();
    const cutoff = new Date(nowMs);
    let total = 0;
    for (;;) {
      const [res] = (await db.execute(
        sql`DELETE FROM rate_limit_buckets WHERE window_reset_at <= ${cutoff} LIMIT ${sql.raw(String(BUCKET_CLEANUP_BATCH))}`,
      )) as unknown as [{ affectedRows?: number }, unknown];
      const deleted = Number(res?.affectedRows ?? 0);
      total += deleted;
      if (deleted < BUCKET_CLEANUP_BATCH) return total;
    }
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

/**
 * Claims a one-time key (for example "this reminder was sent") in the bucket table,
 * shared by every API instance. Returns true only for the first claimant until the
 * key expires; expired keys are removed by the bucket cleanup.
 */
export async function claimOnce(key: string, ttlMs: number, nowMs = Date.now()): Promise<boolean> {
  const db = getDb();
  const bucketKey = key.slice(0, 255);
  // An expired claim no longer counts.
  await db.execute(
    sql`DELETE FROM rate_limit_buckets WHERE bucket_key = ${bucketKey} AND window_reset_at <= ${new Date(nowMs)}`,
  );
  // INSERT IGNORE reports 0 affected rows when the key is already held.
  const [res] = (await db.execute(
    sql`INSERT IGNORE INTO rate_limit_buckets (bucket_key, hits, window_reset_at)
        VALUES (${bucketKey}, 1, ${new Date(nowMs + ttlMs)})`,
  )) as unknown as [{ affectedRows?: number }, unknown];
  return Number(res?.affectedRows ?? 0) === 1;
}

let bucketCleanupTimer: NodeJS.Timeout | null = null;

/**
 * Periodically removes expired rate-limit buckets. Only the DB store persists
 * buckets; with the in-memory store this is a no-op.
 */
export function startRateLimitBucketCleanup(intervalMs = 15 * 60 * 1000): void {
  if (bucketCleanupTimer) return;
  bucketCleanupTimer = setInterval(() => {
    const store = getRateLimitStore();
    if (store instanceof DbRateLimitStore) {
      void store.cleanupExpiredBuckets().catch((err) => {
        console.warn(
          '[security] rate-limit bucket cleanup failed:',
          err instanceof Error ? err.message : String(err),
        );
      });
    }
  }, intervalMs);
  bucketCleanupTimer.unref();
}

export function stopRateLimitBucketCleanup(): void {
  if (bucketCleanupTimer) {
    clearInterval(bucketCleanupTimer);
    bucketCleanupTimer = null;
  }
}

export const publicRateLimiter = {
  consume(key: string, rule: RateLimitRule) {
    return getRateLimitStore().consume(key, rule);
  },
  reset(): Promise<void> {
    return getRateLimitStore().reset();
  },
};
