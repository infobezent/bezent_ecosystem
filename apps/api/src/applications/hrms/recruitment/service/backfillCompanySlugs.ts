import { pathToFileURL } from 'node:url';
import { and, eq, isNull } from 'drizzle-orm';
import { closePool, getDb } from '../../../../db/connection.js';
import { companies } from '../../../../db/schema.js';
import { isDuplicateKeyError } from './candidateNormalization.js';

export function slugifyCompanyName(raw: string): string {
  const base = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'company';
}

export async function backfillCompanySlugs(options: { dryRun?: boolean } = {}): Promise<{
  dryRun: boolean;
  checked: number;
  updated: number;
  planned: Array<{ companyId: string; slug: string }>;
}> {
  const dryRun = options.dryRun ?? true;
  const db = getDb();

  const existingRows = await db.select({ id: companies.id, slug: companies.slug }).from(companies);
  const usedSlugs = new Set(
    existingRows.map((r) => r.slug?.toLowerCase()).filter((s): s is string => Boolean(s)),
  );

  const missing = await db.select().from(companies).where(isNull(companies.slug));
  const planned: Array<{ companyId: string; slug: string }> = [];

  for (const comp of missing) {
    const base = slugifyCompanyName(comp.displayName || comp.name || comp.code);
    let candidate = base;
    let suffix = 2;
    while (usedSlugs.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix++;
    }
    usedSlugs.add(candidate);
    planned.push({ companyId: comp.id, slug: candidate });
  }

  if (dryRun || planned.length === 0) {
    return { dryRun, checked: missing.length, updated: 0, planned };
  }

  // Only fills a slug that is still empty, and skips one another process claimed
  // meanwhile, so concurrent instances running this at startup cannot collide.
  let updated = 0;
  for (const item of planned) {
    try {
      const [res] = (await db
        .update(companies)
        .set({ slug: item.slug })
        .where(and(eq(companies.id, item.companyId), isNull(companies.slug)))) as unknown as [
        { affectedRows?: number },
      ];
      updated += Number(res?.affectedRows ?? 0);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  }

  return { dryRun: false, checked: missing.length, updated, planned };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const applyFlag = process.argv.includes('--apply');
  (async () => {
    if (applyFlag) {
      const preview = await backfillCompanySlugs({ dryRun: true });
      console.info(
        `[backfillCompanySlugs] dry-run: would update ${preview.updated} of ${preview.checked} companies`,
      );
    }
    const res = await backfillCompanySlugs({ dryRun: !applyFlag });
    console.log(JSON.stringify(res, null, 2));
    await closePool();
  })().catch(async (err) => {
    console.error(err);
    await closePool();
    process.exit(1);
  });
}
