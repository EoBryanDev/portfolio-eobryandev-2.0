import { type Kysely, sql } from 'kysely';
import { type MigrationProvider, Migrator } from 'kysely/migration';
import type { IDatabase } from '../database.types';
import { StaticMigrationProvider } from '../migrations';

export type TMigrationDirection = 'up' | 'down';

export interface IMigrationRun {
  readonly applied: readonly string[];
}

function createMigrator(
  db: Kysely<IDatabase>,
  provider: MigrationProvider,
): Migrator {
  return new Migrator({ db, provider });
}

/**
 * Kysely's `migrateToLatest` runs every pending migration in ONE transaction. The
 * design requires one transaction per migration (own bookkeeping row, own
 * `lock_timeout`), so this steps with `migrateUp` / `migrateDown`, each call being
 * its own transaction. Any failure throws.
 */
export async function runMigrations(
  db: Kysely<IDatabase>,
  direction: TMigrationDirection = 'up',
  provider: MigrationProvider = new StaticMigrationProvider(),
): Promise<IMigrationRun> {
  const migrator = createMigrator(db, provider);
  const applied: string[] = [];
  for (;;) {
    const pending =
      direction === 'up'
        ? (await migrator.getMigrations()).some(
            (m) => m.executedAt === undefined,
          )
        : (await migrator.getMigrations()).some(
            (m) => m.executedAt !== undefined,
          );
    if (!pending) return { applied };
    const { error, results } =
      direction === 'up'
        ? await migrator.migrateUp()
        : await migrator.migrateDown();
    for (const result of results ?? []) {
      if (result.status === 'Error')
        throw error ?? new Error(result.migrationName);
      applied.push(result.migrationName);
    }
    if (error) throw error;
  }
}

/** Convenience for tests and diagnostics. */
export async function appliedMigrationNames(
  db: Kysely<IDatabase>,
): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    SELECT name FROM kysely_migration ORDER BY name`.execute(db);
  return rows.map((row) => row.name);
}
