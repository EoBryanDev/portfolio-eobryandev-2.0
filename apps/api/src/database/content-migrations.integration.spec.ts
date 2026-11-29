import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';
import {
  ADMIN_URL,
  createTestDatabase,
  type ITestDatabase,
} from '../testing/postgres';
import { createDatabase } from './database.module';
import type { IDatabase } from './database.types';
import { MIGRATIONS, StaticMigrationProvider } from './migrations';
import { runMigrations } from './migrator/run-migrations';
import { PRODUCTION_CAREER_ENTRIES } from './seed/data/production/career-entries';

/** Schema introspection of one table (NFR-M5): columns, constraints (deferrability), indexes. */
async function introspect(
  admin: Kysely<unknown>,
  table: string,
): Promise<string> {
  const { rows } = await sql<{ line: string }>`
    SELECT 'col:' || column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '') AS line
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table}
    UNION ALL
    SELECT 'con:' || conname || ':' || contype::text || ':' || condeferrable::text || ':' || condeferred::text || ':' || pg_get_constraintdef(oid)
      FROM pg_constraint WHERE conrelid = ('public.' || quote_ident(${table}))::regclass
    UNION ALL
    SELECT 'idx:' || indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = ${table}
    ORDER BY 1`.execute(admin);
  return rows.map((r) => r.line).join('\n');
}

async function tableExists(
  admin: Kysely<unknown>,
  table: string,
): Promise<boolean> {
  const { rows } = await sql<{ t: string | null }>`
    SELECT to_regclass('public.' || quote_ident(${table}))::text AS t`.execute(
    admin,
  );
  return rows[0]?.t !== null;
}

describe.skipIf(!ADMIN_URL)(
  'content migrations 0002-0006 (real Postgres 17)',
  () => {
    let testDb: ITestDatabase;
    let owner: Kysely<IDatabase>;
    let admin: Kysely<unknown>;

    beforeEach(async () => {
      testDb = await createTestDatabase(ADMIN_URL as string);
      owner = createDatabase(testDb.ownerUrl, {
        max: 2,
        applicationName: 'itest-owner',
      });
      admin = new Kysely<unknown>({
        dialect: new PostgresDialect({
          pool: new Pool({ connectionString: testDb.adminUrl, max: 2 }),
        }),
      });
      await runMigrations(owner, 'up');
    });

    afterEach(async () => {
      await owner.destroy();
      await admin.destroy();
      await testDb.drop();
    });

    /**
     * down of `name` (and of every later migration) drops its tables, a re-up to `name` restores an
     * identical schema (names, deferrability, partial index predicate). `seed` runs on the fully migrated DB.
     */
    async function stepDownUp(
      name: string,
      tables: readonly string[],
      seed?: () => Promise<void>,
    ): Promise<void> {
      if (seed) await seed();
      const before = await Promise.all(tables.map((t) => introspect(admin, t)));
      for (const t of tables) expect(await tableExists(admin, t)).toBe(true);
      const names = Object.keys(MIGRATIONS).sort();
      const previous = names[names.indexOf(name) - 1] as string;
      const migrator = new Migrator({
        db: owner,
        provider: new StaticMigrationProvider(),
      });
      const down = await migrator.migrateTo(previous);
      expect(down.error).toBeUndefined();
      for (const t of tables) expect(await tableExists(admin, t)).toBe(false);
      const up = await migrator.migrateTo(name);
      expect(up.error).toBeUndefined();
      const after = await Promise.all(tables.map((t) => introspect(admin, t)));
      expect(after).toEqual(before);
      const { rows } = await sql<{ n: string }>`
      SELECT count(*)::text AS n FROM ${sql.id(tables[0] as string)}`.execute(
        owner,
      );
      expect(rows[0]?.n).toBe('0'); // a re-up gives an empty table (seed fills it)
    }

    async function roCanSelect(table: string): Promise<void> {
      const ro = createDatabase(testDb.roUrl, {
        max: 1,
        applicationName: 'itest-ro',
      });
      try {
        await sql`SELECT count(*) FROM ${sql.id(table)}`.execute(ro);
        await expect(
          sql`DELETE FROM ${sql.id(table)}`.execute(ro),
        ).rejects.toThrow(/permission denied|read-only transaction/);
      } finally {
        await ro.destroy();
      }
    }

    // task blocks are appended below
    describe('0002-career-entries (EOB-270)', () => {
      const insertSeed = async (): Promise<void> => {
        await owner
          .insertInto('career-entries')
          .values(
            PRODUCTION_CAREER_ENTRIES.map((r) => ({
              ...r,
              highlights: [...r.highlights],
            })) as never,
          )
          .execute();
      };
      const row = (over: Record<string, unknown>) => ({
        ...PRODUCTION_CAREER_ENTRIES[0],
        highlights: [],
        ...over,
      });

      it('up/down/up restores the same constraints, deferrability and partial index (seeded DB)', async () => {
        await stepDownUp('0002-career-entries', ['career-entries'], insertSeed);
      });

      it('accepts the production seed rows and the ro role can only read them', async () => {
        await insertSeed();
        const { rows } = await sql<{ n: string; p: string }>`
        SELECT count(*)::text AS n, count(*) FILTER (WHERE is_primary)::text AS p FROM "career-entries"`.execute(
          owner,
        );
        expect(rows[0]).toEqual({ n: '3', p: '1' });
        await roCanSelect('career-entries');
      });

      it('allows only one primary education (partial unique index) and primary must be EDUCATION with summary', async () => {
        await insertSeed();
        await expect(
          owner
            .insertInto('career-entries')
            .values(
              row({
                slug: 'edu-two',
                type: 'EDUCATION',
                is_primary: true,
                field_of_study: 'x',
                institution_short: 'y',
                sort_order: 9,
              }) as never,
            )
            .execute(),
        ).rejects.toThrow(/career-entries_one_primary_education/);
        await expect(
          owner
            .insertInto('career-entries')
            .values(
              row({
                slug: 'work-p',
                is_primary: true,
                field_of_study: 'x',
                institution_short: 'y',
                sort_order: 9,
              }) as never,
            )
            .execute(),
        ).rejects.toThrow(/career-entries_primary_is_education/);
        await expect(
          owner
            .insertInto('career-entries')
            .values(
              row({
                slug: 'edu-nosummary',
                type: 'EDUCATION',
                is_primary: true,
                sort_order: 9,
              }) as never,
            )
            .execute(),
        ).rejects.toThrow(/career-entries_(primary_has_summary|one_primary)/);
      });

      it.each([
        ['career-entries_slug_format', { slug: 'Bad Slug', sort_order: 9 }],
        [
          'career-entries_type_valid',
          { slug: 'x1', type: 'OTHER', sort_order: 9 },
        ],
        [
          'career-entries_month_start',
          { slug: 'x2', start_date: '2022-12-15', sort_order: 9 },
        ],
        [
          'career-entries_month_end',
          { slug: 'x3', end_date: '2023-01-15', sort_order: 9 },
        ],
        [
          'career-entries_dates_ordered',
          { slug: 'x4', end_date: '2020-01-01', sort_order: 9 },
        ],
        ['career-entries_sort_order_min', { slug: 'x5', sort_order: 0 }],
        ['career-entries_text_len', { slug: 'x6', title: '', sort_order: 9 }],
      ])('CHECK %s rejects bad data', async (name, over) => {
        await expect(
          owner
            .insertInto('career-entries')
            .values(row(over) as never)
            .execute(),
        ).rejects.toThrow(name);
      });

      it('sort_order uniqueness is deferred: a swap in one transaction commits, a duplicate fails at COMMIT', async () => {
        await insertSeed();
        await owner.transaction().execute(async (trx) => {
          await sql`UPDATE "career-entries" SET sort_order = 4 WHERE slug = 'role-senior'`.execute(
            trx,
          );
          await sql`UPDATE "career-entries" SET sort_order = 1 WHERE slug = 'edu-eng'`.execute(
            trx,
          );
          await sql`UPDATE "career-entries" SET sort_order = 2 WHERE slug = 'role-senior'`.execute(
            trx,
          );
        });
        await expect(
          owner.transaction().execute(async (trx) => {
            // statement succeeds (deferred); the violation surfaces only at COMMIT
            await sql`UPDATE "career-entries" SET sort_order = 3 WHERE slug = 'edu-eng'`.execute(
              trx,
            );
          }),
        ).rejects.toThrow(/career-entries_sort_order_unique/);
        const { rows } = await sql<{ n: string }>`
        SELECT count(*)::text AS n FROM "career-entries" WHERE sort_order = 3`.execute(
          owner,
        );
        expect(rows[0]?.n).toBe('1');
      });
    });
  },
);
