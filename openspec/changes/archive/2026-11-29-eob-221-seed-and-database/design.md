## Context

Story EOB-221 (FR-9). Inputs: ADR 0002 (CNPG `pg-main`, two roles), 0003 (public bucket for images; bucket name and prefix amended by D-221-6), 0004 (GitOps topology; `root-app` is always the parent, no per-app Application), 0005 (Kysely + `pg`, programmatic migrations, `KYSELY_RO` / `KYSELY_OWNER`, seed in one transaction with an advisory lock), 0009 (image delivery), 0012 (production only, ephemeral validation), 0014 (OCIR, digest only), docs/data/schema.md sections 3, 6, 8-10A, 12, docs/security/threat-model.md (SR-DB-1..6, SR-SEC-1..4, SR-API-9, SR-GO-2, SR-K8S-4, SR-NET-2, SR-BKT-*), docs/api/openapi.yaml (`/readyz`), docs/architecture/{overview,nfr}.md (NFR-A5/A6, NFR-C4/C7/C8, NFR-M4/M5, NFR-P7, NFR-S7).

Facts read from `oci-infra` (2026-11-29):
- `provision-portfolio.yaml` (ns `databases`, wave 2, `pg-main-app` credentials) creates role `eobryandev_portifolio_app` (`CONNECTION LIMIT 20`, `statement_timeout 30s`) and database `eobryandev-portifolio` owned by it. It sets no password.
- The owner password lives in Secret `portfolio-db` (ns `databases`), created **imperatively** per `k8s/apps/apps/portfolio/README.md` (random password, `ALTER ROLE ... PASSWORD` through `kubectl exec pg-main-1`, `kubectl create secret`). Its `url` uses the short host `pg-main-rw` and no `sslmode`, so it is not usable from ns `apps`.
- palpitai: Secret `palpitai-web` (ns `apps`) is created imperatively from `palpitai-db` (README). There is **no sealed-secrets controller and no `SealedSecret`** anywhere in the repo. Migrations run in Job `palpitai-migrate` (`sync-wave: "1"`, `envFrom: palpitai-web`, image `:latest`, `imagePullPolicy: Always`); a completed Job does not re-run, a new migration needs `kubectl delete job`.
- Waves under `root-app` today: portfolio web, flags, middleware and portfolio-api ServiceAccount/NetworkPolicies `-1`; `portfolio-api` Deployment `0` (`maxUnavailable: 0`); `palpitai-migrate` `1`; postgres provision Jobs `2`; everything else default `0`.
- Buckets in Terraform: only `pg_backups` (`backups.tf`). No images bucket exists (`oci os bucket list`: `pg-backups`, `terraform-state`). The backup service user has `manage objects in tenancy` (SEC-002, EOB-205): it must be scoped before the bucket holds public content.
- Live site content: `apps/web/src/components/{Hero,TechStack,CareerTimeline,ProjectShowcase}.tsx`; the only image is `apps/web/public/hero-me.png` (PNG 2268x2268, 3.8 MB, alt `Mauricio Bryan`). No project has an image. There is no story-passage section on the live site (`PersonaWords` are decorative words, not contract content).

## Goals / Non-Goals

Goals: reproducible content from git (seed = what the live site shows today, portrait included), idempotent and atomic seed, read-only runtime role, migrator that gates the API rollout, all validated in the ephemeral environment and checked in production.

Non-goals: content endpoints (EOB-230..234), web consumption (`FEATURE_CONTENT_API` stays off, EOB-218), image optimizer hardening and `remotePatterns` (EOB-256), Cloudflare rules (EOB-209/207), project images (none today), story passage texts (OQ-2, EOB-236).

## Decisions (Architect, technical)

### D-221-1 Migrator ordering: sync-wave Job like `palpitai-migrate` (owner decision 2026-11-29)
- Job `portfolio-api-migrate` in `k8s/apps/apps/portfolio-api/migrator.yaml`, `argocd.argoproj.io/sync-wave: "-1"`; its ServiceAccount and NetworkPolicy SR-NET-2 at wave `-2`. Not a `PreSync` hook (a hook of `root-app` would run before, and block, every `root-app` sync).
- Difference from palpitai that is required here: the image is pinned by digest (ADR 0014), so every API bump changes `spec.template`, which is immutable on a Job. Without help Argo fails the apply with "field is immutable". The Job therefore carries `argocd.argoproj.io/sync-options: Force=true,Replace=true` (Argo deletes and recreates it when the spec differs). Argo may delete and recreate the Job on every `root-app` sync, not only once per digest; that is safe to re-run (idempotent seed, advisory lock, Kysely migration lock), and no manual `kubectl delete job` is needed. EOB-227 verifies the real behavior (Job UID across two syncs with an unchanged digest).
- Bounds (SR-GO-2 adapted): `activeDeadlineSeconds: 300`, `backoffLimit: 2`, `restartPolicy: Never`, NFR-C4 resources. **No `ttlSecondsAfterFinished`**: Argo self-heal would recreate a TTL-deleted Job and re-run it, and the failed state would disappear. No hook annotations.
- How "a failing migrator stops the rollout" is satisfied, in two layers:
  1. Argo: a failed Job is `Degraded`; Argo does not apply wave `0`, so the `portfolio-api` Deployment keeps the previous ReplicaSet and the previous pods keep serving.
  2. Readiness: `/readyz` of the new API image is 503 until the migration it expects (`EXPECTED_MIGRATION`, a constant checked by a unit test against the migration list) is in `kysely_migration`. Even if a rollout started, `maxUnavailable: 0` keeps the old pods. The check is "expected name present", not "latest equals", so the previous image stays ready after a newer migration (rollback, NFR-A5).
- Residual (accepted by choosing the sync-wave pattern): while the Job is failed, waves `>= 0` of the whole `root-app` sync do not apply (palpitai, provision Jobs, default-wave infra). Mitigation: alert `PortfolioMigratorFailed` = `kube_job_status_failed{job_name=~"portfolio-api-migrate.*"} > 0 or kube_job_status_active{job_name=~"portfolio-api-migrate.*"} > 0` for 10m (survives a Job recreate) (runbook: `git revert` the bump commit; the reverted digest recreates the Job with the previous image, whose migrations are already applied and whose seed succeeds, which unblocks the sync). Cybersec records this and the SR-GO-2 adaptation in EOB-320.

### D-221-2 Secrets: imperative, created by the owner, like palpitai (owner decision 2026-11-29)
The owner asked to reuse the palpitai mechanism, expecting sealed-secrets. Finding: palpitai does **not** use sealed-secrets; its Secrets are created imperatively by the owner from the source Secret in ns `databases` (README). This story reuses exactly that mechanism. Agents never see a value: the owner runs the commands below in their own shell (history off), values go from `kubectl get secret` into a shell variable and straight into `kubectl create secret`, never printed. Passwords use `[A-Za-z0-9]` so the URL needs no encoding.

Step O1 (owner, before EOB-206 is merged): read-only role credential in ns `databases`.
```bash
set +o history
RO_PW=$(tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 32)
kubectl -n databases create secret generic portfolio-db-ro \
  --from-literal=username=eobryandev_portifolio_ro \
  --from-literal=password="$RO_PW" \
  --from-literal=dbname=eobryandev-portifolio \
  --from-literal=host=pg-main-rw.databases.svc.cluster.local \
  --from-literal=port=5432 \
  --dry-run=client -o yaml | kubectl apply --server-side --field-manager=owner -f -
unset RO_PW
```
The role itself is created by the GitOps Job `provision-portfolio-ro` (EOB-206), which reads `portfolio-db-ro.password` through `secretKeyRef` and runs `ALTER ROLE ... PASSWORD :'pw'` with a psql variable, so the password is never on a command line (`kubectl exec` as in the portfolio README would put it in the process list). A new Job name is required because `provision-portfolio` is complete and its template is immutable.

Step O2 (owner, after EOB-206 synced, before EOB-227 is merged): runtime and migrator Secrets in ns `apps` (SR-SEC-1/2, SR-DB-5).
```bash
set +o history
H=pg-main-rw.databases.svc.cluster.local:5432/eobryandev-portifolio
Q='sslmode=require&uselibpqcompat=true'
RO_PW=$(kubectl -n databases get secret portfolio-db-ro -o jsonpath='{.data.password}' | base64 -d)
kubectl -n apps create secret generic portfolio-api \
  --from-literal=DATABASE_URL="postgresql://eobryandev_portifolio_ro:$RO_PW@$H?$Q" \
  --dry-run=client -o yaml | kubectl apply --server-side --field-manager=owner -f -
OWN_PW=$(kubectl -n databases get secret portfolio-db -o jsonpath='{.data.password}' | base64 -d)
kubectl -n apps create secret generic portfolio-api-migrator \
  --from-literal=DATABASE_URL="postgresql://eobryandev_portifolio_app:$OWN_PW@$H?$Q" \
  --dry-run=client -o yaml | kubectl apply --server-side --field-manager=owner -f -
unset RO_PW OWN_PW H Q
```
Server-side apply with `--field-manager=owner` is mandatory: client-side `kubectl apply` would copy the full Secret data into the annotation `kubectl.kubernetes.io/last-applied-configuration`, readable with `kubectl describe secret`. Keys: `portfolio-db-ro` = `username,password,dbname,host,port`; `portfolio-api` and `portfolio-api-migrator` = `DATABASE_URL` only. `uselibpqcompat=true` makes `sslmode=require` mean "encrypt, do not verify the CA" as in libpq (recent `pg-connection-string` otherwise treats `require` as `verify-full` and fails on the CNPG self-signed CA); EOB-217 verifies this on the pinned `pg` version, fallback is an explicit `ssl` option. Rotation: SR-SEC-3 (re-run O1/O2 for the role, then `kubectl -n apps rollout restart deployment/portfolio-api`). The runbook goes into `k8s/apps/apps/portfolio-api/README.md`. Tasks waiting for the owner: EOB-206 (O1 before merge), EOB-227 (O2 before merge), EOB-215 (upload), EOB-249 (real `terraform plan` and apply).

### D-221-3 Migrator image: the API image with another entrypoint (owner decision 2026-11-29)
- The Job uses the same `images[]` entry and digest as the Deployment. distroless `nodejs24` has `ENTRYPOINT ["/nodejs/bin/node"]`, so the Job only overrides `args` (= `CMD`), no shell: `args: ["--max-old-space-size=160", "--import", "./dist/observability/otel.js", "dist/database/migrator/main.js"]`.
- Verified in `apps/api/Dockerfile`: the runtime stage copies all of `dist/` (tsc compiles all of `src/**` except specs) and the production `node_modules`; `kysely` and `pg` are runtime dependencies, so migrations (`dist/database/migrations`), seed data and the migrator entrypoint are present. Migrations use a static provider (an imported list), not `FileMigrationProvider`, so no directory scan and no path config at runtime.
- Consequences: one image, one digest, one bump in `api-deploy.yml` (no workflow change for the migrator); API and migrator always come from the same commit, so `EXPECTED_MIGRATION` and the seed always match. OCIR repository `portfolio-api-migrator` is reserved and unused (ADR 0014 amended); no extra OCIR storage. The API process never imports the migrator code (a unit test asserts `AppModule` does not import `src/database/migrator` or `src/database/seed`) and has only the read-only credential, so the extra code cannot change anything. This is an exception to SR-K8S-4 / ADR 0005 rule "the runtime image has no migration code path", recorded in docs/security/exceptions.md by Cybersec (EOB-255/EOB-320). Image size stays within NFR-C7 (250 MB; seed data is a few KB).

### D-221-4 Production seed = the live site today, portrait included (owner decision 2026-11-29)
- `apps/api/src/database/seed/data/production/*.ts` (one file per table) transcribe `apps/web/src/components/*.tsx` at the story base commit 1:1. A parity test reads those component files as text and asserts every seeded text, label, period and link appears there, and that the counts match (1 profile, 3 career entries, 3 categories / 19 skills, 5 projects, 0 passages).
- Assumptions (from what the site shows; no invented content):
  - Profile `main`: location `Itu, São Paulo, Brasil.`, role `Desenvolvedor Fullstack` (shown uppercase by CSS), portrait = `hero-me.png` re-encoded (below), alt `Mauricio Bryan`.
  - Career: `role-senior` (`Dez 2022 - Atualmente`), `edu-eng` primary (`2022 - 2025`, Cruzeiro do Sul, end 2025-12, Hero label `Engenharia de Software, Cruzeiro do Sul 2025`), `edu-senai` (`2020 - 2022`); other fields exactly as in `CareerTimeline.tsx`. This settles schema.md section 10 issue 1 with the component values.
  - Tech stack: categories `fullstack`, `devops`, `softskills` (LAYERS/TERMINAL/USERS), 19 skills, levels Avançado/Intermediário/Básico mapped to ADVANCED/INTERMEDIATE/BASIC.
  - Projects: the 5 of `ProjectShowcase.tsx` in order, `is_featured` for the first two, no images. `project-synit.githubUrl` `''` -> NULL (the site hides an empty link). `project-aesthetic.liveUrl` stays `https://example.com/` because the live site shows it (the owner can change it later by a seed PR; it passes the `https` rule).
  - Story passages: none (empty table is valid).
- `development` and `ci` profiles reuse the production data plus `dev-` passages; the runner refuses any `dev-` slug in `production`.
- Portrait: the same image, re-encoded so the bucket original respects ADR 0003 / NFR-P7 (<= 500 KB): WebP, metadata stripped (SR-BKT-5), longest side 1600 px (the page renders at most `h-svh`, about 1100 px at DPR 2 is covered by the optimizer), quality 85, alpha kept. Produced by `scripts/assets/prepare-image.mjs` (uses the `sharp` already in the workspace; no new library), which prints width, height, byte size and the first 8 hex of the SHA-256. Key: `portfolio-eobryandev-2.0/profile/main.<hash8>.webp` (D-221-6; schema.md section 6 `<kind>/<slug>.<hash8>.<ext>` below the project prefix; a new image gets a new key).
- Upload (EOB-215, owner, personal OCI identity, never in CI, no credentials in git), documented in `scripts/assets/README.md`:
  `oci os object put --bucket-name eobryandev --namespace axidysriu3ae --name portfolio-eobryandev-2.0/profile/main.<hash8>.webp --file out/main.<hash8>.webp --content-type image/webp --no-overwrite`
- Seed URL: `${ASSETS_BASE_URL}profile/main.<hash8>.webp`, with `ASSETS_BASE_URL=https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` (D-221-6; non-secret, set as plain env on the Job and in the ephemeral compose). The seed does not fetch the URL; QA checks it in production.

### D-221-5 Read-only grants in migration 0001 fail when the role is missing
schema.md section 8 item 2 wrote the grants inside `IF EXISTS (role)` for the case "ro role not approved". NFR-S7 now makes the role mandatory, so 0001 raises `ro role eobryandev_portifolio_ro missing` instead of skipping; a silent skip would leave a production API that cannot read. CI and the ephemeral compose create both roles. DBA confirms in EOB-248.

### D-221-6 Bucket `eobryandev` with one prefix per project (owner decision 2026-11-29)
- One new bucket `eobryandev` in `us-phoenix-1` (namespace `axidysriu3ae`, the same tenancy as OCIR) is the home for public assets of all the owner's personal projects; this project writes only below `portfolio-eobryandev-2.0/` (the exact repository name). A future project adds its own prefix, never a new bucket. This replaces the name `portfolio-assets` and the key prefix `portfolio/` of ADR 0003 / 0009 (amendments in this commit; SR-IMG-1 `remotePatterns.pathname` becomes `/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/**`, applied by EOB-256).
- Public read is a bucket-level setting: `ObjectReadWithoutList` makes **every** object in `eobryandev` world-readable (listing denied, no PARs). Rule: only public-by-design assets (published images) are stored there, never backups, exports, Terraform state or private files; `pg-backups` and `terraform-state` stay private and separate. The SR-BKT-6 periodic check lists the bucket as the owner and flags any key outside a known project prefix.
- A prefix is not a security boundary: anyone who can write to the bucket can write every project's prefix. Writers stay limited to the owner's personal identity (SR-BKT-2), and EOB-205 scopes the backup service user to `pg-backups` before the bucket holds anything (SEC-002).
- Exact allowed URL prefix for the seed (and the value of `ASSETS_BASE_URL`): `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` (format of ADR 0003 output `https://objectstorage.<region>.oraclecloud.com/n/<namespace>/b/<bucket>/o/`). One test asserts that this value, the Terraform output plus prefix, the upload command in `scripts/assets/README.md` and the web `remotePatterns` agree (cross-check lesson from EOB-214).
- Always Free: shared 20 GB Object Storage pool, `pg-backups` about 4.5 GB; this project adds one WebP (expected 150-300 KB, cap 500 KB) plus at most one previous version for 30 days, < 1 MB. Requests: a few uploads; reads only by the web optimizer later (ADR 0009).

### T1. Data layer (EOB-217)
- `src/database/database.module.ts`: `DatabaseModule.forReadOnly()` provides `KYSELY_RO` (pool `max 5`, `connectionTimeoutMillis 1000`, `idleTimeoutMillis 30000`, `application_name=portfolio-api`); `DatabaseModule.forOwner()` provides `KYSELY_OWNER` (`max 2`, `application_name=portfolio-api-migrate`). Both `Kysely<IDatabase>` over `pg.Pool`, destroyed in `onApplicationShutdown`. `AppModule` imports only `forReadOnly()`.
- `env.ts`: `DATABASE_URL` required (validated as `postgres(ql)://`, never logged); boot log prints host and database only (SR-SEC-4, redactor unit test strips `connectionString`, `password` and URLs from `pg` errors).
- `src/database/database.types.ts`: `IDatabase` + one `I<Name>Table` per table (schema.md section 3).
- Transaction helper per schema.md section 10A: `ITransactionRunner.readSnapshot(fn)` = `REPEATABLE READ, READ ONLY` with `SET LOCAL statement_timeout='5s'` and `idle_in_transaction_session_timeout='10s'`.
- `/readyz`: `SELECT 1` and `SELECT 1 FROM kysely_migration WHERE name = $1` with a 500 ms timeout; 200 `{"status":"ok","checks":{"database":"ok"}}`, else 503 `{"status":"error","checks":{"database":"error"}}`; pool exhaustion or timeout -> 503, never waiting. `@opentelemetry/instrumentation-pg` added to the preload (announced in EOB-214 T7).

### T2. Migrations
`src/database/migrations/` with a static provider: `0001-init` (`SET LOCAL lock_timeout='5s'`; D-221-5 grants on schema, tables and `kysely_migration`/`kysely_migration_lock`; `ALTER DEFAULT PRIVILEGES FOR ROLE eobryandev_portifolio_app ... GRANT SELECT ON TABLES`; `REVOKE ALL ON DATABASE ... FROM PUBLIC`, `REVOKE CREATE ON SCHEMA public FROM PUBLIC`, `GRANT CONNECT` to both roles), `0002-career-entries`, `0003-profiles`, `0004-tech-stack`, `0005-projects`, `0006-story-passages` (DDL of schema.md section 3 pasted 1:1, one concern per file, each with `down`). Bookkeeping table names are the Kysely defaults. Kysely's own lock table serializes concurrent migrators.

### T3. Seed runner (EOB-254)
- `src/database/seed/`: `ISeeder<TRow>` (table, key, rows for a profile, `clearFlags`, `upsert`, `deleteStale`), a registry in fixed order (career -> profiles -> tech categories -> skills -> projects -> passages), `TSeedProfile = 'production' | 'development' | 'ci'` from `SEED_PROFILE` (required, no default).
- Phase 1, validation of all rows of all seeders before opening the transaction (fails the Job with a list of `table/slug/field: rule`, values never echoed): slug format; contract lengths; NFC normalization; `''` -> NULL; `sort_order` contiguous 1..N; at most one primary, `EDUCATION` with summary; passages <= 20; `start <= end`; links `null` or absolute `https://` (URL parser, no credentials, no whitespace); image URL starts with the exact `ASSETS_BASE_URL` (D-221-6, ends in `/o/portfolio-eobryandev-2.0/`; the runner refuses to start if `ASSETS_BASE_URL` does not match `^https://objectstorage\.[a-z0-9-]+\.oraclecloud\.com/n/[a-z0-9]+/b/eobryandev/o/portfolio-eobryandev-2\.0/$`), the remainder matches `^[a-z0-9-]+/[a-z0-9-]+\.[0-9a-f]{8}\.(webp|avif|png|jpe?g)$` (no `..`, no `%`, no query), ends in `.webp|.avif|.png|.jpg|.jpeg`, all four image fields or none; plain text: reject `<` followed by a letter, `/`, `!` or `?`, and any control character (`\p{Cc}`) except `\n`; `dev-` slug in `production` rejected.
- Phase 2, one transaction (`READ COMMITTED`): `SET LOCAL synchronous_commit = on`; `SET LOCAL lock_timeout = '120s'`; `SELECT pg_advisory_xact_lock(<fixed bigint constant>)` (a concurrent run waits here); `SET LOCAL lock_timeout = '5s'`; per seeder: clear stale flags, `INSERT ... ON CONFLICT (key) DO UPDATE ... WHERE (cols) IS DISTINCT FROM (EXCLUDED cols)` (sets `updated_at` only on change), `DELETE ... WHERE key <> ALL(seed keys)`; `COMMIT` (deferred `sort_order` uniqueness checked here). Any error -> `ROLLBACK`, exit code 1. Logs: counts inserted/updated/deleted per table.
- `src/database/migrator/main.ts`: `createApplicationContext(MigratorModule)` with `forOwner()`; `migrateToLatest` (fail on any error) -> seed -> exit 0; `--down` flag only for CI tests.

### T4. Images and CI (EOB-265, EOB-266)
- No new Dockerfile target (D-221-3). `api-image.yml` image checks add: `dist/database/migrator/main.js` present; the container started with the migrator args against the CI Postgres exits 0.
- `tests/e2e/compose.ephemeral.yaml`: `postgres:17` (pinned by digest) with `tests/e2e/db/init.sql` reproducing `provision-portfolio` + `provision-portfolio-ro` (both roles, limits, role settings SR-DB-3); `migrator` service = the PR API image with the migrator args, `SEED_PROFILE=ci`, owner URL; `api` with the ro URL and `depends_on: migrator: condition: service_completed_successfully`. CI uses `sslmode=disable` (local container); production TLS is checked by QA.
- Integration tests (Vitest, CI `postgres:17` service): up -> down -> up on empty and on seeded DB (NFR-M5 introspection of constraint names, deferrability, partial index, and `IDatabase` keys); seed twice = zero changed rows and identical `updated_at`; two concurrent seeds: the second waits (observed lock wait) and changes nothing; bad data matrix (foreign image host, `http://` link, `javascript:` link, `<script>` / `<b>` text, `\u0007` in text) -> exit 1 and a byte-identical table dump before/after; constraint failure mid-transaction (duplicate `sort_order` at COMMIT) -> nothing written; read-only role: `INSERT/UPDATE/DELETE/TRUNCATE/CREATE TABLE/CREATE TEMP` denied, `SELECT` allowed, `default_transaction_read_only` on (SR-DB-6); `/readyz` 503 before migration and 200 after.

### T5. Infra (`oci-infra`)
- EOB-206: `k8s/apps/infra/postgres/manifests/provision-portfolio-ro.yaml` (wave 2, `pg-main-app` credentials, `secretKeyRef portfolio-db-ro/password`): `CREATE ROLE eobryandev_portifolio_ro LOGIN NOINHERIT CONNECTION LIMIT 10` if missing, `ALTER ROLE ... PASSWORD :'pw'`, `ALTER ROLE ... IN DATABASE "eobryandev-portifolio" SET default_transaction_read_only=on, statement_timeout='5s', idle_in_transaction_session_timeout='10s', lock_timeout='2s'` (SR-DB-3). Grants stay in migration 0001.
- EOB-227: `migrator.yaml` (Job, ServiceAccount `portfolio-api-migrate` with `imagePullSecrets: ocir-pull`, `automountServiceAccountToken: false`, SR-K8S-1/2 security context, `envFrom: portfolio-api-migrator`, env `SEED_PROFILE=production`, `ASSETS_BASE_URL`, `OTEL_SERVICE_NAME=portfolio-api-migrate`), NetworkPolicy SR-NET-2 (pod label `app: portfolio-api-migrate`; ingress none; egress DNS + pg-main 5432); `api.yaml` `envFrom: portfolio-api`; README runbook (D-221-2); PrometheusRule `PortfolioMigratorFailed` = `kube_job_status_failed{job_name=~"portfolio-api-migrate.*"} > 0 or kube_job_status_active{job_name=~"portfolio-api-migrate.*"} > 0` for 10m (survives a Job recreate). Acceptance: two `root-app` syncs with an unchanged digest keep the same Job UID; if the UID changes, choose between a digest-derived Job name and the app-level `ApplyOutOfSyncOnly=true` and put that choice in "Decisions for the owner". Validated by `kustomize build`, schema and Trivy config; image name and namespace cross-checked against `api-deploy.yml` (`OCIR_REGISTRY`/`OCIR_NAMESPACE`) and the existing `images[]` entry.
- EOB-249: `terraform/modules/oci/public-assets.tf`, resource `oci_objectstorage_bucket.eobryandev` (name `eobryandev`, D-221-6) per ADR 0003 (`access_type = "ObjectReadWithoutList"`, Standard, auto-tiering disabled, versioning + 30-day previous-version lifecycle with the objectstorage service policy, no PAR, no CORS), output `public_assets_base_url` (`https://objectstorage.us-phoenix-1.oraclecloud.com/n/<ns>/b/eobryandev/o/`); the project prefix is appended by consumers. Lesson from OCIR `is_immutable`: `terraform validate` does not catch API-side rejections, so the gate requires a **real `terraform plan` run by the owner** (and the apply result) before EOB-255 signs off. Depends on EOB-205.
- Always Free: see D-221-6 (< 1 MB of the shared 20 GB pool); no paid feature.

### Rollout order (first deploy)
1. EOB-205 merged and applied (backup policy scoped), then EOB-249 plan + apply (owner), EOB-255 review, EOB-215 upload (owner).
2. O1 (owner), then EOB-206 merged: `provision-portfolio-ro` runs.
3. O2 (owner), then EOB-227 merged: API gets `envFrom: portfolio-api` (the running EOB-214 image ignores it); the Job runs with the current API digest only after that digest contains the migrator, so EOB-227 is merged **after** the feature PR reached `main` and `api-deploy.yml` bumped the DB-enabled digest. Until then the new API image would not be ready (no Secret wiring), so the feature->main merge and EOB-227 are done in one window: merge feature -> bump commit -> merge EOB-227 within minutes; the old pods keep serving meanwhile (`maxUnavailable: 0`).
4. EOB-275 production check.

### Handoff to the content stories (EOB-230..234)
- Tables and production content already exist; those stories add only use cases, controllers, contract tests and web components. No new migration is needed unless a story changes the schema (expand/contract, numbered in merge order).
- Inject `KYSELY_RO` only; repositories follow ADR 0005 naming (`<name>.repository.ts` port, `kysely-<name>.repository.ts` adapter, `database.types.ts` types); multi-query responses use `ITransactionRunner.readSnapshot` (schema.md section 10A rules 1-6).
- The runtime role is read-only in every environment (CI and ephemeral included): any write attempt fails with `permission denied`.
- Content changes are seed PRs (`data/production/*.ts` + parity test); a new image = new key uploaded by the owner first.
- `/readyz` already includes the database; `EXPECTED_MIGRATION` must be bumped by any story that adds a migration (unit test enforces it).

## Risks / Trade-offs
- Failed migrator blocks the rest of the `root-app` sync (D-221-1): bounded by alert + revert runbook.
- Migration code in the API image (D-221-3): no owner credential in the API pod; exception recorded.
- Imperative Secrets drift from their sources (SR-SEC-3 residual): readiness fails loudly; QA checks it.
- `example.com` live URL is seeded because the site shows it today (owner can replace it by a seed PR).

## Decisions for the owner
1. Confirm the prefix spelling `portfolio-eobryandev-2.0/` (the exact repository name; the owner's message wrote `portifolio`, which looks like the same typo as the database name). Default if not answered: `portfolio-eobryandev-2.0/`. Changing it later means re-uploading and a seed PR.

2. Only if EOB-227 shows the Job UID changing on unchanged-digest syncs: digest-derived Job name vs app-level `ApplyOutOfSyncOnly=true` (decided then, not now).

Nothing else is open. D-221-1 (sync-wave Job), D-221-2 (imperative Secrets like palpitai; note: palpitai does not use sealed-secrets), D-221-3 (reuse the API image) and D-221-4 (seed = live site, portrait in the bucket) and D-221-6 (bucket `eobryandev`, prefix per project) were decided by the owner on 2026-11-29. The owner actions are the gates already listed: O1, O2, the Terraform plan/apply of EOB-249, and the portrait upload EOB-215.
