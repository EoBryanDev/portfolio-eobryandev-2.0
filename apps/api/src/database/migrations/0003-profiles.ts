import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Profiles (schema.md section 3). Singleton by convention (slug main). */
export const migration0003: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      CREATE TABLE "profiles" (
        "slug"         text PRIMARY KEY,
        "location"     text NOT NULL,
        "role"         text NOT NULL,
        "image_url"    text,
        "image_alt"    text,
        "image_width"  integer,
        "image_height" integer,
        "created_at"   timestamptz NOT NULL DEFAULT now(),
        "updated_at"   timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "profiles_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
        CONSTRAINT "profiles_location_len" CHECK (char_length("location") BETWEEN 1 AND 120),
        CONSTRAINT "profiles_role_len" CHECK (char_length("role") BETWEEN 1 AND 120),
        CONSTRAINT "profiles_image_all_or_none" CHECK (
          ("image_url" IS NULL AND "image_alt" IS NULL AND "image_width" IS NULL AND "image_height" IS NULL)
          OR ("image_url" IS NOT NULL AND "image_alt" IS NOT NULL AND "image_width" > 0 AND "image_height" > 0)),
        CONSTRAINT "profiles_image_url_https" CHECK ("image_url" IS NULL OR ("image_url" ~ '^https://[^[:space:]]+$' AND char_length("image_url") <= 1024)),
        CONSTRAINT "profiles_image_alt_len" CHECK ("image_alt" IS NULL OR char_length("image_alt") BETWEEN 1 AND 200)
      )`.execute(db);
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`DROP TABLE "profiles"`.execute(db);
  },
};
