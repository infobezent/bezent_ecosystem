import { pathToFileURL } from 'node:url';
import { and, eq, isNull, ne, or } from 'drizzle-orm';
import { closePool, getDb } from '../../../../db/connection.js';
import { candidateApplications, candidates, companies } from '../../../../db/schema.js';
import { normalizeEmail, normalizePhone } from './candidateNormalization.js';

export interface BackfillPlannedUpdate {
  candidateId: string;
  tenantId: string;
  companyId: string;
  email: string;
  normalizedEmail: string;
  normalizedPhone: string | null;
}

export interface BackfillUnresolvableRow {
  candidateId: string;
  tenantId: string;
  email: string;
  reason: string;
}

export interface BackfillDuplicatePair {
  companyId: string;
  normalizedEmail: string;
  candidateIds: string[];
}

export interface BackfillResult {
  dryRun: boolean;
  applied: boolean;
  candidatesChecked: number;
  updatedCount: number;
  plannedUpdates: BackfillPlannedUpdate[];
  unresolvable: BackfillUnresolvableRow[];
  duplicates: BackfillDuplicatePair[];
}

export async function backfillLegacyCandidates(
  options: { dryRun?: boolean } = {},
): Promise<BackfillResult> {
  const dryRun = options.dryRun ?? true;
  const db = getDb();

  const legacyRows = await db
    .select()
    .from(candidates)
    .where(
      or(
        isNull(candidates.companyId),
        isNull(candidates.normalizedEmail),
        and(ne(candidates.phone, ''), isNull(candidates.normalizedPhone)),
      ),
    );

  const plannedUpdates: BackfillPlannedUpdate[] = [];
  const unresolvable: BackfillUnresolvableRow[] = [];

  for (const cand of legacyRows) {
    let resolvedCompanyId = cand.companyId ?? null;

    if (!resolvedCompanyId) {
      const appRows = await db
        .select({ companyId: candidateApplications.companyId })
        .from(candidateApplications)
        .where(eq(candidateApplications.candidateId, cand.id));

      const distinctAppCompanies = [...new Set(appRows.map((a) => a.companyId).filter(Boolean))];
      if (distinctAppCompanies.length === 1) {
        resolvedCompanyId = distinctAppCompanies[0]!;
      } else if (distinctAppCompanies.length > 1) {
        unresolvable.push({
          candidateId: cand.id,
          tenantId: cand.tenantId,
          email: cand.email,
          reason: `Ambiguous: candidate has applications across ${distinctAppCompanies.length} companies (${distinctAppCompanies.join(', ')})`,
        });
        continue;
      } else {
        const tenantCompanies = await db
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.tenantId, cand.tenantId));

        if (tenantCompanies.length === 1) {
          resolvedCompanyId = tenantCompanies[0]!.id;
        } else {
          unresolvable.push({
            candidateId: cand.id,
            tenantId: cand.tenantId,
            email: cand.email,
            reason:
              tenantCompanies.length === 0
                ? 'No company found for tenant and no candidate_applications exist'
                : `Ambiguous: tenant has ${tenantCompanies.length} companies and candidate has no application`,
          });
          continue;
        }
      }
    }

    const normEmail = normalizeEmail(cand.email);
    const normPhone = normalizePhone(cand.phone);

    if (
      cand.companyId === resolvedCompanyId &&
      cand.normalizedEmail === normEmail &&
      cand.normalizedPhone === normPhone
    ) {
      continue;
    }

    plannedUpdates.push({
      candidateId: cand.id,
      tenantId: cand.tenantId,
      companyId: resolvedCompanyId,
      email: cand.email,
      normalizedEmail: normEmail,
      normalizedPhone: normPhone,
    });
  }

  // Check for duplicate (companyId, normalizedEmail) pairs before applying
  const batchGroups = new Map<string, string[]>();
  for (const upd of plannedUpdates) {
    const key = `${upd.companyId}::${upd.normalizedEmail}`;
    const list = batchGroups.get(key) ?? [];
    list.push(upd.candidateId);
    batchGroups.set(key, list);

    const existingConflict = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(
        and(
          eq(candidates.companyId, upd.companyId),
          eq(candidates.normalizedEmail, upd.normalizedEmail),
          ne(candidates.id, upd.candidateId),
        ),
      );
    for (const c of existingConflict) {
      if (!list.includes(c.id)) list.push(c.id);
    }
    batchGroups.set(key, list);
  }

  const duplicates: BackfillDuplicatePair[] = [];
  for (const [key, ids] of batchGroups.entries()) {
    if (ids.length > 1) {
      const [companyId, normalizedEmail] = key.split('::') as [string, string];
      duplicates.push({ companyId, normalizedEmail, candidateIds: ids });
    }
  }

  if (dryRun) {
    return {
      dryRun,
      applied: false,
      candidatesChecked: legacyRows.length,
      updatedCount: 0,
      plannedUpdates,
      unresolvable,
      duplicates,
    };
  }

  // Rows that share a (company, email) with another candidate still get their company
  // and phone; their normalized email stays empty so the unique index holds. They are
  // reported in `duplicates` for a person to merge.
  const duplicateIds = new Set(duplicates.flatMap((d) => d.candidateIds));

  let updatedCount = 0;
  await db.transaction(async (tx) => {
    for (const upd of plannedUpdates) {
      await tx
        .update(candidates)
        .set({
          companyId: upd.companyId,
          normalizedEmail: duplicateIds.has(upd.candidateId) ? null : upd.normalizedEmail,
          normalizedPhone: upd.normalizedPhone,
        })
        .where(and(eq(candidates.id, upd.candidateId), eq(candidates.tenantId, upd.tenantId)));
      updatedCount++;
    }
  });

  return {
    dryRun: false,
    applied: true,
    candidatesChecked: legacyRows.length,
    updatedCount,
    plannedUpdates,
    unresolvable,
    duplicates,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const applyFlag = process.argv.includes('--apply');
  backfillLegacyCandidates({ dryRun: !applyFlag })
    .then(async (res) => {
      console.log(JSON.stringify(res, null, 2));
      await closePool();
    })
    .catch(async (err) => {
      console.error(err);
      await closePool();
      process.exit(1);
    });
}
