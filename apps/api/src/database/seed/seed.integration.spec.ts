import { type Kysely, sql } from 'kysely';
import { CTX, makeSeedData, must } from '../../../test/seed-fixtures';
import {
  ADMIN_URL,
  createTestDatabase,
  type ITestDatabase,
} from '../../testing/postgres';
import { createDatabase } from '../database.module';
import type { IDatabase } from '../database.types';
import { runMigrations } from '../migrator/run-migrations';
import { seedData as ciSeed } from './data/ci';
import { seedData as developmentSeed } from './data/development';
import { seedData as productionSeed } from './data/production';
import { runSeed, SEED_LOCK_KEY, SeedValidationError } from './run-seed';
import type { ISeedData, TSeedProfile } from './types';

const TABLES = [
  'career-entries',
  'profiles',
  'tech-categories',
  'tech-skills',
  'projects',
  'story-passages',
] as const;

async function dump(db: Kysely<IDatabase>): Promise<string> {
  const parts: string[] = [];
  for (const table of TABLES) {
    const { rows } = await sql<{ r: string }>`
      SELECT t::text AS r FROM ${sql.table(table)} t ORDER BY 1`.execute(db);
    parts.push(`${table}\n${rows.map((r) => r.r).join('\n')}`);
  }
  return parts.join('\n');
}

describe.skipIf(!ADMIN_URL)('seed runner (real Postgres 17)', () => {
  let testDb: ITestDatabase;
  let db: Kysely<IDatabase>;

  beforeEach(async () => {
    testDb = await createTestDatabase(ADMIN_URL as string);
    db = createDatabase(testDb.ownerUrl, {
      max: 4,
      applicationName: 'itest-seed',
    });
    await runMigrations(db, 'up'); // the real migrations 0001-0006
  });

  afterEach(async () => {
    await db.destroy();
    await testDb.drop();
  });

  it('inserts everything, then a second run changes nothing', async () => {
    const first = await runSeed(db, makeSeedData(), CTX);
    expect(first.reduce((n, c) => n + c.inserted, 0)).toBe(12);
    const before = await dump(db);

    const second = await runSeed(db, makeSeedData(), CTX);
    expect(second.every((c) => c.inserted + c.updated + c.deleted === 0)).toBe(
      true,
    );
    expect(await dump(db)).toBe(before);
  });

  it('updates only changed rows and deletes rows removed from the seed', async () => {
    await runSeed(db, makeSeedData(), CTX);
    const data = makeSeedData();
    const changed = { ...data.projects[0], title: 'A2' };
    const next = {
      ...data,
      projects: [changed, data.projects[1]],
      storyPassages: [data.storyPassages[0]],
      techSkills: data.techSkills.slice(0, 2),
      techCategories: [data.techCategories[0]],
    } as typeof data;
    const counts = await runSeed(db, next, CTX);
    const by = Object.fromEntries(counts.map((c) => [c.table, c]));
    expect(by.projects).toMatchObject({ inserted: 0, updated: 1, deleted: 0 });
    expect(by['story-passages']).toMatchObject({ deleted: 1 });
    expect(by['tech-categories']).toMatchObject({ deleted: 1 });
    const { rows } = await sql<{ slug: string }>`
      SELECT slug FROM "story-passages"`.execute(db);
    expect(rows).toEqual([{ slug: 'p-one' }]);
    const skills = await sql`SELECT 1 FROM "tech-skills"`.execute(db);
    expect(skills.rows).toHaveLength(2);
  });

  it('moves the primary flag without hitting the partial unique index', async () => {
    await runSeed(db, makeSeedData(), CTX);
    const data = makeSeedData();
    must(data.careerEntries[0]).type = 'EDUCATION';
    must(data.careerEntries[0]).is_primary = true;
    must(data.careerEntries[0]).field_of_study = 'X';
    must(data.careerEntries[0]).institution_short = 'Y';
    must(data.careerEntries[1]).is_primary = false;
    await runSeed(db, data, CTX);
    const { rows } = await sql<{ slug: string }>`
      SELECT slug FROM "career-entries" WHERE is_primary`.execute(db);
    expect(rows).toEqual([{ slug: 'job-a' }]);
  });

  it('rolls back everything when a statement fails mid-transaction', async () => {
    await runSeed(db, makeSeedData(), CTX);
    const before = await dump(db);
    await expect(
      runSeed(db, makeSeedData(), CTX, {
        afterLock: async (trx) => {
          await sql`UPDATE projects SET title = 'zzz' WHERE slug = 'project-b'`.execute(
            trx,
          );
          await sql`INSERT INTO projects (slug, title, description, sort_order) VALUES ('Bad Slug', 't', 'd', 9)`.execute(
            trx,
          );
        },
      }),
    ).rejects.toThrow();
    expect(await dump(db)).toBe(before);
  });

  it('bad data fails in phase 1 and leaves a byte-identical dump', async () => {
    await runSeed(db, makeSeedData(), CTX);
    const before = await dump(db);
    const data = makeSeedData();
    must(data.projects[0]).title = 'new <script>';
    must(data.projects[1]).live_url = 'javascript:alert(1)';
    await expect(runSeed(db, data, CTX)).rejects.toBeInstanceOf(
      SeedValidationError,
    );
    expect(await dump(db)).toBe(before);
  });

  it('serialises two concurrent seeds on the advisory lock', async () => {
    await runSeed(db, makeSeedData(), CTX);
    const before = await dump(db);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let firstHoldsLock: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      firstHoldsLock = resolve;
    });

    const first = runSeed(db, makeSeedData(), CTX, {
      afterLock: async () => {
        firstHoldsLock();
        await gate;
      },
    });
    await held;
    const second = runSeed(db, makeSeedData(), CTX);

    // The second run must be observed waiting on the advisory lock.
    let waiting = false;
    for (let i = 0; i < 50 && !waiting; i++) {
      const { rows } = await sql<{ n: string }>`
        SELECT count(*)::text AS n FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted`.execute(db);
      waiting = rows[0]?.n === '1';
      if (!waiting) await new Promise((r) => setTimeout(r, 100));
    }
    expect(waiting).toBe(true);
    release();
    await first;
    const counts = await second;
    expect(counts.every((c) => c.inserted + c.updated + c.deleted === 0)).toBe(
      true,
    );
    expect(await dump(db)).toBe(before);
    expect(SEED_LOCK_KEY).toBe('7221254001');
  });

  const PROFILES: readonly [TSeedProfile, ISeedData][] = [
    ['production', productionSeed],
    ['development', developmentSeed],
    ['ci', ciSeed],
  ];

  it.each(PROFILES)(
    'real %s data: seeds, then a second run changes nothing (updated_at untouched)',
    async (profile, data) => {
      const ctx = { profile, assetsBaseUrl: CTX.assetsBaseUrl };
      const first = await runSeed(db, data, ctx);
      expect(first.reduce((n, c) => n + c.inserted, 0)).toBeGreaterThan(0);
      const before = await dump(db); // t::text includes created_at / updated_at
      const second = await runSeed(db, data, ctx);
      expect(
        second.every((c) => c.inserted + c.updated + c.deleted === 0),
      ).toBe(true);
      expect(await dump(db)).toBe(before);
    },
  );

  it('switching from the ci profile to production deletes the stale dev- passages', async () => {
    await runSeed(db, ciSeed, {
      profile: 'ci',
      assetsBaseUrl: CTX.assetsBaseUrl,
    });
    const n = async () =>
      (
        await sql<{
          n: string;
        }>`SELECT count(*)::text AS n FROM "story-passages"`.execute(db)
      ).rows[0]?.n;
    expect(Number(await n())).toBeGreaterThan(0);
    await runSeed(db, productionSeed, {
      profile: 'production',
      assetsBaseUrl: CTX.assetsBaseUrl,
    });
    expect(await n()).toBe('0');
  });

  describe('bad-data matrix: nothing written, no value echoed', () => {
    const SECRET = 'ZZSECRETVALUE';
    const cases: [
      string,
      (d: ReturnType<typeof makeSeedData>) => void,
      TSeedProfile?,
    ][] = [
      [
        'foreign image host',
        (d) => {
          must(d.profiles[0]).image_url =
            `https://evil.example.com/${SECRET}/n/x/b/eobryandev/o/profile/main.0123abcd.webp`;
        },
      ],
      [
        'wrong prefix',
        (d) => {
          must(d.profiles[0]).image_url =
            `${CTX.assetsBaseUrl.replace('portfolio-eobryandev-2.0', 'other')}profile/main.0123abcd.webp`;
        },
      ],
      [
        '.. in key',
        (d) => {
          must(d.profiles[0]).image_url =
            `${CTX.assetsBaseUrl}profile/../${SECRET}.0123abcd.webp`;
        },
      ],
      [
        '% in key',
        (d) => {
          must(d.profiles[0]).image_url =
            `${CTX.assetsBaseUrl}profile/%2e%2e${SECRET}.0123abcd.webp`;
        },
      ],
      [
        'query in key',
        (d) => {
          must(d.profiles[0]).image_url =
            `${CTX.assetsBaseUrl}profile/main.0123abcd.webp?${SECRET}=1`;
        },
      ],
      [
        'http link',
        (d) => {
          must(d.projects[0]).live_url = `http://example.com/${SECRET}`;
        },
      ],
      [
        'credentials in URL',
        (d) => {
          must(d.projects[0]).github_url =
            `https://user:${SECRET}@github.com/x/a`;
        },
      ],
      [
        'HTML-like text',
        (d) => {
          must(d.projects[0]).title = `<script>${SECRET}`;
        },
      ],
      [
        'control character',
        (d) => {
          must(d.projects[0]).description = `a\u0007${SECRET}`;
        },
      ],
      [
        'format character (Cf)',
        (d) => {
          must(d.projects[0]).title = `a\u200b${SECRET}`;
        },
      ],
      [
        'more than 20 passages',
        (d) => {
          (d as { storyPassages: unknown }).storyPassages = Array.from(
            { length: 21 },
            (_, i) => ({
              slug: `p-${i + 1}`,
              text: `${SECRET} ${i}`,
              sort_order: i + 1,
            }),
          );
        },
      ],
      [
        'dev- slug in production',
        (d) => {
          (d as { profile: TSeedProfile }).profile = 'production';
          must(d.storyPassages[0]).slug = 'dev-one';
        },
        'production',
      ],
    ];
    it.each(cases)('%s', async (_name, mutate, profile) => {
      const data = makeSeedData();
      mutate(data);
      const empty = await dump(db);
      let error: unknown;
      try {
        await runSeed(db, data, { ...CTX, profile: profile ?? 'ci' });
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(SeedValidationError);
      const out = `${(error as Error).message}\n${(error as SeedValidationError).violations.map((v) => JSON.stringify(v)).join('\n')}`;
      expect(out).not.toContain(SECRET);
      expect(out).not.toContain('evil.example');
      expect(await dump(db)).toBe(empty);
      for (const t of TABLES) {
        const { rows } = await sql<{
          n: string;
        }>`SELECT count(*)::text AS n FROM ${sql.table(t)}`.execute(db);
        expect(rows[0]?.n).toBe('0');
      }
    });
  });
});
