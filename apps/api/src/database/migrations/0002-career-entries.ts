import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Career entries (schema.md section 3). Read grant comes from the 0001 default privileges. */
export const migration0002: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      CREATE TABLE "career-entries" (
        "slug"               text PRIMARY KEY,
        "type"               text NOT NULL,
        "title"              text NOT NULL,
        "organization"       text NOT NULL,
        "location"           text NOT NULL,
        "period_label"       text NOT NULL,
        "start_date"         date NOT NULL,
        "end_date"           date,
        "description"        text NOT NULL,
        "highlights"         text[] NOT NULL DEFAULT '{}',
        "is_primary"         boolean NOT NULL DEFAULT false,
        "field_of_study"     text,
        "institution_short"  text,
        "sort_order"         integer NOT NULL,
        "created_at"         timestamptz NOT NULL DEFAULT now(),
        "updated_at"         timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "career-entries_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
        CONSTRAINT "career-entries_type_valid" CHECK ("type" IN ('WORK', 'EDUCATION')),
        CONSTRAINT "career-entries_text_len" CHECK (char_length("title") BETWEEN 1 AND 160 AND char_length("organization") BETWEEN 1 AND 160
          AND char_length("location") BETWEEN 1 AND 120 AND char_length("period_label") BETWEEN 1 AND 60 AND char_length("description") BETWEEN 1 AND 2000),
        CONSTRAINT "career-entries_month_start" CHECK (date_part('day', "start_date") = 1),
        CONSTRAINT "career-entries_month_end" CHECK ("end_date" IS NULL OR date_part('day', "end_date") = 1),
        CONSTRAINT "career-entries_dates_ordered" CHECK ("end_date" IS NULL OR "end_date" >= "start_date"),
        CONSTRAINT "career-entries_highlights_size" CHECK (cardinality("highlights") <= 20 AND array_position("highlights", NULL) IS NULL),
        CONSTRAINT "career-entries_primary_is_education" CHECK (NOT "is_primary" OR "type" = 'EDUCATION'),
        CONSTRAINT "career-entries_primary_has_summary" CHECK (NOT "is_primary" OR ("field_of_study" IS NOT NULL AND "institution_short" IS NOT NULL
          AND char_length("field_of_study") <= 120 AND char_length("institution_short") <= 120)),
        CONSTRAINT "career-entries_sort_order_min" CHECK ("sort_order" >= 1),
        CONSTRAINT "career-entries_sort_order_unique" UNIQUE ("sort_order") DEFERRABLE INITIALLY DEFERRED
      )`.execute(db);
    await sql`CREATE UNIQUE INDEX "career-entries_one_primary_education" ON "career-entries" ((true)) WHERE "is_primary"`.execute(
      db,
    );
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`DROP TABLE "career-entries"`.execute(db);
  },
};
