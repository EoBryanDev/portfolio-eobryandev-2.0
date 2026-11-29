import { type Kysely, sql } from 'kysely';
import type { IDatabase } from '../database.types';
import { SEEDERS, type TSeedTrx } from './seeders';
import type {
  ISeedContext,
  ISeedData,
  ITableCounts,
  IViolation,
} from './types';

/** Fixed advisory-lock key of the seed (concurrent runs serialise on it). */
export const SEED_LOCK_KEY = '7221254001';

export class SeedValidationError extends Error {
  constructor(readonly violations: readonly IViolation[]) {
    super(
      `Seed validation failed (${violations.length}):\n${formatViolations(violations)}`,
    );
    this.name = 'SeedValidationError';
  }
}

export function formatViolations(violations: readonly IViolation[]): string {
  return violations
    .map((v) => `${v.table}/${v.key}/${v.field}: ${v.rule}`)
    .join('\n');
}

/** Phase 1: validates every row of every seeder before anything is written. Values are never echoed. */
export function validateSeed(data: ISeedData, ctx: ISeedContext): IViolation[] {
  const violations: IViolation[] = [];
  if (data.profile !== ctx.profile) {
    violations.push({
      table: '*',
      key: '*',
      field: 'profile',
      rule: 'data-profile-mismatch',
    });
  }
  for (const seeder of SEEDERS) violations.push(...seeder.validate(data, ctx));
  return violations;
}

export interface ISeedRunOptions {
  /** Test hook: runs inside the transaction right after the lock is held. */
  readonly afterLock?: (trx: TSeedTrx) => Promise<void>;
}

/**
 * Phase 2: one READ COMMITTED transaction. `lock_timeout` 120s while waiting for the
 * advisory lock, then 5s for statements; commit checks the deferred `sort_order`
 * uniqueness. Any error rolls back everything (Kysely rolls back on throw).
 */
export async function runSeed(
  db: Kysely<IDatabase>,
  data: ISeedData,
  ctx: ISeedContext,
  options: ISeedRunOptions = {},
): Promise<ITableCounts[]> {
  const violations = validateSeed(data, ctx);
  if (violations.length > 0) throw new SeedValidationError(violations);

  return db
    .transaction()
    .setIsolationLevel('read committed')
    .execute(async (trx) => {
      const t = trx as unknown as TSeedTrx;
      await sql`SET LOCAL synchronous_commit = on`.execute(t);
      await sql`SET LOCAL lock_timeout = '120s'`.execute(t);
      await sql`SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY}::bigint)`.execute(
        t,
      );
      await sql`SET LOCAL lock_timeout = '5s'`.execute(t);
      await options.afterLock?.(t);
      const counts: ITableCounts[] = [];
      for (const seeder of SEEDERS) await seeder.clearFlags(t, data);
      for (const seeder of SEEDERS) {
        const { inserted, updated } = await seeder.upsert(t, data);
        counts.push({ table: seeder.table, inserted, updated, deleted: 0 });
      }
      // Deletes in reverse order so dependants go first.
      for (const [index, seeder] of [...SEEDERS].reverse().entries()) {
        const deleted = await seeder.deleteStale(t, data);
        const target = counts[SEEDERS.length - 1 - index];
        if (target) counts[SEEDERS.length - 1 - index] = { ...target, deleted };
      }
      return counts;
    });
}
