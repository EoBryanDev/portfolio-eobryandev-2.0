import type { AddressInfo } from 'node:net';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Kysely } from 'kysely';
import { configureApp } from '../configure-app';
import { createDatabase, DatabaseModule } from '../database/database.module';
import type { IDatabase } from '../database/database.types';
import { runMigrations } from '../database/migrator/run-migrations';
import { loadSeedData } from '../database/seed/load-seed-data';
import { runSeed } from '../database/seed/run-seed';
import type { ISeedData, TSeedProfile } from '../database/seed/types';
import { ADMIN_URL, createTestDatabase, type ITestDatabase } from './postgres';

const SEED_ASSETS_BASE_URL =
  'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';
/** Nothing listens on port 1: connects are refused immediately (unreachable-DB variant). */
const UNREACHABLE_URL = 'postgres://nobody:nobody@127.0.0.1:1/none';

export interface IStartContentAppOptions {
  /** Content modules under test (each imports nothing; the read-only database module is global). */
  readonly modules: readonly Type<unknown>[];
  /** Seed profile applied as owner. Ignored when `unreachable` is true. */
  readonly seed?: TSeedProfile;
  /** App as the read-only role pointed at a closed port; no database is created. */
  readonly unreachable?: boolean;
}

export interface IContentApp {
  readonly app: INestApplication;
  readonly base: string;
  /** Owner connection of the test database, to change the seed between requests. */
  readonly owner: Kysely<IDatabase> | undefined;
  /** Re-runs the seed as owner (idempotent upsert) with data you may have altered. */
  reseed(data: ISeedData): Promise<void>;
  close(): Promise<void>;
}

/**
 * Integration harness (D-230-6): creates a test database, migrates and seeds it as owner,
 * then boots the production `configureApp` chain with the content modules connected as the
 * read-only role. Needs `INTEGRATION_ADMIN_URL` (or `DATABASE_URL`), like the other integration specs.
 */
export async function startContentApp(
  options: IStartContentAppOptions,
): Promise<IContentApp> {
  let testDb: ITestDatabase | undefined;
  let owner: Kysely<IDatabase> | undefined;
  let databaseUrl = UNREACHABLE_URL;

  if (!options.unreachable) {
    if (!ADMIN_URL) {
      throw new Error('INTEGRATION_ADMIN_URL (or DATABASE_URL) is required');
    }
    testDb = await createTestDatabase(ADMIN_URL);
    owner = createDatabase(testDb.ownerUrl, {
      max: 2,
      applicationName: 'itest-content-owner',
    });
    await runMigrations(owner, 'up');
    const profile = options.seed ?? 'production';
    await runSeed(owner, await loadSeedData(profile), {
      profile,
      assetsBaseUrl: SEED_ASSETS_BASE_URL,
    });
    databaseUrl = testDb.roUrl;
  }

  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  let app: INestApplication;
  try {
    const moduleRef = await Test.createTestingModule({
      imports: [DatabaseModule.forReadOnly(), ...options.modules],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
  } finally {
    // The pool factory already read the URL during compile().
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
  const { port } = app.getHttpServer().address() as AddressInfo;

  return {
    app,
    base: `http://127.0.0.1:${port}`,
    owner,
    async reseed(data: ISeedData): Promise<void> {
      if (!owner) throw new Error('reseed needs a database');
      await runSeed(owner, data, {
        profile: data.profile,
        assetsBaseUrl: SEED_ASSETS_BASE_URL,
      });
    },
    async close(): Promise<void> {
      await app.close();
      await owner?.destroy();
      await testDb?.drop();
    },
  };
}
