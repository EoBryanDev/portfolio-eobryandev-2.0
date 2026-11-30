import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

/** Tech categories and skills (schema.md section 3); skills cascade with their category. */
export const migration0004: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      CREATE TABLE "tech-categories" (
        "slug"        text PRIMARY KEY,
        "title"       text NOT NULL,
        "description" text NOT NULL,
        "icon_key"    text NOT NULL,
        "sort_order"  integer NOT NULL,
        "created_at"  timestamptz NOT NULL DEFAULT now(),
        "updated_at"  timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "tech-categories_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
        CONSTRAINT "tech-categories_text_len" CHECK (char_length("title") BETWEEN 1 AND 80 AND char_length("description") BETWEEN 1 AND 400),
        CONSTRAINT "tech-categories_icon_key_valid" CHECK ("icon_key" IN ('LAYERS', 'TERMINAL', 'USERS')),
        CONSTRAINT "tech-categories_sort_order_min" CHECK ("sort_order" >= 1),
        CONSTRAINT "tech-categories_sort_order_unique" UNIQUE ("sort_order") DEFERRABLE INITIALLY DEFERRED
      )`.execute(db);
    await sql`
      CREATE TABLE "tech-skills" (
        "category_slug" text NOT NULL REFERENCES "tech-categories" ("slug") ON UPDATE RESTRICT ON DELETE CASCADE,
        "name"          text NOT NULL,
        "level"         text NOT NULL,
        "sort_order"    integer NOT NULL,
        "created_at"    timestamptz NOT NULL DEFAULT now(),
        "updated_at"    timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "tech-skills_pk" PRIMARY KEY ("category_slug", "name"),
        CONSTRAINT "tech-skills_name_len" CHECK (char_length("name") BETWEEN 1 AND 80),
        CONSTRAINT "tech-skills_level_valid" CHECK ("level" IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')),
        CONSTRAINT "tech-skills_sort_order_min" CHECK ("sort_order" >= 1),
        CONSTRAINT "tech-skills_sort_order_unique" UNIQUE ("category_slug", "sort_order") DEFERRABLE INITIALLY DEFERRED
      )`.execute(db);
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`DROP TABLE "tech-skills"`.execute(db);
    await sql`DROP TABLE "tech-categories"`.execute(db);
  },
};
