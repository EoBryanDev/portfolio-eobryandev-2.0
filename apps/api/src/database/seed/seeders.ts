import { sql, type Transaction } from 'kysely';
import type {
  ISeedCareerEntryRow,
  ISeedContext,
  ISeedData,
  ISeedProfileRow,
  ISeedProjectRow,
  ISeedStoryPassageRow,
  ISeedTechCategoryRow,
  ISeedTechSkillRow,
  IViolation,
} from './types';
import {
  checkDuplicateKeys,
  checkImage,
  integerRule,
  linkRule,
  listRule,
  MAX_STORY_PASSAGES,
  monthRule,
  nullableTextRule,
  safeKey,
  slugRule,
  sortOrderRule,
  textRule,
  ViolationCollector,
} from './validate';

/** Loosely typed transaction: table and column names come from constants in this folder only. */
export type TSeedTrx = Transaction<Record<string, Record<string, unknown>>>;

export interface ISeeder {
  readonly table: string;
  validate(data: ISeedData, ctx: ISeedContext): IViolation[];
  /** Clears flags that a partial unique index would otherwise reject (before the upsert). */
  clearFlags(trx: TSeedTrx, data: ISeedData): Promise<void>;
  upsert(
    trx: TSeedTrx,
    data: ISeedData,
  ): Promise<{ inserted: number; updated: number }>;
  deleteStale(trx: TSeedTrx, data: ISeedData): Promise<number>;
}

interface ISeederSpec<TRow extends object> {
  readonly table: string;
  readonly keyColumns: readonly (keyof TRow & string)[];
  readonly valueColumns: readonly (keyof TRow & string)[];
  rows(data: ISeedData): readonly TRow[];
  validate(
    rows: readonly TRow[],
    out: ViolationCollector,
    ctx: ISeedContext,
    data: ISeedData,
  ): void;
  clearFlags?(trx: TSeedTrx, rows: readonly TRow[]): Promise<void>;
}

function defineSeeder<TRow extends object>(spec: ISeederSpec<TRow>): ISeeder {
  return {
    table: spec.table,
    validate(data, ctx) {
      const out = new ViolationCollector(spec.table);
      spec.validate(spec.rows(data), out, ctx, data);
      return out.violations;
    },
    async clearFlags(trx, data) {
      await spec.clearFlags?.(trx, spec.rows(data));
    },
    async upsert(trx, data) {
      const rows = spec.rows(data);
      if (rows.length === 0) return { inserted: 0, updated: 0 };
      const table = spec.table;
      const changed = sql<boolean>`(${sql.join(
        spec.valueColumns.map((c) => sql.ref(`${table}.${c}`)),
      )}) IS DISTINCT FROM (${sql.join(
        spec.valueColumns.map((c) => sql.ref(`excluded.${c}`)),
      )})`;
      const set: Record<string, unknown> = {};
      for (const c of spec.valueColumns) set[c] = sql.ref(`excluded.${c}`);
      set.updated_at = sql`now()`;
      const result = await trx
        .insertInto(table)
        .values(rows as unknown as Record<string, unknown>[])
        .onConflict((oc) =>
          oc
            .columns(spec.keyColumns)
            .doUpdateSet(set as Record<string, never>)
            .where(changed as never),
        )
        .returning(sql<boolean>`(xmax = 0)`.as('inserted'))
        .execute();
      const inserted = result.filter((r) => r.inserted === true).length;
      return { inserted, updated: result.length - inserted };
    },
    async deleteStale(trx, data) {
      const rows = spec.rows(data) as readonly Record<string, unknown>[];
      const aliases = spec.keyColumns.map((_, i) => sql.id(`k${i}`));
      const arrays = spec.keyColumns.map(
        (c) => sql`${rows.map((r) => String(r[c]))}::text[]`,
      );
      const matches = spec.keyColumns.map(
        (c, i) => sql`s.${aliases[i]} = t.${sql.id(c)}::text`,
      );
      const result = await sql`DELETE FROM ${sql.table(spec.table)} AS t
        WHERE NOT EXISTS (
          SELECT 1 FROM unnest(${sql.join(arrays)}) AS s(${sql.join(aliases)})
          WHERE ${sql.join(matches, sql` AND `)})`.execute(trx);
      return Number(result.numAffectedRows ?? 0);
    },
  };
}

function keyed<TRow extends { slug: string }>(
  rows: readonly TRow[],
  out: ViolationCollector,
  ctx: ISeedContext,
  check: (row: TRow, key: string) => void,
): void {
  checkDuplicateKeys(
    out,
    rows.map((r, i) => safeKey(r.slug, i)),
  );
  rows.forEach((row, index) => {
    const key = safeKey(row.slug, index);
    out.check(key, 'slug', slugRule(row.slug, ctx));
    check(row, key);
  });
}

const profiles = defineSeeder<ISeedProfileRow>({
  table: 'profiles',
  keyColumns: ['slug'],
  valueColumns: [
    'location',
    'role',
    'image_url',
    'image_alt',
    'image_width',
    'image_height',
  ],
  rows: (d) => d.profiles,
  validate(rows, out, ctx) {
    keyed(rows, out, ctx, (r, k) => {
      out.check(k, 'location', textRule(r.location, 1, 120));
      out.check(k, 'role', textRule(r.role, 1, 120));
      checkImage(out, k, r, ctx);
    });
  },
});

const careerEntries = defineSeeder<ISeedCareerEntryRow>({
  table: 'career-entries',
  keyColumns: ['slug'],
  valueColumns: [
    'type',
    'title',
    'organization',
    'location',
    'period_label',
    'start_date',
    'end_date',
    'description',
    'highlights',
    'is_primary',
    'field_of_study',
    'institution_short',
    'sort_order',
  ],
  rows: (d) => d.careerEntries,
  validate(rows, out, ctx) {
    out.check('*', 'sort_order', sortOrderRule(rows.map((r) => r.sort_order)));
    out.check(
      '*',
      'is_primary',
      rows.filter((r) => r.is_primary === true).length > 1
        ? 'at-most-one-primary'
        : undefined,
    );
    keyed(rows, out, ctx, (r, k) => {
      out.check(
        k,
        'type',
        r.type === 'WORK' || r.type === 'EDUCATION' ? undefined : 'enum',
      );
      out.check(k, 'title', textRule(r.title, 1, 160));
      out.check(k, 'organization', textRule(r.organization, 1, 160));
      out.check(k, 'location', textRule(r.location, 1, 120));
      out.check(k, 'period_label', textRule(r.period_label, 1, 60));
      out.check(k, 'description', textRule(r.description, 1, 2000));
      out.check(k, 'highlights', listRule(r.highlights, 20, 500));
      out.check(k, 'start_date', monthRule(r.start_date));
      out.check(
        k,
        'end_date',
        r.end_date === null ? undefined : monthRule(r.end_date),
      );
      if (
        r.end_date !== null &&
        !monthRule(r.start_date) &&
        !monthRule(r.end_date)
      ) {
        out.check(
          k,
          'end_date',
          r.end_date >= r.start_date ? undefined : 'start-after-end',
        );
      }
      out.check(k, 'field_of_study', nullableTextRule(r.field_of_study, 120));
      out.check(
        k,
        'institution_short',
        nullableTextRule(r.institution_short, 120),
      );
      out.check(k, 'sort_order', integerRule(r.sort_order, 1));
      if (r.is_primary === true) {
        out.check(
          k,
          'type',
          r.type === 'EDUCATION' ? undefined : 'primary-must-be-education',
        );
        out.check(
          k,
          'field_of_study',
          r.field_of_study && r.institution_short
            ? undefined
            : 'primary-needs-summary',
        );
      }
    });
  },
  async clearFlags(trx, rows) {
    const primary = rows.find((r) => r.is_primary === true)?.slug ?? null;
    await sql`UPDATE ${sql.table('career-entries')} SET is_primary = false
      WHERE is_primary AND (${primary}::text IS NULL OR slug <> ${primary}::text)`.execute(
      trx,
    );
  },
});

const techCategories = defineSeeder<ISeedTechCategoryRow>({
  table: 'tech-categories',
  keyColumns: ['slug'],
  valueColumns: ['title', 'description', 'icon_key', 'sort_order'],
  rows: (d) => d.techCategories,
  validate(rows, out, ctx) {
    out.check('*', 'sort_order', sortOrderRule(rows.map((r) => r.sort_order)));
    keyed(rows, out, ctx, (r, k) => {
      out.check(k, 'title', textRule(r.title, 1, 80));
      out.check(k, 'description', textRule(r.description, 1, 400));
      out.check(
        k,
        'icon_key',
        ['LAYERS', 'TERMINAL', 'USERS'].includes(r.icon_key)
          ? undefined
          : 'enum',
      );
      out.check(k, 'sort_order', integerRule(r.sort_order, 1));
    });
  },
});

const techSkills = defineSeeder<ISeedTechSkillRow>({
  table: 'tech-skills',
  keyColumns: ['category_slug', 'name'],
  valueColumns: ['level', 'sort_order'],
  rows: (d) => d.techSkills,
  validate(rows, out, ctx, data) {
    const categories = new Set(data.techCategories.map((c) => c.slug));
    const perCategory = new Map<string, number[]>();
    const seen = new Set<string>();
    rows.forEach((r, index) => {
      const k = `${safeKey(r.category_slug, index)}/#${index + 1}`;
      out.check(k, 'category_slug', slugRule(r.category_slug, ctx));
      out.check(
        k,
        'category_slug',
        categories.has(r.category_slug) ? undefined : 'unknown-category',
      );
      out.check(k, 'name', textRule(r.name, 1, 80));
      out.check(
        k,
        'level',
        ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(r.level)
          ? undefined
          : 'enum',
      );
      const pair = `${r.category_slug}\u0000${r.name}`;
      out.check(k, 'name', seen.has(pair) ? 'duplicate-key' : undefined);
      seen.add(pair);
      const list = perCategory.get(r.category_slug) ?? [];
      list.push(r.sort_order);
      perCategory.set(r.category_slug, list);
    });
    for (const [category, orders] of perCategory) {
      out.check(safeKey(category, 0), 'sort_order', sortOrderRule(orders));
    }
  },
});

const projects = defineSeeder<ISeedProjectRow>({
  table: 'projects',
  keyColumns: ['slug'],
  valueColumns: [
    'title',
    'description',
    'tags',
    'github_url',
    'live_url',
    'is_featured',
    'image_url',
    'image_alt',
    'image_width',
    'image_height',
    'sort_order',
  ],
  rows: (d) => d.projects,
  validate(rows, out, ctx) {
    out.check('*', 'sort_order', sortOrderRule(rows.map((r) => r.sort_order)));
    keyed(rows, out, ctx, (r, k) => {
      out.check(k, 'title', textRule(r.title, 1, 120));
      out.check(k, 'description', textRule(r.description, 1, 2000));
      out.check(k, 'tags', listRule(r.tags, 20, 60));
      out.check(k, 'github_url', linkRule(r.github_url));
      out.check(k, 'live_url', linkRule(r.live_url));
      out.check(k, 'sort_order', integerRule(r.sort_order, 1));
      checkImage(out, k, r, ctx);
    });
  },
});

const storyPassages = defineSeeder<ISeedStoryPassageRow>({
  table: 'story-passages',
  keyColumns: ['slug'],
  valueColumns: ['text', 'sort_order'],
  rows: (d) => d.storyPassages,
  validate(rows, out, ctx) {
    out.check(
      '*',
      'count',
      rows.length > MAX_STORY_PASSAGES
        ? `max-${MAX_STORY_PASSAGES}`
        : undefined,
    );
    out.check('*', 'sort_order', sortOrderRule(rows.map((r) => r.sort_order)));
    keyed(rows, out, ctx, (r, k) => {
      out.check(k, 'text', textRule(r.text, 1, 600));
      out.check(k, 'sort_order', integerRule(r.sort_order, 1));
    });
  },
});

/** Fixed order (FK `tech-skills -> tech-categories`): career, profiles, categories, skills, projects, passages. */
export const SEEDERS: readonly ISeeder[] = [
  careerEntries,
  profiles,
  techCategories,
  techSkills,
  projects,
  storyPassages,
];
