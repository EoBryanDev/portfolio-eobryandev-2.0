# 0002 - Postgres on the existing CNPG cluster pg-main

- Status: accepted (user constraint; DBA decisions D1-D3 and the read-only runtime role accepted by the user on 2026-11-28)
- Date: 2026-11-28

## Context
Content (hero facts, tech stack, career, projects, story passages; story passages removed 2026-12-02, EOB-361) must come from a database (G1). The infra repo already runs a CloudNativePG cluster `pg-main` (ns `databases`, Postgres 17, 1 instance, 10Gi local-path PVC on the node boot volume, Barman backups to OCI Object Storage). The Job `provision-portfolio` created database `eobryandev-portifolio` owned by role `eobryandev_portifolio_app` (CONNECTION LIMIT 20, `statement_timeout = 30s`). Its credential is in Secret `portfolio-db` (ns `databases`).

## Decision
- apps/api uses that database. No new data technology and no Redis: content is tens of rows, and caching happens in the web layer (ADR 0007, docs/data/schema.md section 11).
- **Two roles (least privilege, SEC-005, SR-DB-1..4):**
  - `eobryandev_portifolio_app` (owner, existing): used **only** by the migrator Job (migrations + seed).
  - `eobryandev_portifolio_ro` (new, D2): runtime API. `SELECT` only, `CONNECTION LIMIT 10`, `default_transaction_read_only = on`, `statement_timeout = 5s`, `idle_in_transaction_session_timeout = 10s`, `lock_timeout = 2s`. Platform provisions it in `provision-portfolio.yaml` (infra gate).
  - `REVOKE ALL ON DATABASE "eobryandev-portifolio" FROM PUBLIC` and `REVOKE CREATE ON SCHEMA public FROM PUBLIC` (SEC-006).
- **Connection:** host `pg-main-rw.databases.svc.cluster.local:5432` (FQDN; the short name in `portfolio-db` only resolves in ns `databases`), `sslmode=require` (SR-DB-5). Secrets cannot be referenced across namespaces, so DevOps creates two Secrets in ns `apps` (SR-SEC-1): `portfolio-api` (ro credential, API only) and `portfolio-api-migrator` (owner credential, Job only).
- **Pools:** API max 5 (role limit 10), migrator max 2 (role limit 20); cluster `max_connections=100` is shared with other workloads.
- **Data model decisions (DBA, accepted):**
  - D1: image metadata stored inline on the owning row (`image_url`, `image_alt`, `image_width`, `image_height`, all-or-none), no separate `images` table.
  - D3: `career-entries.period_label` is stored display text (pt-BR), exposed as `period`; `start_date`/`end_date` are kept for ordering and `YearMonth` output.
  - Full DDL, constraints (including `DEFERRABLE INITIALLY DEFERRED` order uniqueness) and seed rules: docs/data/schema.md.
- **Seed** is the source of truth for content (A4, A6): one transaction, `pg_advisory_xact_lock`, upsert by slug, delete items no longer in the seed, run by the migrator after migrations (FR-9).

## Consequences
- Content RPO is effectively zero (reproducible from git); pg-main backups still cover it.
- Single-instance Postgres is a single point of failure; the web fallback (FR-12, ADR 0007) absorbs DB/API downtime.
- A second role and Secret add one rotation procedure (SR-SEC-3); readiness fails loudly on credential drift.
- Always Free: no new storage or compute. The database lives in the existing 10Gi PVC on the node boot volume (the boot volumes stay within the 200 GB block volume allowance); the API adds at most 5 connections.
