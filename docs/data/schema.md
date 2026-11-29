# Data model - Dynamic portfolio via API

Epic P-EOB-5. Owner: DBA. Status: draft for the planning gate. Inputs: docs/scope/dynamic-portfolio-api.md, docs/api/openapi.yaml, docs/architecture/{overview,nfr}.md, ADR 0002, 0003, 0005 (open), 0007, 0009, docs/rules/coding.md, and the content hardcoded in `src/components/*.tsx`.

The data layer is **Kysely + `pg`** (ADR 0005, accepted). This document is a logical model plus a physical PostgreSQL 17 schema as plain DDL. Kysely has no schema DSL to generate from, so no schema files and no migrations exist yet: the foundation story writes them as `src/database/migrations/NNNN-<slug>.migration.ts` (each exporting `up` and `down`, DDL embedded via `sql` templates or the schema builder) and the table types in `src/database/database.types.ts`; together they must reproduce this DDL exactly. The DDL below was executed on an empty `postgres:17` container (throwaway, local) and its constraints were exercised with positive and negative inserts.

## 1. Conventions

- Database `eobryandev-portifolio` on CNPG `pg-main` (ns `databases`, Postgres 17), schema `public`. Encoding UTF-8.
- Table names: kebab-case plural (docs/rules/coding.md), therefore always double-quoted in SQL. Column names: snake_case (the Kysely table types in `database.types.ts` mirror the snake_case names; mapping to camelCase entity properties happens in the repository adapters). Constraint/index names: `<table>_<rule>`.
- `order` is a reserved word and appears in the API; the column is `sort_order` and is exposed as `order`.
- Keys: the **slug is the primary key** of the content tables. It is the API `id`, the seed upsert key and immutable (renaming = delete + insert via the seed). Rationale: content is seed-owned, tiny, and the contract already exposes slugs; a surrogate id would only add a mapping. Slug rule: `^[a-z0-9]+(-[a-z0-9]+)*$`, max 80 (same as the contract).
- Every table has `created_at` / `updated_at` (`timestamptz`). They are informational (observability, audit of seed changes); the API ETag is computed from the response body, never from these.
- Enumerations are `text` + `CHECK` (not Postgres `ENUM` types): adding a value is a plain constraint swap that is easy to make backward compatible (expand/contract, NFR-A5); dropping a value from a native enum is not possible.
- No soft delete, no versioning of rows: the seed in git is the history.
- All content columns that the contract exposes as optional are `NULL`, never `''` (contract: "absent optional values are null"). The seed normalizes `''` to `NULL` (today `githubUrl: ''` for Synit).

## 2. Logical model

```
profiles (1 row, slug 'main')            hero: location, role, portrait image
career-entries (N)                       WORK + EDUCATION mixed; one EDUCATION row is_primary -> Hero summary
tech-categories (N) 1 --- N tech-skills  grouped skills with level
projects (N)                             showcase cards, optional image
story-passages (N)                       pinned story section texts
```

No foreign keys other than `tech-skills -> tech-categories`. Collections are independent so each endpoint (and each web section, FR-12) fails independently.

| Contract endpoint | Source | Query shape |
|---|---|---|
| `GET /hero` | `profiles` where `slug='main'` + `career-entries` where `is_primary` | 2 single-row reads; 404 if no profile row |
| `GET /tech-stack` | `tech-categories` + `tech-skills` | 2 reads ordered by `sort_order`, stitched in the use case (or one join) |
| `GET /career` | `career-entries` | 1 read `ORDER BY sort_order` |
| `GET /projects` | `projects` | 1 read `ORDER BY sort_order` |
| `GET /story-passages` | `story-passages` | 1 read `ORDER BY sort_order` |

### Hero education: one source (FR-1 / FR-5)

There is no education table besides `career-entries`. The Hero summary is **derived** from the single row where `is_primary = true` (which can only be an `EDUCATION` row):

- `careerEntryId` = `slug`; `fieldOfStudy` = `field_of_study`; `institution` = `institution_short`; `endYear` = `EXTRACT(year FROM end_date)` (null when `end_date` is null).
- `label` is built by the use case as `"{field_of_study}, {institution_short} {endYear}"` (no year when null). It is **not stored**, so it cannot drift.
- `field_of_study` and `institution_short` are needed because the timeline title/organization are long ("Bacharelado em Engenharia de Software", "Universidade Cruzeiro do Sul"); the Hero needs the short forms. They are mandatory when `is_primary` (CHECK) and optional otherwise.
- At most one primary row exists database-wide (partial unique index). Zero primary rows is valid: `education` is `null`.

Changing an education row therefore changes both the Hero and the timeline (FR-5 acceptance).

## 3. Physical schema (PostgreSQL 17)

```sql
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
```

### 3.1 Column notes

- `profiles`: singleton by convention (`slug='main'`, A1). A table (not a constant) keeps `location`, `role` and the portrait in data (FR-1, FR-7). `role` is stored as plain text ("Desenvolvedor Fullstack"); casing/line break stay in the web.
- `career-entries.period_label`: display text in pt-BR ("Dez 2022 - Atualmente", "2022 - 2025"), exposed as `period`. Stored, not derived, because WORK uses month+year and EDUCATION year-only (DECISION D3). `start_date`/`end_date` are `date` holding the **first day of the month** (CHECKed), serialized by the API as `YYYY-MM` (`YearMonth`); `end_date IS NULL` = ongoing.
- `highlights` and `projects.tags` are ordered `text[]` (max 20, no NULL elements, each element <= 80 / 60 chars **validated by seed**, since per-element length cannot be a cheap CHECK without a helper function). They are never filtered or joined on, so a child table would only add joins. Array order is display order.
- `tech-skills`: no slug in the contract; PK `(category_slug, name)`. `level` values map to pt-BR labels in the web.
- `tech-categories.icon_key`: `LAYERS | TERMINAL | USERS`, mapped to lucide icons in the web. A new key = one CHECK change + contract change (additive).
- `story-passages.text`: plain text, no HTML (React escapes; seed validation rejects `<`/`>` markup). The "<= 20 rows" cap of the contract is enforced by the seed validator (a row-count CHECK would need a trigger; not worth it for a seed-only table).

## 4. Ordering fields

- One `sort_order integer NOT NULL CHECK (>= 1)` per collection; `UNIQUE` within the collection (per category for skills), matching the contract ("`order` is unique within its collection", 1-based).
- The unique constraints are **`DEFERRABLE INITIALLY DEFERRED`** so the seed can reorder/swap rows inside one transaction without transient violations (verified: swapping two orders in one transaction succeeds). Consequence: PostgreSQL cannot use a deferrable constraint as an `ON CONFLICT` arbiter, so the seed upserts on the slug primary key, never on `sort_order`.
- Ordering is explicit data, never derived from dates or insertion order. Timeline order today: `role-senior` (1), `edu-eng` (2), `edu-senai` (3) (reverse-chronological as in the component).
- The API sorts in SQL (`ORDER BY sort_order`). Never sort by a text column, so database collation is irrelevant.

## 5. Indexes (justified)

Every table holds tens of rows (A2, NFR-P2 <= 50 KB). At that size the planner chooses a sequential scan plus an in-memory sort of a single 8 KB page regardless of indexes; extra indexes only slow the seed and add nothing. Therefore the only indexes are those that **enforce a rule**:

| Index | Type | Why |
|---|---|---|
| `<table>_pkey` on `slug` (skills: `category_slug, name`) | btree, implicit | identity and seed upsert arbiter |
| `<table>_sort_order_unique` (skills: `category_slug, sort_order`) | btree, implicit, deferrable | contract rule "order unique"; incidentally serves `ORDER BY sort_order` |
| `career-entries_one_primary_education` | partial unique on `((true)) WHERE is_primary` | at most one Hero education row |

Deliberately **not** created: indexes on `type`, `is_featured`, `tags` (GIN), `location`, FK index on `tech-skills.category_slug` (already the leading column of the PK).

Query review: no critical query has a join of more than two tiny tables or a filter that benefits from an index; expected plans are `Seq Scan` + `Sort` (<1 ms), far inside NFR-P1 (p95 <= 100 ms), where the dominant cost is network and serialization. `EXPLAIN (ANALYZE, BUFFERS)` on the seeded database is an acceptance check of the foundation story, and a plan with execution time > 5 ms reopens this section. `statement_timeout = 30s` (role guardrail) is kept; the runtime role gets a stricter `5s` (section 8).

## 6. Image URLs: storage and validation (FR-7, ADR 0003, 0009)

- Stored **inline** on the owning row as four columns: `image_url`, `image_alt`, `image_width`, `image_height` (only `profiles` = portrait and `projects` have images; DECISION D1 for the alternative of an `images` table). They map 1:1 to the contract `Image` object; all four are NULL (API returns `null`) or all four are set (`*_image_all_or_none`).
- Database guarantees (CHECK): `^https://` with no whitespace, length <= 1024, `alt` 1..200 chars, width/height > 0. Generic on purpose: the bucket host and namespace are environment config (`ASSETS_BASE_URL`), so a host check inside the schema would break moving to a CDN host (ADR 0009 option C = a seed change, not a migration).
- Seed guarantees (before writing): the URL starts with `ASSETS_BASE_URL`, whose exact value is `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` (D-221-6), so the path starts with `/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` (matches the web `remotePatterns`, NFR-S4); the file extension is one of `webp|avif|png|jpg`; width/height are the intrinsic pixels of the uploaded object; alt is pt-BR. The seed does **not** fetch the URL (no network dependency, deterministic Job); reachability is a QA/post-deploy check.
- Key convention (owner uploads; bucket `eobryandev` shared by the owner's projects, one prefix per project, D-221-6): `portfolio-eobryandev-2.0/<kind>/<slug>.<hash8>.<ext>` (the prefix is the repository name; `<kind>/<slug>.<hash8>.<ext>` is what the seed appends to `ASSETS_BASE_URL`); the key changes whenever the bytes change (NFR-F3 immutable caching). The DB therefore never points at an object that is later overwritten with different content.
- Missing image = NULL, never `''` and never a placeholder URL; the web shows its existing fallback (`Sem Imagem` / bundled `/hero-me.png`).
- Link URLs (`github_url`, `live_url`): NULL or `^https://...`; the seed turns `''` into NULL.

## 7. Locale and pt-BR

- All content is pt-BR only (no i18n, scope non-goal). There is no `locale` column. Texts are stored as UTF-8, **NFC-normalized by the seed** (accents such as "Trajetória", "São Paulo" must compare equal across editors).
- Contract enums (`WORK`, `BASIC`, ...) are language-neutral codes; pt-BR labels live in the web.
- No query depends on text collation or case-insensitive matching.
- Forward path if i18n is ever scoped: additive `locale text NOT NULL DEFAULT 'pt-BR'` plus a locale-aware natural key (expand step), or `*-translations` tables. No design cost is paid now.

## 8. Role privileges (NFR-S7, ADR 0002 follow-up)

Two database roles:

| Role | Used by | Privileges |
|---|---|---|
| `eobryandev_portifolio_app` (exists, owns the DB, `CONNECTION LIMIT 20`, `statement_timeout 30s`) | migrator Job only (migrations + seed) | owner: DDL, INSERT/UPDATE/DELETE/SELECT |
| `eobryandev_portifolio_ro` (**new**) | `portfolio-api` runtime | `CONNECT` on the database, `USAGE` on schema `public`, `SELECT` on all tables; **no** INSERT/UPDATE/DELETE/TRUNCATE/CREATE; `CONNECTION LIMIT 10`; `statement_timeout = '5s'`; `idle_in_transaction_session_timeout = '10s'` |

Mechanics (validated on a throwaway Postgres 17: select allowed, insert and create denied, tables created later are readable):

1. The role is cluster-global, so it is **created outside the migrations** by the infra provisioning step (Platform; infra gate), like `provision-portfolio` does for the owner: `CREATE ROLE eobryandev_portifolio_ro LOGIN CONNECTION LIMIT 10`, `GRANT CONNECT`, `ALTER ROLE ... IN DATABASE "eobryandev-portifolio" SET statement_timeout='5s'`.
2. Grants are **in a migration** (so dev/test/prod are identical). D-221-5 (supersedes the earlier `IF EXISTS` wording, which skipped the grants when the role was missing): the role is mandatory (NFR-S7), so migration 0001 **raises** `ro role eobryandev_portifolio_ro missing` instead of skipping; a silent skip would leave a production API that cannot read. CI and the ephemeral compose create both roles. The `DO` block does `GRANT USAGE ON SCHEMA public`, `GRANT SELECT ON ALL TABLES IN SCHEMA public`, and `ALTER DEFAULT PRIVILEGES FOR ROLE eobryandev_portifolio_app IN SCHEMA public GRANT SELECT ON TABLES TO eobryandev_portifolio_ro` (so later migrations need no grant). Also `GRANT SELECT` on the migration tool's bookkeeping table (Kysely `Migrator` default table `kysely_migration`, plus `kysely_migration_lock`), because `/readyz` must check "migrations applied".
3. `REVOKE ALL ON DATABASE "eobryandev-portifolio" FROM PUBLIC` then explicit `GRANT CONNECT` to the two roles (hardening; PG15+ already denies `CREATE` on `public` to PUBLIC).
4. The runtime Secret `portfolio-api` carries the **ro** credential; the migrator uses the owner credential. The ro role is mandatory (D-221-5); there is no fallback to the owner role.
5. Pool: API max 5 (ro, limit 10), migrator max 2 (NFR-C4).

## 9. Migrations (Kysely `Migrator`, ADR 0005)

- Versioned, ordered, one concern per migration; run **only** by the `portfolio-api-migrate` Job (PreSync), never by the API at startup. DBA does not run them against production (there is no staging environment).
- Reversibility: every migration file exports a reviewed `up` and `down` (Kysely `Migrator`: `migrateToLatest` / `migrateDown`, run programmatically by the migrator image; no migration CLI in images). Tested in CI on (a) an empty database: up, down, up; (b) a seeded database: up, seed, down, up, seed (row counts and content identical).
- Backward compatible with the previous API image (NFR-A5: rollback is an image-tag revert): expand/contract only. A column the old image reads is never dropped or renamed in the same release as the code that stops reading it; no destructive migration without a DECISION.
- DDL in section 3 is the target state after all content stories; stories create their own tables incrementally (section 11).

## 10. Seed strategy and idempotency (FR-9, NFR-M4, A4, A6)

- Seed data = typed data files in `apps/api/src/database/seed/data/` (one per table), initially transcribed from `src/components/*.tsx` (Hero text, `TIMELINE_ITEMS`, `TECH_CATEGORIES`, `PROJECT_ITEMS`) plus the story passages. Git is the source of truth; the database is a projection of it.
- Run by the migrator Job **after** migrations, as the owner role, in **one transaction**, with `pg_advisory_xact_lock(<fixed key>)` so two concurrent Jobs serialize.
- Per table, in this order: (1) clear stale flags first (`UPDATE "career-entries" SET is_primary=false WHERE is_primary AND slug <> <seed primary>`; needed because the partial unique index is not deferrable); (2) `INSERT ... ON CONFLICT (slug) DO UPDATE SET ... WHERE (existing cols) IS DISTINCT FROM (EXCLUDED cols)`, with `updated_at = now()` set only when something changed; (3) `DELETE ... WHERE slug <> ALL(<seed slugs>)` (seed is authoritative: removed items disappear; for skills, key `(category_slug, name)`). Deferred `sort_order` uniqueness is checked at COMMIT.
- Idempotent: a second run changes zero rows and touches no `updated_at`. Test asserts identical row counts, identical content and identical API ETags after run 2.
- Validation before any write (fails the Job, nothing is written): slug format; lengths per contract; NFC normalization; `''` -> NULL; `sort_order` is 1..N contiguous per collection; at most one primary and it is `EDUCATION` with summary fields; passages <= 20; image URL/key rules (section 6); `startDate <= endDate`.
- Environments: `SEED_PROFILE=production|development`. OQ-2 (passage texts) is open: the development profile may contain placeholder passages (marked `dev-` slug prefix); the seed **refuses** to run a `dev-` slug in `production`. Production seed is finalized only after the owner supplies the texts.
- Rollback of content = `git revert` of the seed + redeploy of the Job (RTO <= 15 min, NFR-A6).

### Known source-data issues the owner must settle before the seed is final

1. **Decided by the user:** the single primary education entry is **Cruzeiro do Sul, 2025** for both Hero and timeline (`edu-eng`: `institution_short` = `Cruzeiro do Sul`, `end_date` = 2025-12, Hero label `Engenharia de Software, Cruzeiro do Sul 2025`). The timeline row keeps only the Cruzeiro do Sul data; the timeline `organization` (full institution name) and `period_label`/`start_date` of this row (component says 2022 - 2025) are to be confirmed by the owner when the seed is finalized.
2. `project-aesthetic.liveUrl` is `https://example.com/` (placeholder). Seed as NULL unless the owner provides the real URL.
3. `project-synit.githubUrl` is `''` -> NULL. No project has an image today, so `image_*` are NULL until the owner uploads images (A5). The portrait (`/hero-me.png`, 3.8 MB) must be compressed and uploaded before `profiles.image_*` can be set (NFR-P7).
4. The three period labels and the edu-eng primary summary (`Engenharia de Software` / `Cruzeiro do Sul`) are transcribed, not invented.

## 10A. Transactions and ACID

These are requirements on the data layer, implemented with Kysely: `db.transaction().setIsolationLevel(...).setAccessMode(...).execute(...)` for explicit transactions and `sql` for `SET LOCAL`; the `Migrator` runs each migration in its own transaction on PostgreSQL. Every rule below is derived from this project's NFRs and from PostgreSQL 17 behavior, not from any other project.

### Atomicity

| Operation | Rule |
|---|---|
| Seed run | **One transaction** for the whole seed (all tables, stale-flag clear, upserts, deletes). Any validation or constraint failure rolls back everything: the site never sees a half-applied seed. `BEGIN` -> `pg_advisory_xact_lock` -> work -> `COMMIT`. |
| Each migration | **One transaction per migration file**, including the write to the tool's bookkeeping table in the same transaction (PostgreSQL DDL is transactional, so a failed migration leaves neither schema change nor bookkeeping row). No `CREATE INDEX CONCURRENTLY` or other non-transactional statement is used (tables hold tens of rows). Each migration starts with `SET LOCAL lock_timeout = '5s'` so DDL fails fast instead of queueing behind, and blocking, API readers. A migration never contains seed data (separation of concerns; seed re-runs, migrations do not). |
| Migrator Job as a whole | Migrations first, then seed, as separate transactions; if the seed fails the schema stays migrated (expand/contract keeps the previous API image compatible) and the Job fails/retries; the seed is idempotent so retry is safe. |
| Any endpoint that issues more than one query for one response | **One transaction** (see Isolation). A use case never combines results of queries made in different transactions. |
| Single-statement reads (`/career`, `/projects`, `/story-passages`, and `/tech-stack` if written as one join) | One statement is already atomic and sees one snapshot; no explicit transaction needed. |
| Writes from the API | None. The runtime role cannot write (section 8); there is no multi-statement write path outside seed and migrations. |

### Consistency

Consistency = every committed state satisfies all invariants. Enforced **in the database**, not only in code:

- Domain checks: slug format, lengths, enum values (`type`, `level`, `icon_key`), `https://` URLs, image all-or-none, month-aligned dates, `end_date >= start_date`, array size/no NULL elements, `sort_order >= 1` (section 3).
- Referential: `tech-skills.category_slug` FK (`ON UPDATE RESTRICT`, `ON DELETE CASCADE`).
- **Primary-education invariant**: `is_primary` implies `type = 'EDUCATION'` and `field_of_study`/`institution_short` present (CHECKs), and at most one primary row (partial unique index, **not** deferrable, so it is checked per statement). The seed therefore clears the old primary flag *before* setting the new one inside the same transaction; at every commit there is 0 or 1 primary row.
- **Deferrable `sort_order` uniqueness**: checked at `COMMIT` (`INITIALLY DEFERRED`), so reordering inside the seed transaction can pass through duplicate values. Rules: the seed must never run `SET CONSTRAINTS ... IMMEDIATE`; no code path may rely on `sort_order` uniqueness being enforced mid-transaction; the deferred check failing aborts the whole seed transaction.
- **What the database does not enforce** (guaranteed by the seed validator, which runs before any write): `sort_order` contiguous 1..N, at most 20 passages, per-element lengths in `highlights`/`tags`, image URL host/path/extension, NFC normalization, no markup in passage text. The API treats the database as the source of truth and must not "repair" data at read time.
- A read never observes a state that violates these invariants, because the only writer commits atomically.

### Isolation

Default PostgreSQL level is READ COMMITTED, where each statement gets a new snapshot; that is wrong for dependent reads, so isolation is chosen per use case:

| Use case | Transaction | Why |
|---|---|---|
| `GET /hero`: profile row + primary education row (+ any count or derived value used in the same response) | `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY` | Both reads must come from the **same snapshot**: with READ COMMITTED a seed commit between the two statements could return a new location with the old education (or `education: null`). REPEATABLE READ gives one snapshot for the whole transaction; READ ONLY lets it run without serialization failures or write locks. |
| `GET /tech-stack` as two queries (categories, then skills) | same: `REPEATABLE READ, READ ONLY` | A skill must never reference a category absent from the same response. Writing it as one join/one statement is an acceptable alternative with the same guarantee. |
| `/career`, `/projects`, `/story-passages` (one statement) | autocommit, READ COMMITTED | One statement = one snapshot. |
| `/readyz` (`SELECT 1` + migrations-applied read) | autocommit, READ COMMITTED, no cache | Independent checks; no consistency requirement between them. |
| Seed | `READ COMMITTED` + `pg_advisory_xact_lock` | The advisory lock serializes concurrent seeds (so no write skew or lost updates between Jobs); no concurrent writers exist otherwise. SERIALIZABLE is not needed and would only add retry logic. |
| Migration | default level; DDL takes `ACCESS EXCLUSIVE` locks briefly, bounded by `lock_timeout` | Tables are tiny; readers wait milliseconds. |

Rules for every read transaction of the API: first statement `SET LOCAL statement_timeout = '5s'` (and `SET LOCAL idle_in_transaction_session_timeout = '10s'`; `SET LOCAL` so nothing leaks to the next user of the pooled connection; this is a belt-and-braces duplicate of the per-role defaults in section 8, which a connection pooler or tool could bypass). A read-only repeatable-read transaction cannot raise `40001 serialization_failure`; if the tool nevertheless reports one, it is retried once, never more.

Isolation across requests: each endpoint is its own snapshot. Hero and `/career` are different requests, so during the seconds around a seed commit the web could momentarily combine data from before and after; this is accepted (bounded by the 60 s API / 300 s web cache windows, NFR-F1, content changes only by seed) and is the reason `education` is derived inside `/hero` from the same snapshot as the profile instead of being fetched by the web from `/career`.

### Backend rules for dependent calls (binding on apps/api)

1. If a response is built from more than one query, all of them run in **one** `REPEATABLE READ, READ ONLY` transaction opened by the use case (or by the repository method that owns the whole read). Repository methods that return partial data must accept a transaction handle or expose one coarse-grained method (e.g. `getHeroSnapshot()`); a use case must not call two independent repository methods on two connections.
2. **No cross-request state**: no transaction, cursor, temporary table, advisory lock, prepared-statement dependency, or session setting (`SET` without `LOCAL`) survives past the request. A connection is returned to the pool with no open transaction and unchanged session state. No in-process cache of query results inside the data layer (caching is HTTP/web only, section 13).
3. Transactions are short (3 queries at most, all by primary key or full small scans), opened as late and closed as early as possible, never held across HTTP I/O or any `await` that is not a database call.
4. Pool: one connection per in-flight transaction (API max 5); pool exhaustion maps to 503 with `Retry-After`, never to waiting indefinitely (acquire timeout <= 1 s, below the web's 1.5 s call timeout).
5. The API opens no read-write transaction at all; the ro role makes this physically true, and tests assert that a write attempt fails with `permission denied`.
6. Integration tests: (a) run the seed concurrently with `/hero` reads in a loop and assert every response is internally consistent (location and education from the same seed version); (b) assert a failed seed leaves row counts and content unchanged; (c) assert deferred `sort_order` swap succeeds and a duplicate order fails at commit.

### Durability

- Durability here means: after `COMMIT` of a seed or migration returns, the change survives a PostgreSQL crash or pod restart. Settings: `fsync = on`, `full_page_writes = on`, `synchronous_commit = on` (the PostgreSQL/CNPG defaults; `cluster.yaml` overrides only `max_connections`). The migrator sets `SET LOCAL synchronous_commit = on` explicitly in the seed transaction so a future cluster-wide change cannot silently weaken it; the API (read-only) writes no WAL and is unaffected.
- The cluster is a **single instance** (`instances: 1`): there is no synchronous standby, so commit means "flushed to the local WAL on the 10Gi `local-path` volume of that node". A loss of that volume/node loses everything not yet restored from backup; no replica-level durability exists and none is promised. Do not configure `synchronous_standby_names` (no standby exists; it would block commits).
- What the existing backups add (read from `objectstore.yaml`/`scheduledbackup.yaml`; unchanged by this epic): continuous WAL archiving to the OCI S3-compatible bucket plus a base backup every 4 days, recovery window 7 days, point-in-time recovery to any archived WAL position in that window. WAL is archived asynchronously after commit, so committed transactions still unarchived at the moment of a total volume loss (up to the most recent unarchived WAL segment) can be lost from the backup copy; Platform should verify the effective `archive_timeout` of the CNPG cluster and report the resulting maximum WAL gap.
- Net guarantee for this epic: committed content survives process and pod crashes (local WAL), and survives volume loss up to the last archived WAL within 7 days. Because the seed in git is the source of truth, the effective content RPO is zero (re-run the migrator, RTO <= 15 min); the backups are a secondary path. See docs/data/retention.md.

## 11. Cache strategy: is Redis needed?

**No Redis (recommended; scope and ADR 0002 already have none).** Reasons: the whole dataset is < 50 KB and tens of rows; the indexed-less reads take < 1 ms; the web already caches per section for 300 s with stale-on-error (ADR 0007, NFR-A4) and the API answers `Cache-Control: public, max-age=60` + `ETag` + `304`. A Redis would add a stateful component, a new secret, a new failure mode and an infra gate for no measurable gain, and adding a datastore to this epic is a technology change.

Cache keys/TTLs in this design: none in the data layer. Layers: HTTP (API) 60 s + ETag; Next data cache 300 s. Revisit only if one of these holds for 7 days: API sustained > 50 rps (NFR-C1) with DB-side p95 > 50 ms, or content moves to many replicas needing a shared cache. If it ever does, it becomes an ADR plus a DECISION, not a DBA choice.

## 12. Data section for each story's design.md

Copy the relevant block into the story `design.md` (section "Data"). Suggested story order for data dependencies: foundation -> career -> hero (hero reads `career-entries`); tech stack, projects, story are independent of each other.

**[FEATURE] API and database foundation**
- Creates: no content table. Migration `0001`: conventions, ro-role grants (section 8 item 2), `REVOKE ... FROM PUBLIC`. Seed runner skeleton (transaction, advisory lock, validators, `SEED_PROFILE`, idempotency test harness). Both pools wired (owner for migrator, ro for API); `/readyz` = `SELECT 1` + migrations-applied read.
- Provides the transaction helper contract of section 10A (read-only snapshot transaction with `SET LOCAL` timeouts, seed single transaction, one transaction per migration).
- Done when: up/down/up on an empty DB and on a seeded DB; ro role can `SELECT` and cannot write or create (test); seed run twice = no change.

**[FEATURE] Career timeline from API**
- Tables: `career-entries` (full DDL incl. primary columns, partial unique index). Seed: 3 rows (`role-senior`, `edu-eng` primary, `edu-senai`). Query: `SELECT ... ORDER BY sort_order`.
- Checks: ordering stable; CHECKs reject primary on WORK, primary without summary, day != 1, end < start; response matches `CareerEntry`.

**[FEATURE] Hero data from API**
- Tables: `profiles`. Seed: 1 row `main` (location `Itu, São Paulo, Brasil.` with accents as in the component, role `Desenvolvedor Fullstack`, portrait NULL until uploaded). Query: profile by slug + the primary education row (depends on career story). Derivation (`label`, `endYear`) in the use case.
- Transaction: profile + primary education read in one `REPEATABLE READ, READ ONLY` transaction with `SET LOCAL statement_timeout` (section 10A).
- Checks: 404 when no profile; `education: null` when no primary; editing the primary row changes Hero and `/career`; concurrent seed + `/hero` loop never returns mixed versions.

**[FEATURE] Tech stack from API**
- Tables: `tech-categories`, `tech-skills` (FK cascade). Seed: 3 categories (`fullstack`, `devops`, `softskills`; icons LAYERS/TERMINAL/USERS) and 19 skills with levels mapped Avançado/Intermediário/Básico -> ADVANCED/INTERMEDIATE/BASIC. Query: two ordered reads (or one join) stitched by `category_slug`.
- Transaction: categories + skills in one `REPEATABLE READ, READ ONLY` transaction (or a single join).
- Checks: skills ordered within category; removing a skill from the seed deletes it; category delete cascades.

**[FEATURE] Projects from API (with bucket images)**
- Tables: `projects` (image columns inline). Seed: 5 rows (`project-synit`, `project-aesthetic`, `project-health-check`, `project-workshop-devops`, `project-nlw-agents-web`), `is_featured` true for the first two, images NULL until uploaded. Query: `ORDER BY sort_order`.
- Checks: `''` links stored as NULL; image all-or-none; URL validators; with images present the seed rejects URLs outside `ASSETS_BASE_URL`. Depends on the bucket feature only for non-NULL images.

**[FEATURE] Pinned scroll story section**
- Tables: `story-passages`. Seed: passage texts from the owner (OQ-2 open); development profile has placeholders. Query: `ORDER BY sort_order`; an empty table is valid (`passages: []`, section omitted).
- Checks: N passages come back in order; 0 rows -> empty array; > 20 rejected by the seed validator.

**[FEATURE] Image bucket / Deploy and environment wiring (no schema change)**
- Data inputs: `ASSETS_BASE_URL` for the seed validator; Secret `portfolio-api` with the ro `DATABASE_URL`, Secret for the migrator with the owner `DATABASE_URL`; ro role provisioning (retention.md section 5). Seed run is a PreSync Job after the images exist so URLs are not NULL in production.
