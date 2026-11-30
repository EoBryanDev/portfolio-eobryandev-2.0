import {
  type DynamicModule,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { parseDatabaseUrl } from '../env';
import { KYSELY_OWNER, KYSELY_RO, TRANSACTION_RUNNER } from './database.tokens';
import type { IDatabase } from './database.types';
import { DatabaseHealth } from './database-health';
import { summarizeDatabaseError } from './redact';
import { KyselyTransactionRunner } from './transaction-runner';

const CONNECTION_TIMEOUT_MS = 1000;
const IDLE_TIMEOUT_MS = 30_000;

export interface IPoolOptions {
  readonly max: number;
  readonly applicationName: string;
}

/** Creates a lazy pool: nothing connects until the first query, so an unreachable DB cannot crash boot. */
export function createDatabase(
  databaseUrl: string,
  options: IPoolOptions,
): Kysely<IDatabase> {
  const logger = new Logger('Database');
  const pool = new Pool({
    connectionString: databaseUrl,
    max: options.max,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    application_name: options.applicationName,
  });
  // An unhandled 'error' on an idle client would kill the process (SR-SEC-4: log redacted only).
  pool.on('error', (error: Error) => {
    const { name, code, message } = summarizeDatabaseError(error);
    logger.warn(`Idle database client error: ${name} ${code ?? ''} ${message}`);
  });
  return new Kysely<IDatabase>({ dialect: new PostgresDialect({ pool }) });
}

/** Owns the shutdown of one Kysely instance (Nest calls the hook on every provider instance). */
export class DatabaseDisposer implements OnApplicationShutdown {
  constructor(private readonly db: Kysely<IDatabase>) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}

const RO_DISPOSER = Symbol('RO_DISPOSER');
const OWNER_DISPOSER = Symbol('OWNER_DISPOSER');

@Module({})
// biome-ignore lint/complexity/noStaticOnlyClass: Nest dynamic-module pattern (forReadOnly/forOwner)
export class DatabaseModule {
  /** Runtime API: read-only credential, pool 5. The only variant AppModule imports. */
  static forReadOnly(): DynamicModule {
    return {
      module: DatabaseModule,
      // D-230-3: one pool for the whole app; content modules inject KYSELY_RO without importing this module.
      global: true,
      providers: [
        {
          provide: KYSELY_RO,
          useFactory: (): Kysely<IDatabase> =>
            createDatabase(parseDatabaseUrl(process.env), {
              max: 5,
              applicationName: 'portfolio-api',
            }),
        },
        {
          provide: RO_DISPOSER,
          useFactory: (db: Kysely<IDatabase>): DatabaseDisposer =>
            new DatabaseDisposer(db),
          inject: [KYSELY_RO],
        },
        { provide: TRANSACTION_RUNNER, useClass: KyselyTransactionRunner },
        DatabaseHealth,
      ],
      exports: [KYSELY_RO, TRANSACTION_RUNNER, DatabaseHealth],
    };
  }

  /** Migrator only: owner credential, pool 2. */
  static forOwner(): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: KYSELY_OWNER,
          useFactory: (): Kysely<IDatabase> =>
            createDatabase(parseDatabaseUrl(process.env), {
              max: 2,
              applicationName: 'portfolio-api-migrate',
            }),
        },
        {
          provide: OWNER_DISPOSER,
          useFactory: (db: Kysely<IDatabase>): DatabaseDisposer =>
            new DatabaseDisposer(db),
          inject: [KYSELY_OWNER],
        },
      ],
      exports: [KYSELY_OWNER],
    };
  }
}
