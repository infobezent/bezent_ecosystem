import type { AuthenticatedUser } from '../../auth/types/auth.types.js';

/**
 * By default any member of the owning tenant may read a stored file. An application that keeps
 * private files (such as medical certificates) registers a narrower rule for its own folder here,
 * so the platform does not depend on application code.
 */
export interface MediaAccessRule {
  /** Folder under `tenants/<tenantId>/`, in lower case with a trailing slash. */
  folder: string;
  canRead(user: AuthenticatedUser, tenantId: string, key: string): Promise<boolean>;
}

const rules = new Map<string, MediaAccessRule>();

export function registerMediaAccessRule(rule: MediaAccessRule): void {
  rules.set(rule.folder, rule);
}

export function findMediaAccessRule(key: string): MediaAccessRule | null {
  const inTenant = /^tenants\/[^/]+\/(.+)$/.exec(key)?.[1]?.toLowerCase() ?? '';
  return [...rules.values()].find((rule) => inTenant.startsWith(rule.folder)) ?? null;
}

/**
 * Only one spelling of a path is served: the file system would resolve `a//b`, `a/./b` or `a./b`
 * to the same file, which would slip past a folder rule.
 */
export function isCanonicalMediaKey(key: string): boolean {
  return (
    !key.includes('\\') &&
    !key.includes(':') &&
    key.split('/').every((part) => part !== '' && !/[. ]$/.test(part))
  );
}
