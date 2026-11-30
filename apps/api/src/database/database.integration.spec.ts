import { Kysely, PostgresDialect, sql } from 'kysely';
import type { Migration } from 'kysely/migration';
import { Pool } from 'pg';
import {
  ADMIN_URL,
  createTestDatabase,
  type ITestDatabase,
  OWNER_ROLE,
  RO_ROLE,
} from '../testing/postgres';
import { createDatabase } from './database.module';
import type { IDatabase } from './database.types';
import { DatabaseHealth } from './database-health';
import { EXPECTED_MIGRATION } from './expected-migration';
import { MIGRATIONS } from './migrations';
import {
  appliedMigrationNames,
  runMigrations,
} from './migrator/run-migrations';
import { KyselyTransactionRunner } from './transaction-runner';

function plain(url: string): Kysely<unknown> {
  return new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString: url, max: 2 }),
    }),
  });
}

async function privilegeSnapshot(admin: Kysely<unknown>): Promise<string> {
  const { rows } = await sql<{ line: string }>`
    SELECT 'db:' || coalesce(datacl::text, 'null') AS line FROM pg_database WHERE datname = current_database()
    UNION ALL SELECT 'schema:' || coalesce(nspacl::text, 'null') FROM pg_namespace WHERE nspname = 'public'
    UNION ALL SELECT 'defacl:' || coalesce(defaclacl::text, 'null') FROM pg_default_acl
    ORDER BY 1`.execute(admin);
  return rows.map((r) => r.line).join('\n');
}

describe.skipIf(!ADMIN_URL)('database layer (real Postgres 17)', () => {
  let testDb: ITestDatabase;
  let owner: Kysely<IDatabase>;
  let admin: Kysely<unknown>;

  beforeEach(async () => {
    testDb = await createTestDatabase(ADMIN_URL as string);
    owner = createDatabase(testDb.ownerUrl, {
      max: 2,
      applicationName: 'itest-owner',
    });
    admin = plain(testDb.adminUrl);
  });

  afterEach(async () => {
    await owner.destroy();
    await admin.destroy();
    await testDb.drop();
  });

  it('runs up, down, up with identical privileges and bookkeeping', async () => {
    const all = Object.keys(MIGRATIONS).sort();
    const first = await runMigrations(owner, 'up');
    expect(first.applied).toEqual(all);
    expect(all.at(-1)).toBe(EXPECTED_MIGRATION);
    const afterUp = await privilegeSnapshot(admin);

    const down = await runMigrations(owner, 'down');
    expect(down.applied).toEqual([...all].reverse());
    expect(await appliedMigrationNames(owner)).toEqual([]);

    await runMigrations(owner, 'up');
    expect(await appliedMigrationNames(owner)).toEqual(all);
    expect(await privilegeSnapshot(admin)).toBe(afterUp);
    expect((await runMigrations(owner, 'up')).applied).toEqual([]);
  });

  it('grants the read-only role SELECT only and revokes PUBLIC (SR-DB-2/4/6)', async () => {
    await runMigrations(owner, 'up');
    const ro = createDatabase(testDb.roUrl, {
      max: 1,
      applicationName: 'itest-ro',
    });
    try {
      await sql`CREATE TABLE later_table (id int)`.execute(owner);
      await sql`INSERT INTO later_table VALUES (1)`.execute(owner);

      // default privileges: tables created after 0001 are readable with no extra grant
      const read = await sql<{
        id: number;
      }>`SELECT id FROM later_table`.execute(ro);
      expect(read.rows).toEqual([{ id: 1 }]);
      await sql`SELECT name FROM kysely_migration`.execute(ro);

      for (const statement of [
        sql`INSERT INTO later_table VALUES (2)`,
        sql`UPDATE later_table SET id = 3`,
        sql`DELETE FROM later_table`,
        sql`TRUNCATE later_table`,
        sql`CREATE TABLE evil (id int)`,
        sql`CREATE TEMP TABLE evil (id int)`,
      ]) {
        await expect(statement.execute(ro)).rejects.toThrow(
          /permission denied|read-only transaction/,
        );
      }
      const flags = await sql<{
        default_transaction_read_only: string;
      }>`SHOW default_transaction_read_only`.execute(ro);
      expect(flags.rows[0]?.default_transaction_read_only).toBe('on');

      const { rows } = await sql<{ connect: boolean; temp: boolean }>`
        SELECT has_database_privilege('public', current_database(), 'CONNECT') AS connect,
               has_database_privilege('public', current_database(), 'TEMPORARY') AS temp`.execute(
        admin,
      );
      expect(rows[0]).toEqual({ connect: false, temp: false });
    } finally {
      await ro.destroy();
    }
  });

  it('FAILS when the read-only role is missing (D-221-5) and leaves nothing behind', async () => {
    const adminClient = plain(ADMIN_URL as string);
    await sql
      .raw(`ALTER ROLE ${RO_ROLE} RENAME TO ${RO_ROLE}_gone`)
      .execute(adminClient);
    try {
      await expect(runMigrations(owner, 'up')).rejects.toThrow(
        'ro role eobryandev_portifolio_ro missing',
      );
      expect(await appliedMigrationNames(owner)).toEqual([]);
    } finally {
      await sql
        .raw(`ALTER ROLE ${RO_ROLE}_gone RENAME TO ${RO_ROLE}`)
        .execute(adminClient);
      await adminClient.destroy();
    }
  });

  it('runs each migration in its own transaction (a failing second one keeps the first)', async () => {
    const ok: Migration = {
      up: async (db) => void (await sql`CREATE TABLE a (id int)`.execute(db)),
      down: async () => undefined,
    };
    const bad: Migration = {
      up: async (db) => {
        await sql`CREATE TABLE b (id int)`.execute(db);
        await sql`SELECT 1/0`.execute(db);
      },
      down: async () => undefined,
    };
    const provider = {
      getMigrations: async () => ({ '0001-a': ok, '0002-b': bad }),
    };

    await expect(runMigrations(owner, 'up', provider)).rejects.toThrow();

    expect(await appliedMigrationNames(owner)).toEqual(['0001-a']);
    const { rows } = await sql<{ n: string }>`
      SELECT count(*)::text AS n FROM information_schema.tables WHERE table_name IN ('a','b')`.execute(
      admin,
    );
    expect(rows[0]?.n).toBe('1');
  });

  it('/readyz check: false before the migration, true after, false when unreachable', async () => {
    const ro = createDatabase(testDb.roUrl, {
      max: 5,
      applicationName: 'itest-ro',
    });
    try {
      const health = new DatabaseHealth(ro);
      expect(await health.check()).toBe(false); // no kysely_migration table yet
      await runMigrations(owner, 'up');
      expect(await health.check()).toBe(true);
    } finally {
      await ro.destroy();
    }
    const dead = createDatabase('postgres://x:y@127.0.0.1:1/z', {
      max: 1,
      applicationName: 'itest-dead',
    });
    try {
      expect(await new DatabaseHealth(dead).check()).toBe(false);
    } finally {
      await dead.destroy();
    }
  });

  it('pool config: RO pool 5 refuses to wait beyond ~1 s when exhausted', async () => {
    await runMigrations(owner, 'up');
    const ro = createDatabase(testDb.roUrl, {
      max: 5,
      applicationName: 'itest-pool',
    });
    try {
      const hold = (): Promise<unknown> => sql`SELECT pg_sleep(2)`.execute(ro);
      const held = Array.from({ length: 5 }, hold);
      await new Promise((r) => setTimeout(r, 200));
      const started = Date.now();
      await expect(sql`SELECT 1`.execute(ro)).rejects.toThrow(/timeout/i);
      expect(Date.now() - started).toBeLessThan(1600);
      await Promise.all(held);
      const { rows } = await sql<{ n: string }>`
        SELECT count(*)::text AS n FROM pg_stat_activity WHERE application_name = 'itest-pool'`.execute(
        admin,
      );
      expect(Number(rows[0]?.n)).toBeLessThanOrEqual(5);
    } finally {
      await ro.destroy();
    }
  });

  it('readSnapshot is REPEATABLE READ, READ ONLY and sets local timeouts', async () => {
    await runMigrations(owner, 'up');
    const ro = createDatabase(testDb.roUrl, {
      max: 2,
      applicationName: 'itest-ro',
    });
    try {
      const runner = new KyselyTransactionRunner(ro);
      const seen = await runner.readSnapshot(async (trx) => {
        const { rows } = await sql<{
          iso: string;
          ro: string;
          st: string;
          idle: string;
        }>`
          SELECT current_setting('transaction_isolation') AS iso,
                 current_setting('transaction_read_only') AS ro,
                 current_setting('statement_timeout') AS st,
                 current_setting('idle_in_transaction_session_timeout') AS idle`.execute(
          trx,
        );
        return rows[0];
      });
      expect(seen).toEqual({
        iso: 'repeatable read',
        ro: 'on',
        st: '5s',
        idle: '10s',
      });

      // SET LOCAL must not leak to the next user of the pooled connection
      const after = await sql<{
        st: string;
      }>`SELECT current_setting('idle_in_transaction_session_timeout') AS st`.execute(
        ro,
      );
      expect(after.rows[0]?.st).toBe('0'); // server default: the SET LOCAL did not leak
    } finally {
      await ro.destroy();
    }
  });

  it('readSnapshot gives one snapshot across two reads while another session commits', async () => {
    await runMigrations(owner, 'up');
    await sql`CREATE TABLE snap (v int)`.execute(owner);
    await sql`INSERT INTO snap VALUES (1)`.execute(owner);
    const ro = createDatabase(testDb.roUrl, {
      max: 2,
      applicationName: 'itest-ro',
    });
    try {
      const runner = new KyselyTransactionRunner(ro);
      const [a, b] = await runner.readSnapshot(async (trx) => {
        const first = await sql<{ v: number }>`SELECT v FROM snap`.execute(trx);
        await sql`UPDATE snap SET v = 2`.execute(owner);
        const second = await sql<{ v: number }>`SELECT v FROM snap`.execute(
          trx,
        );
        return [first.rows[0]?.v, second.rows[0]?.v];
      });
      expect([a, b]).toEqual([1, 1]);
    } finally {
      await ro.destroy();
    }
  });

  it('destroy ends the pool gracefully (no leftover backends)', async () => {
    const ro = createDatabase(testDb.roUrl, {
      max: 2,
      applicationName: 'itest-destroy',
    });
    await sql`SELECT 1`.execute(ro).catch(() => undefined);
    await ro.destroy();
    const { rows } = await sql<{ n: string }>`
      SELECT count(*)::text AS n FROM pg_stat_activity WHERE application_name = 'itest-destroy'`.execute(
      admin,
    );
    expect(rows[0]?.n).toBe('0');
    expect(OWNER_ROLE).toBeTruthy();
  });
});
