import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Story passages (schema.md section 3); empty in production until OQ-2. */
export const migration0006: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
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

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`DROP TABLE "story-passages"`.execute(db);
  },
};
