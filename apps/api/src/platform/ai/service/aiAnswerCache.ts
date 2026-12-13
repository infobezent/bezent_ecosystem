import { createHash } from 'node:crypto';
import type { AiCallerScope, AiChatResponse } from '../types/ai.types.js';

/** Answers depend only on the catalog (changes on deploy) and the caller's access. */
const DEFAULT_TTL_MS = 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 500;

interface CacheEntry {
  value: AiChatResponse;
  expiresAt: number;
}

export interface AiAnswerCacheKeyParts {
  tenantId: string;
  companyId: string;
  model: string;
  scope: AiCallerScope;
  /** The question exactly as the model saw it (masked), case and punctuation folded. */
  question: string;
}

/**
 * Process-local, size-bounded cache of Gemini answers for the BEZENT AI
 * Assistant (ADR-022). It is not a data store: it holds derived replies for
 * at most an hour, is empty after a restart, and never holds records.
 *
 * Keys are hashes partitioned by tenant, company, model and the caller's exact
 * permission and workspace set, so a reply (and its shortcuts) is only reused
 * for a caller who would have been offered the same actions.
 */
export class AiAnswerCache {
  private readonly entries = new Map<string, CacheEntry>();

  constructor(
    private readonly ttlMs: number = DEFAULT_TTL_MS,
    private readonly maxEntries: number = DEFAULT_MAX_ENTRIES,
    private readonly now: () => number = Date.now,
  ) {}

  static key({ tenantId, companyId, model, scope, question }: AiAnswerCacheKeyParts): string {
    const workspaces = [...new Set(scope.workspaces)].sort();
    const permissions = [...new Set(scope.permissions)].sort();
    return createHash('sha256')
      .update(JSON.stringify([tenantId, companyId, model, workspaces, permissions, question]))
      .digest('hex');
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): AiChatResponse | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Re-insert so the Map's insertion order tracks recent use (LRU eviction).
    this.entries.delete(key);
    this.entries.set(key, entry);
    return copy(entry.value);
  }

  set(key: string, value: AiChatResponse): void {
    this.entries.delete(key);
    this.entries.set(key, { value: copy(value), expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }
}

function copy(value: AiChatResponse): AiChatResponse {
  return { ...value, suggestedActions: value.suggestedActions.map((a) => ({ ...a })) };
}
