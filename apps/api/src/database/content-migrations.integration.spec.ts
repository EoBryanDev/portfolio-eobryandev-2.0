import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Client, Pool } from 'pg';
import {
  ADMIN_URL,
  createTestDatabase,
  type ITestDatabase,
} from '../testing/postgres';
import { createDatabase } from './database.module';
import type { IDatabase } from './database.types';
import { MIGRATIONS, StaticMigrationProvider } from './migrations';
import { runMigrations } from './migrator/run-migrations';
import { seedData as ciSeed } from './seed/data/ci';
import { seedData as developmentSeed } from './seed/data/development';
import { seedData as productionSeed } from './seed/data/production';
import { PRODUCTION_CAREER_ENTRIES } from './seed/data/production/career-entries';
import { PRODUCTION_PROFILES } from './seed/data/production/profiles';
import { PRODUCTION_PROJECTS } from './seed/data/production/projects';
import { PRODUCTION_TECH_CATEGORIES } from './seed/data/production/tech-categories';
import { PRODUCTION_TECH_SKILLS } from './seed/data/production/tech-skills';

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

/** Owner and ACL of one table: proves a recreated table gets the same grants (ro SELECT via default privileges). */
async function ownerAndAcl(
  admin: Kysely<unknown>,
  table: string,
): Promise<string> {
  const { rows } = await sql<{ line: string }>`
    SELECT pg_get_userbyid(relowner) || ':' || coalesce(relacl::text, '') AS line
      FROM pg_class WHERE oid = ('public.' || quote_ident(${table}))::regclass`.execute(
    admin,
  );
  return rows[0]?.line ?? '';
}

describe.skipIf(!ADMIN_URL)(
  'content migrations 0002-0007 (real Postgres 17)',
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

    describe('0003-profiles (EOB-268)', () => {
      const insertSeed = async (): Promise<void> => {
        await owner
          .insertInto('profiles')
          .values(PRODUCTION_PROFILES.map((r) => ({ ...r })))
          .execute();
      };
      const row = (over: Record<string, unknown>) => ({
        ...PRODUCTION_PROFILES[0],
        ...over,
      });

      it('up/down/up restores the same constraints (seeded DB)', async () => {
        await stepDownUp('0003-profiles', ['profiles'], insertSeed);
      });

      it('accepts the production profile (portrait URL, 1600x1600) and the ro role can only read it', async () => {
        await insertSeed();
        const { rows } = await sql<{
          slug: string;
          image_url: string;
          image_width: number;
        }>`SELECT slug, image_url, image_width FROM profiles`.execute(owner);
        expect(rows).toEqual([
          {
            slug: 'main',
            image_url: PRODUCTION_PROFILES[0]?.image_url,
            image_width: 1600,
          },
        ]);
        await roCanSelect('profiles');
      });

      it('accepts a profile without image (all four NULL)', async () => {
        await owner
          .insertInto('profiles')
          .values(
            row({
              slug: 'noimg',
              image_url: null,
              image_alt: null,
              image_width: null,
              image_height: null,
            }) as never,
          )
          .execute();
      });

      it.each([
        ['profiles_slug_format', { slug: 'Main_1' }],
        ['profiles_location_len', { slug: 'x1', location: '' }],
        ['profiles_role_len', { slug: 'x2', role: '' }],
        ['profiles_image_all_or_none', { slug: 'x3', image_alt: null }],
        ['profiles_image_all_or_none', { slug: 'x4', image_width: 0 }],
        [
          'profiles_image_url_https',
          { slug: 'x5', image_url: 'http://a.test/x.webp' },
        ],
        [
          'profiles_image_url_https',
          { slug: 'x6', image_url: 'https://a.test/a b.webp' },
        ],
        ['profiles_image_alt_len', { slug: 'x7', image_alt: '' }],
      ])('CHECK %s rejects bad data', async (name, over) => {
        await expect(
          owner
            .insertInto('profiles')
            .values(row(over) as never)
            .execute(),
        ).rejects.toThrow(name);
      });
    });

    describe('0004-tech-stack (EOB-269)', () => {
      const insertSeed = async (): Promise<void> => {
        await owner
          .insertInto('tech-categories')
          .values(PRODUCTION_TECH_CATEGORIES.map((r) => ({ ...r })))
          .execute();
        await owner
          .insertInto('tech-skills')
          .values(PRODUCTION_TECH_SKILLS.map((r) => ({ ...r })))
          .execute();
      };

      it('up/down/up restores the same constraints, FK and deferrability (seeded DB)', async () => {
        await stepDownUp(
          '0004-tech-stack',
          ['tech-categories', 'tech-skills'],
          insertSeed,
        );
      });

      it('accepts 3 categories / 19 skills; ro can only read; deleting a category cascades to its skills', async () => {
        await insertSeed();
        const { rows } = await sql<{ c: string; s: string }>`
        SELECT (SELECT count(*) FROM "tech-categories")::text AS c, (SELECT count(*) FROM "tech-skills")::text AS s`.execute(
          owner,
        );
        expect(rows[0]).toEqual({ c: '3', s: '19' });
        await roCanSelect('tech-categories');
        await roCanSelect('tech-skills');
        await sql`DELETE FROM "tech-categories" WHERE slug = 'softskills'`.execute(
          owner,
        );
        const left = await sql<{
          s: string;
        }>`SELECT count(*)::text AS s FROM "tech-skills"`.execute(owner);
        expect(left.rows[0]?.s).toBe('14');
      });

      it('rejects a skill of an unknown category and a duplicate (category, name)', async () => {
        await insertSeed();
        await expect(
          owner
            .insertInto('tech-skills')
            .values({
              category_slug: 'nope',
              name: 'x',
              level: 'BASIC',
              sort_order: 1,
            })
            .execute(),
        ).rejects.toThrow(/foreign key/);
        await expect(
          owner
            .insertInto('tech-skills')
            .values({ ...PRODUCTION_TECH_SKILLS[0], sort_order: 99 } as never)
            .execute(),
        ).rejects.toThrow(/tech-skills_pk/);
      });

      it.each([
        [
          'tech-categories_icon_key_valid',
          'tech-categories',
          {
            slug: 'a1',
            title: 't',
            description: 'd',
            icon_key: 'STAR',
            sort_order: 9,
          },
        ],
        [
          'tech-categories_slug_format',
          'tech-categories',
          {
            slug: 'A_1',
            title: 't',
            description: 'd',
            icon_key: 'USERS',
            sort_order: 9,
          },
        ],
        [
          'tech-categories_sort_order_min',
          'tech-categories',
          {
            slug: 'a2',
            title: 't',
            description: 'd',
            icon_key: 'USERS',
            sort_order: 0,
          },
        ],
        [
          'tech-skills_level_valid',
          'tech-skills',
          {
            category_slug: 'fullstack',
            name: 'zz',
            level: 'EXPERT',
            sort_order: 99,
          },
        ],
        [
          'tech-skills_sort_order_min',
          'tech-skills',
          {
            category_slug: 'fullstack',
            name: 'zz',
            level: 'BASIC',
            sort_order: 0,
          },
        ],
        [
          'tech-skills_name_len',
          'tech-skills',
          {
            category_slug: 'fullstack',
            name: '',
            level: 'BASIC',
            sort_order: 99,
          },
        ],
      ])('CHECK %s rejects bad data', async (name, table, values) => {
        await insertSeed();
        await expect(
          owner
            .insertInto(table as 'tech-skills')
            .values(values as never)
            .execute(),
        ).rejects.toThrow(name);
      });

      it('sort_order uniqueness is deferred per category (skills) and global (categories)', async () => {
        await insertSeed();
        await owner.transaction().execute(async (trx) => {
          await sql`UPDATE "tech-skills" SET sort_order = 100 WHERE category_slug = 'devops' AND sort_order = 1`.execute(
            trx,
          );
          await sql`UPDATE "tech-skills" SET sort_order = 1 WHERE category_slug = 'devops' AND sort_order = 2`.execute(
            trx,
          );
          await sql`UPDATE "tech-skills" SET sort_order = 2 WHERE category_slug = 'devops' AND sort_order = 100`.execute(
            trx,
          );
        });
        await expect(
          owner.transaction().execute(async (trx) => {
            await sql`UPDATE "tech-categories" SET sort_order = 1 WHERE slug = 'devops'`.execute(
              trx,
            );
          }),
        ).rejects.toThrow(/tech-categories_sort_order_unique/);
      });
    });

    describe('0005-projects (EOB-271)', () => {
      const insertSeed = async (): Promise<void> => {
        await owner
          .insertInto('projects')
          .values(
            PRODUCTION_PROJECTS.map((r) => ({
              ...r,
              tags: [...r.tags],
            })) as never,
          )
          .execute();
      };
      const row = (over: Record<string, unknown>) => ({
        ...PRODUCTION_PROJECTS[0],
        tags: [],
        ...over,
      });

      it('up/down/up restores the same constraints (seeded DB)', async () => {
        await stepDownUp('0005-projects', ['projects'], insertSeed);
      });

      it('accepts the 5 projects (2 featured, no images, no empty-string links); ro can only read', async () => {
        await insertSeed();
        const { rows } = await sql<{
          n: string;
          f: string;
          img: string;
          empty: string;
          nulls: string;
        }>`
        SELECT count(*)::text AS n,
               count(*) FILTER (WHERE is_featured)::text AS f,
               count(image_url)::text AS img,
               count(*) FILTER (WHERE github_url = '' OR live_url = '')::text AS empty,
               count(*) FILTER (WHERE github_url IS NULL)::text AS nulls
          FROM projects`.execute(owner);
        expect(rows[0]).toEqual({
          n: '5',
          f: '2',
          img: '0',
          empty: '0',
          nulls: '1',
        });
        await roCanSelect('projects');
      });

      it.each([
        ['projects_github_url_https', { slug: 'x1', github_url: '' }],
        ['projects_live_url_https', { slug: 'x2', live_url: 'http://a.test/' }],
        [
          'projects_live_url_https',
          { slug: 'x3', live_url: 'javascript:alert(1)' },
        ],
        [
          'projects_image_all_or_none',
          { slug: 'x4', image_url: 'https://a.test/x.webp' },
        ],
        ['projects_slug_format', { slug: 'Bad Slug' }],
        ['projects_text_len', { slug: 'x5', title: '' }],
        ['projects_sort_order_min', { slug: 'x6', sort_order: 0 }],
      ])('CHECK %s rejects bad data', async (name, over) => {
        await expect(
          owner
            .insertInto('projects')
            .values(row({ sort_order: 9, ...over }) as never)
            .execute(),
        ).rejects.toThrow(name);
      });

      it('sort_order uniqueness is deferred (checked at COMMIT)', async () => {
        await insertSeed();
        await expect(
          owner.transaction().execute(async (trx) => {
            await sql`UPDATE projects SET sort_order = 1 WHERE slug = 'project-aesthetic'`.execute(
              trx,
            );
          }),
        ).rejects.toThrow(/projects_sort_order_unique/);
      });
    });

    describe('0007-drop-story-passages (EOB-367)', () => {
      const name = '0007-drop-story-passages';
      const previous = '0006-story-passages';
      const table = 'story-passages';
      const newMigrator = () =>
        new Migrator({ db: owner, provider: new StaticMigrationProvider() });
      const executed = async (): Promise<string[]> => {
        const { rows } = await sql<{
          name: string;
        }>`SELECT name FROM kysely_migration ORDER BY name`.execute(owner);
        return rows.map((r) => r.name);
      };
      const snapshot = async (): Promise<string[]> => [
        await introspect(admin, table),
        await ownerAndAcl(admin, table),
      ];

      it('a fully migrated DB has no story-passages table and 0007 recorded', async () => {
        expect(await tableExists(admin, table)).toBe(false);
        expect(await executed()).toContain(name);
      });

      it('up on an empty table drops it (seeded DB: other content untouched); down recreates it identically to 0006', async () => {
        await owner
          .insertInto('projects')
          .values(
            PRODUCTION_PROJECTS.map((r) => ({
              ...r,
              tags: [...r.tags],
            })) as never,
          )
          .execute();
        const migrator = newMigrator();
        // Reference: the table exactly as 0006 up creates it on this database.
        expect(
          (await migrator.migrateTo('0005-projects')).error,
        ).toBeUndefined();
        expect(await tableExists(admin, table)).toBe(false);
        expect((await migrator.migrateTo(previous)).error).toBeUndefined();
        const reference = await snapshot();
        expect(reference[0]).toContain('story-passages_sort_order_unique');
        expect(reference[1]).toContain('eobryandev_portifolio_ro=r/');

        expect((await migrator.migrateTo(name)).error).toBeUndefined();
        expect(await tableExists(admin, table)).toBe(false);
        expect(await executed()).toContain(name);

        expect((await migrator.migrateTo(previous)).error).toBeUndefined();
        expect(await executed()).not.toContain(name);
        expect(await snapshot()).toEqual(reference);
        await roCanSelect(table);

        // and up again on the recreated (empty) table
        expect((await migrator.migrateTo(name)).error).toBeUndefined();
        expect(await tableExists(admin, table)).toBe(false);
        const { rows } = await sql<{
          n: string;
        }>`SELECT count(*)::text AS n FROM projects`.execute(owner);
        expect(rows[0]?.n).toBe(String(PRODUCTION_PROJECTS.length));
      });

      it('aborts without dropping when the table has rows (no bookkeeping row)', async () => {
        const migrator = newMigrator();
        expect((await migrator.migrateTo(previous)).error).toBeUndefined();
        await sql`INSERT INTO "story-passages" (slug, text, sort_order) VALUES ('p-1', 't', 1)`.execute(
          owner,
        );
        const up = await migrator.migrateTo(name);
        expect(String(up.error)).toMatch(/aborted: "story-passages" has 1 row/);
        expect(await tableExists(admin, table)).toBe(true);
        const { rows } = await sql<{
          n: string;
        }>`SELECT count(*)::text AS n FROM "story-passages"`.execute(owner);
        expect(rows[0]?.n).toBe('1');
        expect(await executed()).not.toContain(name);
      });

      it('takes the lock before the guard: an uncommitted writer makes up fail on lock_timeout, never drop', async () => {
        const migrator = newMigrator();
        expect((await migrator.migrateTo(previous)).error).toBeUndefined();
        const writer = new Client({ connectionString: testDb.ownerUrl });
        await writer.connect();
        try {
          await writer.query('BEGIN');
          // Invisible to the migration's count(*), but holds ROW EXCLUSIVE on the table.
          await writer.query(
            `INSERT INTO "story-passages" (slug, text, sort_order) VALUES ('p-1', 't', 1)`,
          );
          const up = await migrator.migrateTo(name);
          expect(String(up.error)).toMatch(/lock timeout/);
          await writer.query('COMMIT');
        } finally {
          await writer.end();
        }
        expect(await tableExists(admin, table)).toBe(true);
        expect(await executed()).not.toContain(name);
        // once the writer is gone, the guard sees the committed row and aborts
        expect(String((await migrator.migrateTo(name)).error)).toMatch(
          /has 1 row/,
        );
      });
    });

    describe('seed data profiles (EOB-270..272)', () => {
      it('every profile loads fully into an empty migrated DB and has the production counts', async () => {
        for (const data of [productionSeed, developmentSeed, ciSeed]) {
          await sql`TRUNCATE "career-entries", profiles, "tech-categories", projects CASCADE`.execute(
            owner,
          );
          await owner
            .insertInto('profiles')
            .values(data.profiles.map((r) => ({ ...r })))
            .execute();
          await owner
            .insertInto('career-entries')
            .values(
              data.careerEntries.map((r) => ({
                ...r,
                highlights: [...r.highlights],
              })) as never,
            )
            .execute();
          await owner
            .insertInto('tech-categories')
            .values(data.techCategories.map((r) => ({ ...r })))
            .execute();
          await owner
            .insertInto('tech-skills')
            .values(data.techSkills.map((r) => ({ ...r })))
            .execute();
          await owner
            .insertInto('projects')
            .values(
              data.projects.map((r) => ({ ...r, tags: [...r.tags] })) as never,
            )
            .execute();
          expect([
            data.profiles.length,
            data.careerEntries.length,
            data.techCategories.length,
            data.techSkills.length,
            data.projects.length,
          ]).toEqual([1, 3, 3, 19, 5]);
        }
      });
    });
  },
);
