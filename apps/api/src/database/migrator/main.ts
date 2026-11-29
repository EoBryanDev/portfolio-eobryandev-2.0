import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Kysely } from 'kysely';
import { parseEnv } from '../../env';
import { JsonLogger } from '../../observability/json-logger';
import { KYSELY_OWNER } from '../database.tokens';
import type { IDatabase } from '../database.types';
import { describeDatabaseTarget, summarizeDatabaseError } from '../redact';
import { parseAssetsBaseUrl, parseSeedProfile } from '../seed/config';
import { loadSeedData } from '../seed/load-seed-data';
import { runSeed, SeedValidationError } from '../seed/run-seed';
import { MigratorModule } from './migrator.module';
import { runMigrations } from './run-migrations';

/**
 * Migrator Job entrypoint: `node dist/database/migrator/main.js [--down]`.
 * Migrations (EOB-217) first, then the seed (EOB-254; `SEED_PROFILE` and `ASSETS_BASE_URL` required).
 * `--down` is only for CI tests. Exit code 0 on success, 1 on any failure.
 */
async function main(): Promise<void> {
  const env = parseEnv();
  const direction = process.argv.includes('--down') ? 'down' : 'up';
  // Fail fast, before touching the database; messages never echo the values.
  const seedConfig =
    direction === 'up'
      ? {
          profile: parseSeedProfile(process.env.SEED_PROFILE),
          assetsBaseUrl: parseAssetsBaseUrl(process.env.ASSETS_BASE_URL),
        }
      : undefined;
  const logger = new JsonLogger('portfolio-api-migrate', env.logLevel);
  const app = await NestFactory.createApplicationContext(MigratorModule, {
    logger,
  });
  try {
    const db = app.get<Kysely<IDatabase>>(KYSELY_OWNER);
    logger.log(
      `Migrating ${direction} on ${describeDatabaseTarget(process.env.DATABASE_URL ?? '')}`,
      'Migrator',
    );
    const { applied } = await runMigrations(db, direction);
    logger.log(
      `Migrations ${direction}: ${applied.join(', ') || 'none'}`,
      'Migrator',
    );
    if (seedConfig) {
      const data = await loadSeedData(seedConfig.profile);
      const counts = await runSeed(db, data, seedConfig);
      for (const c of counts) {
        logger.log(
          `Seed ${c.table}: inserted=${c.inserted} updated=${c.updated} deleted=${c.deleted}`,
          'Migrator',
        );
      }
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof SeedValidationError) {
    console.error(
      `Seed failed:\n${error.violations.map((v) => `${v.table}/${v.key}/${v.field}: ${v.rule}`).join('\n')}`,
    );
    process.exit(1);
  }
  const { name, code, message } = summarizeDatabaseError(error);
  console.error(`Migrator failed: ${name} ${code ?? ''} ${message}`);
  process.exit(1);
});
