## Why

Story EOB-221 (feature EOB-195 "Reliable and secure site platform", epic P-EOB-5, FR-9, goal G5): the site content must live in git as seed data and be reproducible into an empty database at any time (NFR-A6: RTO <= 15 min, RPO = last merged seed). The API from EOB-214 has no database yet. Before any content endpoint (EOB-230..234) exists, the project needs the data layer (ADR 0005: Kysely + `pg`), a migrator that owns the schema, a seed that is idempotent, validated and atomic and that reproduces exactly what the live site shows today, including the hero portrait served from this project's own bucket (owner decision 2026-11-29), and a runtime role that physically cannot write (NFR-S7, threat T-D1).

Acceptance criteria (Linear EOB-221, FR-9, NFR-A5/A6/M4/M5/S7, SR-DB-1..6, SR-SEC-1..4, SR-API-9, SR-GO-2, SR-BKT-1..6):
1. On an empty database the migrator runs the migrations and then the seed; afterwards the schema and the full current site content exist.
2. Running the seed twice changes nothing; a concurrent second run waits for the first and then changes nothing.
3. A disallowed image URL, a non-`https` link, HTML-like text or a control character fails the run and rolls back the whole run: nothing is written.
4. The production runtime role can read but cannot write or create objects; only the migrator role owns the schema.
5. If the migrator Job fails, the rollout stops and the previous version keeps serving.
6. QA checks production: the API is ready, the migration Job succeeded, the seeded content equals the live site and the portrait URL answers from the bucket.

## What Changes

- `apps/api`: `DatabaseModule` (`KYSELY_RO` for the API, `KYSELY_OWNER` for the migrator), `database.types.ts`, migration `0001-init` (read-only grants, default privileges, `REVOKE ... FROM PUBLIC`), migrations `0002`..`0006` with the content tables of docs/data/schema.md section 3, `/readyz` with the `database` check, log redaction (SR-SEC-4).
- Seed runner (profiles `production | development | ci`, SR-API-9 validators before any write, one transaction with `pg_advisory_xact_lock`, upsert-if-distinct, delete-stale) and the `production` seed data transcribed 1:1 from `apps/web/src/components/*` with a parity test; the portrait URL points to `eobryandev/o/portfolio-eobryandev-2.0/`.
- Migrator = the API image with another entrypoint (`node dist/database/migrator/main.js`, D-221-3); the OCIR repository `portfolio-api-migrator` stays reserved and unused (ADR 0014 amended).
- Ephemeral environment: `postgres:17` with both roles and production grants, migrator (`SEED_PROFILE=ci`), then the API (ADR 0012); CI tests for idempotency, concurrency, rollback on bad data, read-only role denied writes, schema introspection (NFR-M5).
- Infra (`oci-infra`, infra gate): Job `provision-portfolio-ro`; Secrets created imperatively by the owner like palpitai (no sealed-secrets exists in the repo, D-221-2); migrator Job `portfolio-api-migrate` as a sync-wave Job like `palpitai-migrate` (D-221-1); new bucket `eobryandev` (public-read objects, no listing, one prefix per personal project, this one `portfolio-eobryandev-2.0/`, D-221-6) by Terraform after the backup policy is scoped (SEC-002); one-off portrait upload by the owner.
- Pulled from EOB-211 into this story (re-parented, IDs kept): EOB-205, EOB-249, EOB-255, EOB-215. Pulled from the content stories (re-parented): DBA tasks EOB-268..272 (tables + seed rows). The rest of EOB-211 (optimizer hardening EOB-256, Cloudflare rules, EOB-267) stays there.

## Capabilities

### New Capabilities
- `content-seed`: migrations, seed and its validation, roles and privileges, migrator rollout gating, image storage for seeded images, ephemeral validation and production verification.

### Modified Capabilities
- `content-api`: `/readyz` depends on the database and on the applied migrations.

## Impact

- **API contract**: no change (`/readyz` already documents the `database` check).
- **Schema / data**: all tables of schema.md section 3 created now; content stories EOB-230..234 only add endpoints. Migration 0001 fails loudly if the read-only role is missing (D-221-5, DBA review EOB-248).
- **Security**: SR-DB-1..6, SR-SEC-1..4, SR-API-9, SR-NET-2, SR-BKT-1..6. Exceptions to record (Cybersec, EOB-255/EOB-320): SR-K8S-4 (migration code inside the API image, D-221-3) and SR-GO-2 (sync-wave Job, no TTL, D-221-1).
- **Always Free**: migrator 50m / 128Mi under 5 min per API rollout; bucket < 1 MB in the shared 20 GB Object Storage pool (`pg-backups` about 4.5 GB); no new node, volume, LB or paid service; no new OCIR growth (one image).
- **ADRs amended in this change**: 0003/0009 (bucket `eobryandev`, prefix), 0004/0005/0014 (sync-wave migrator Job, migrator = API image, `portfolio-api-migrator` repository reserved and unused).
- **Owner decisions**: D-221-1..4 and D-221-6 decided on 2026-11-29; one confirmation open: prefix spelling `portfolio-eobryandev-2.0/` (default).
