Owner decisions D-221-1..4 and D-221-6 (2026-11-29) are applied (design.md). Existing Linear TASKs keep their IDs. Re-parented to EOB-221 (orchestrator moves them in Linear with a comment): EOB-205, EOB-249, EOB-255, EOB-215 from EOB-211; EOB-268..272 from the content stories. `NEW-n` are placeholders for cards the orchestrator creates. Each item fits one task branch; each QA item takes at most about 20 minutes to validate.

## 1. Data layer and migrations

- [ ] EOB-217 `DatabaseModule` (`KYSELY_RO` pool 5 / `KYSELY_OWNER` pool 2, acquire timeout 1 s), `DATABASE_URL` in `env.ts`, SR-SEC-4 redactor + unit test, `database.types.ts`, `ITransactionRunner.readSnapshot`, static migration provider, migration `0001-init` (D-221-5 grants, default privileges, `REVOKE ... FROM PUBLIC`), `EXPECTED_MIGRATION` + unit test, `/readyz` database check (500 ms, 503 on error), `@opentelemetry/instrumentation-pg`; `uselibpqcompat` verified on the pinned `pg` (backend)
- [ ] EOB-270 Migration `0002-career-entries` (schema.md section 3 DDL, partial unique index, `down`) and production seed rows transcribed from `CareerTimeline.tsx` (dba)
- [ ] EOB-268 Migration `0003-profiles` and the production profile row (portrait URL from EOB-215) (dba)
- [ ] EOB-269 Migration `0004-tech-stack` (categories + skills, FK cascade) and the 3 categories / 19 skills from `TechStack.tsx` (dba)
- [ ] EOB-271 Migration `0005-projects` and the 5 projects from `ProjectShowcase.tsx` (`''` -> NULL) (dba)
- [ ] EOB-272 Migration `0006-story-passages` (empty in production, `dev-` placeholders in development/ci) (dba)
- [ ] EOB-248 DBA review: migrations 0001-0006 equal schema.md (names, deferrability, partial index predicate), D-221-5 confirmed, grants and default privileges proven on Postgres 17 (dba)

## 2. Seed runner and migrator

- [ ] EOB-254 Seed runner: `ISeeder` registry, `SEED_PROFILE` (required), phase-1 validators (SR-API-9, schema.md section 10, D-221-6 exact `ASSETS_BASE_URL` and key regex), phase-2 single transaction with `pg_advisory_xact_lock` and upsert-if-distinct/delete-stale, `src/database/migrator/main.ts` (`migrateToLatest` -> seed -> exit code), unit test that `AppModule` does not import migrator/seed code, parity test seed vs `apps/web/src/components/*` (backend)

## 3. Image, ephemeral and CI

- [ ] EOB-265 `api-image.yml` checks for the migrator entrypoint (file present, container with migrator args exits 0 against CI Postgres); `tests/e2e/db/init.sql` (both roles, limits, SR-DB-3 settings), compose services `postgres` (pinned by digest), `migrator` (API image, migrator args, `SEED_PROFILE=ci`) and `api` (`depends_on` migrator completed successfully, ro URL); `ephemeral.yml` waits for them and uploads logs (devops)
- [ ] EOB-266 Integration tests: up/down/up on empty and seeded DB with NFR-M5 introspection; seed twice = no change; two concurrent seeds (second waits, no change); bad-data matrix (foreign image host, wrong prefix, `http://`, `javascript:`, `<script>`/`<b>`, `\u0007`) -> exit 1 and identical dump; deferred `sort_order` failure at COMMIT -> nothing written; read-only role denied INSERT/UPDATE/DELETE/TRUNCATE/CREATE/TEMP (SR-DB-6); `/readyz` 503 before and 200 after migration (qa)

## 4. Documentation

- [ ] EOB-335 Docs and asset tooling: schema.md section 8 note for D-221-5 and section 6 key prefix (DBA wording), threat-model SR-API-9/SR-IMG-1 prefix text, `scripts/assets/prepare-image.mjs` + `scripts/assets/README.md` (upload command) and the URL cross-check test (seed prefix = Terraform output + prefix = README command = web `remotePatterns`). ADR 0003/0004/0005/0009/0014 amendments are already in the proposal commit (architect)

## 5. Release / infra (tracked in Linear, executed around and after the story and feature PRs; not part of this change's checklist)

- EOB-205 [infra] Scope the backup service policy to `pg-backups` only (SEC-002); real `terraform plan` by the owner before the gate (devops, security)
- EOB-249 [infra] `terraform/modules/oci/public-assets.tf`: bucket `eobryandev` (`ObjectReadWithoutList`, Standard, no auto-tiering, versioning, 30-day previous-version lifecycle + objectstorage service policy, no PAR, no CORS), output `public_assets_base_url`; depends on EOB-205; **real `terraform plan` and apply by the owner** before the gate (devops, owner action)
- EOB-255 Cybersec review of the bucket plan (plan output, not only `validate`), the public-by-design rule, and the exceptions SR-K8S-4 (D-221-3) and SR-GO-2 (D-221-1) in docs/security/exceptions.md (security)
- EOB-215 Portrait: run `prepare-image.mjs` on `hero-me.png` (WebP <= 500 KB, metadata stripped), owner uploads it with the OCI CLI to `eobryandev` under `portfolio-eobryandev-2.0/profile/` (`--content-type image/webp --no-overwrite`), the printed key goes into the EOB-268 seed row; depends on EOB-249 (devops; owner action)
- EOB-206 [infra] `provision-portfolio-ro.yaml` (role `eobryandev_portifolio_ro`, password from `portfolio-db-ro` via `secretKeyRef`, SR-DB-3 role settings); owner step O1 before merge (dba, devops; owner action)
- EOB-227 [infra] `migrator.yaml` (sync-wave `-1` Job with `Force=true,Replace=true`, SR-GO-2 bounds without TTL, ServiceAccount + `ocir-pull`, `envFrom: portfolio-api-migrator`, `SEED_PROFILE=production`, `ASSETS_BASE_URL`), NetworkPolicy SR-NET-2 (wave `-2`), `api.yaml` `envFrom: portfolio-api`, README runbook (O1/O2, SR-SEC-3), PrometheusRule `PortfolioMigratorFailed`; owner step O2 before merge; merged in the same window as the first DB-enabled API bump (design "Rollout order") (devops)
- EOB-275 Production check: Job `portfolio-api-migrate` `Succeeded` with the deployed digest; `/readyz` 200 from the web pod; `pg_stat_ssl` shows TLS for the API connections; as `postgres` in `pg-main-1`: `has_table_privilege`/`has_schema_privilege`/`has_database_privilege` show ro = SELECT only, no CREATE/TEMP, `default_transaction_read_only` on; row counts 1/3/3/19/5/0 and a spot check of texts against the live site; portrait URL answers `200 image/webp` and a key outside the prefix is not listed (bucket listing 404/403) (qa)
