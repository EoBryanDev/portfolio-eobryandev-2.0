import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/**
 * Drops "story-passages" (story section removed by EOB-361; drop is its second release, EOB-367,
 * owner decision 2026-12-03). The image in production since 2026-12-02 no longer reads or
 * cleans the table, so a rollback to it stays possible.
 *
 * `up` takes ACCESS EXCLUSIVE first, then checks the row count, so no row can be inserted
 * between the guard and the DROP. It aborts (whole transaction rolled back) if any row exists:
 * data is never lost silently. No CASCADE: an unexpected dependent object also aborts.
 *
 * `down` recreates the table exactly as 0006 created it (frozen copy of that DDL; 0006 has no
 * explicit GRANT, the ro SELECT comes from 0001's default privileges for the owner role).
 */
export const migration0007: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`LOCK TABLE "story-passages" IN ACCESS EXCLUSIVE MODE`.execute(db);
    const { rows } = await sql<{
      n: string;
    }>`SELECT count(*)::text AS n FROM "story-passages"`.execute(db);
    const count = Number(rows[0]?.n ?? '0');
    if (count > 0)
      throw new Error(
        `0007-drop-story-passages aborted: "story-passages" has ${count} row(s); empty it deliberately first`,
      );
    await sql`DROP TABLE "story-passages"`.execute(db);
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      CREATE TABLE "story-passages" (
        "slug"       text PRIMARY KEY,
        "text"       text NOT NULL,
        "sort_order" integer NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "story-passages_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
        CONSTRAINT "story-passages_text_len" CHECK (char_length("text") BETWEEN 1 AND 600),
        CONSTRAINT "story-passages_sort_order_min" CHECK ("sort_order" >= 1),
        CONSTRAINT "story-passages_sort_order_unique" UNIQUE ("sort_order") DEFERRABLE INITIALLY DEFERRED
      )`.execute(db);
  },
};
