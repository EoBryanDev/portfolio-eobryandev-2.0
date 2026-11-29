# content-seed Specification

## Purpose
TBD - created by archiving change eob-221-seed-and-database. Update Purpose after archive.
## Requirements
### Requirement: An empty database is migrated and seeded by the migrator
The migrator SHALL apply all pending migrations, each in its own transaction, and then run the seed for the profile given by `SEED_PROFILE`. It MUST exit with status 0 only when both succeed. After a successful run the schema MUST equal docs/data/schema.md and the content MUST equal the `production` seed data, which reproduces the content shown by the live site at the story base commit.

#### Scenario: Empty database
- **GIVEN** an empty database with the owner and read-only roles
- **WHEN** the migrator runs with `SEED_PROFILE=ci`
- **THEN** it exits with status 0
- **AND** the tables, constraints and indexes equal docs/data/schema.md
- **AND** the tables hold 1 profile, 3 career entries, 3 tech categories, 19 tech skills, 5 projects and the seeded passages

#### Scenario: Production seed matches the live site
- **GIVEN** the `production` seed data
- **WHEN** the parity test compares it with `apps/web/src/components/*`
- **THEN** every seeded text, period, label and link appears in those components and the item counts are equal
- **AND** the profile portrait URL starts with the allowed image prefix

#### Scenario: Migrations are reversible
- **GIVEN** a migrated and seeded database
- **WHEN** the migrations are run down and up again and the seed runs again
- **THEN** the schema and the content are identical to before

### Requirement: The seed is idempotent and serialized
Running the seed again with unchanged data MUST change zero rows and MUST NOT change any `updated_at`. Seed items removed from the data MUST be deleted. Two concurrent seed runs MUST serialize on a transaction-level advisory lock: the second waits until the first commits or rolls back.

#### Scenario: Second run changes nothing
- **GIVEN** a seeded database
- **WHEN** the seed runs a second time with the same data
- **THEN** zero rows are inserted, updated or deleted and every `updated_at` is unchanged

#### Scenario: Concurrent run waits
- **GIVEN** a seed run holding the advisory lock
- **WHEN** a second seed run starts
- **THEN** the second run waits for the lock
- **AND** after the first commits, the second run changes zero rows

#### Scenario: Removed item disappears
- **GIVEN** a seeded database
- **WHEN** an item is removed from the seed data and the seed runs
- **THEN** that row no longer exists

### Requirement: Invalid seed data fails the whole run
All seed data SHALL be validated before any write. A disallowed image URL (not starting with the exact prefix `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` or with a key not matching the allowed pattern), a link that is not an absolute `https://` URL or null, text that looks like HTML (`<` followed by a letter, `/`, `!` or `?`), a control character other than newline, a `dev-` slug in the `production` profile, or any database constraint failure MUST make the run exit with a non-zero status and roll back the whole run, so that no row of any table changes. Error output MUST NOT echo the rejected value.

#### Scenario: Bad data leaves the database unchanged
- **GIVEN** a seeded database
- **WHEN** the seed runs with one item that has a foreign image host, an `http://` link, a `javascript:` link, `<script>` in a text, or `\u0007` in a text
- **THEN** the run exits with a non-zero status
- **AND** a dump of every content table is identical before and after the run

#### Scenario: Constraint failure at commit rolls back everything
- **GIVEN** seed data whose validation passes but whose `sort_order` values collide at commit
- **WHEN** the seed runs
- **THEN** the transaction is rolled back and no table changes

### Requirement: The runtime role can only read
The API SHALL connect with role `eobryandev_portifolio_ro`, which has `CONNECT`, `USAGE` on schema `public` and `SELECT` on the tables and on the migration bookkeeping tables, `default_transaction_read_only = on`, and no other privilege. Only the owner role `eobryandev_portifolio_app`, used only by the migrator, owns and changes the schema. `PUBLIC` MUST have no privilege on the database and no `CREATE` on schema `public`. Migration 0001 MUST fail when the read-only role does not exist.

#### Scenario: Writes and DDL are denied
- **GIVEN** a migrated database
- **WHEN** a session of the read-only role runs `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `CREATE TABLE` or `CREATE TEMP TABLE`
- **THEN** each statement fails with `permission denied` or `read-only transaction`
- **AND** `SELECT` on every content table succeeds

#### Scenario: Missing read-only role
- **GIVEN** a database without role `eobryandev_portifolio_ro`
- **WHEN** the migrator runs
- **THEN** migration 0001 fails and the migrator exits with a non-zero status

### Requirement: A failing migrator stops the rollout
In production the migrator SHALL run as Job `portfolio-api-migrate` in a sync wave before the `portfolio-api` Deployment, with the same image digest as the API, recreated when the digest changes and bounded by `activeDeadlineSeconds: 300` and `backoffLimit: 2`. When the Job fails, the Deployment MUST NOT be updated and the previous pods MUST keep serving; an API pod MUST NOT become ready while the migration it expects is not applied.

#### Scenario: Migration failure keeps the previous version
- **GIVEN** the previous API version serving and a new digest whose migrator fails
- **WHEN** Argo syncs
- **THEN** the Job ends `Failed` and the alert `PortfolioMigratorFailed` fires
- **AND** the `portfolio-api` Deployment keeps the previous image and its pods stay ready

#### Scenario: Readiness waits for the expected migration
- **GIVEN** an API image whose expected migration is not in `kysely_migration`
- **WHEN** the readiness probe calls `/readyz`
- **THEN** the response is `503`

### Requirement: Seeded images live in the public personal-assets bucket
Images referenced by the seed SHALL be stored in bucket `eobryandev` under the prefix `portfolio-eobryandev-2.0/`, uploaded by the owner, with an allowed image content type and at most 500 KB. The bucket MUST allow anonymous object reads without listing and MUST have no pre-authenticated requests; it MUST hold only public-by-design assets.

#### Scenario: Portrait is served from the bucket
- **GIVEN** the uploaded portrait
- **WHEN** an anonymous client requests the seeded portrait URL
- **THEN** the response is `200` with `Content-Type: image/webp`
- **AND** an anonymous request to list the bucket is refused

### Requirement: The data layer is validated in the ephemeral environment and in production
Every story pull request SHALL start `postgres:17` with both roles and the production grants, the migrator with `SEED_PROFILE=ci`, then the API, and the API MUST become ready only after the migrator completed successfully. After deployment, QA SHALL verify in production that the migrator Job succeeded with the deployed digest, `/readyz` answers `200`, the API connections use TLS, the read-only role has only read privileges and the content equals the live site.

#### Scenario: Ephemeral startup order
- **GIVEN** a story pull request
- **WHEN** the ephemeral environment starts
- **THEN** the migrator exits with status 0 before the API starts
- **AND** `GET /readyz` on the API returns `200` with `checks.database = ok`

#### Scenario: Production check
- **GIVEN** the story deployed to production
- **WHEN** QA runs the production check
- **THEN** Job `portfolio-api-migrate` is `Succeeded` for the deployed digest and `/readyz` returns `200` from the web pod
- **AND** the read-only role has no write, `CREATE` or `TEMP` privilege

