import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Kysely } from 'kysely';
import { parseEnv } from '../../env';
import { JsonLogger } from '../../observability/json-logger';
import { KYSELY_OWNER } from '../database.tokens';
import type { IDatabase } from '../database.types';
import { describeDatabaseTarget, summarizeDatabaseError } from '../redact';
import { MigratorModule } from './migrator.module';
import { runMigrations } from './run-migrations';

/**
 * Migrator Job entrypoint: `node dist/database/migrator/main.js [--down]`.
 * Migrations (EOB-217) first; the seed runner (EOB-254) is added after them.
 * `--down` is only for CI tests. Exit code 0 on success, 1 on any failure.
 */
async function main(): Promise<void> {
  const env = parseEnv();
  const logger = new JsonLogger('portfolio-api-migrate', env.logLevel);
  const app = await NestFactory.createApplicationContext(MigratorModule, {
    logger,
  });
  try {
    const db = app.get<Kysely<IDatabase>>(KYSELY_OWNER);
    const direction = process.argv.includes('--down') ? 'down' : 'up';
    logger.log(
      `Migrating ${direction} on ${describeDatabaseTarget(process.env.DATABASE_URL ?? '')}`,
      'Migrator',
    );
    const { applied } = await runMigrations(db, direction);
    logger.log(
      `Migrations ${direction}: ${applied.join(', ') || 'none'}`,
      'Migrator',
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  const { name, code, message } = summarizeDatabaseError(error);
  console.error(`Migrator failed: ${name} ${code ?? ''} ${message}`);
  process.exit(1);
});
