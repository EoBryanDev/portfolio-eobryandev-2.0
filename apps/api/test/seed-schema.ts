/**
 * Test-only copy of docs/data/schema.md section 3 (the DBA's migrations 0002-0006 are not on
 * this branch yet). EOB-266 replaces it by the real migrations.
 */
export const SEED_SCHEMA_DDL = `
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
);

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
);
CREATE UNIQUE INDEX "career-entries_one_primary_education" ON "career-entries" ((true)) WHERE "is_primary";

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
);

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
);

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
);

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
);
`;
