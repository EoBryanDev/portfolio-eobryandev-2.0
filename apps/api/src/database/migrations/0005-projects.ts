import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Projects (schema.md section 3). */
export const migration0005: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      CREATE TABLE "projects" (
        "slug"         text PRIMARY KEY,
        "title"        text NOT NULL,
        "description"  text NOT NULL,
        "tags"         text[] NOT NULL DEFAULT '{}',
        "github_url"   text,
        "live_url"     text,
        "is_featured"  boolean NOT NULL DEFAULT false,
        "image_url"    text,
        "image_alt"    text,
        "image_width"  integer,
        "image_height" integer,
        "sort_order"   integer NOT NULL,
        "created_at"   timestamptz NOT NULL DEFAULT now(),
        "updated_at"   timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "projects_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
        CONSTRAINT "projects_text_len" CHECK (char_length("title") BETWEEN 1 AND 120 AND char_length("description") BETWEEN 1 AND 2000),
        CONSTRAINT "projects_tags_size" CHECK (cardinality("tags") <= 20 AND array_position("tags", NULL) IS NULL),
        CONSTRAINT "projects_github_url_https" CHECK ("github_url" IS NULL OR "github_url" ~ '^https://[^[:space:]]+$'),
        CONSTRAINT "projects_live_url_https" CHECK ("live_url" IS NULL OR "live_url" ~ '^https://[^[:space:]]+$'),
        CONSTRAINT "projects_image_all_or_none" CHECK (
          ("image_url" IS NULL AND "image_alt" IS NULL AND "image_width" IS NULL AND "image_height" IS NULL)
          OR ("image_url" IS NOT NULL AND "image_alt" IS NOT NULL AND "image_width" > 0 AND "image_height" > 0)),
        CONSTRAINT "projects_image_url_https" CHECK ("image_url" IS NULL OR ("image_url" ~ '^https://[^[:space:]]+$' AND char_length("image_url") <= 1024)),
        CONSTRAINT "projects_image_alt_len" CHECK ("image_alt" IS NULL OR char_length("image_alt") BETWEEN 1 AND 200),
        CONSTRAINT "projects_sort_order_min" CHECK ("sort_order" >= 1),
        CONSTRAINT "projects_sort_order_unique" UNIQUE ("sort_order") DEFERRABLE INITIALLY DEFERRED
      )`.execute(db);
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`DROP TABLE "projects"`.execute(db);
  },
};
