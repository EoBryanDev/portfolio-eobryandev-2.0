# Architecture overview - Dynamic portfolio via API

Epic P-EOB-5. Scope: docs/scope/dynamic-portfolio-api.md. Contract: docs/api/openapi.yaml. NFRs: docs/architecture/nfr.md. Threat model: docs/security/threat-model.md. Data model: docs/data/schema.md.

Decision status (2026-11-28):
- Accepted (all ADRs): 0001 monorepo, 0002 Postgres + read-only role + DBA D1-D3, 0003 public bucket, 0004 GitOps topology, 0005 Kysely + `pg` (up/down migrations via the Kysely Migrator), 0006 Vitest + unplugin-swc, 0007 server fetch / revalidate 300 s / stale-on-error, 0008 cluster-internal API + NetworkPolicies, 0009 Next image optimizer with SR-IMG-0..6, 0010 header versioning `X-API-Version`, 0011 origin lockdown via OCI security list limited to Cloudflare IP ranges (infra gate to apply), 0012 production-only with ephemeral validation, 0013 CSP. 0014 OCIR as the image registry, private repos (supersedes the GHCR part of 0004; images `<region-key>.ocir.io/<ns>/portfolio-{web,api,api-migrator}`).

Hard constraint: everything fits the OCI Always Free plan (section 10).

## 1. Context

```
 Visitor browser
      |  HTTPS  eobryandev.synit.top  (Cloudflare proxied: cache, free WAF ruleset, 1 rate-limit rule)
      v
 OCI flexible LB 10 Mbps (TCP 80/443; ADR 0011 restricts the source to Cloudflare)
      -> Traefik (websecure, InFlightReq) -> IngressRoute portfolio-web
      |
 +-----------------------------  K3s, namespace apps  ------------------------------+
 |  portfolio-web (Next.js 16 patched, standalone, :3000)                            |
 |    - Server Components fetch content, data cache 300 s, stale-on-error (ADR 0007) |
 |    - /_next/image optimizes bucket images, hardened (ADR 0009)                    |
 |        | http://portfolio-api.apps.svc.cluster.local  + header X-API-Version: 1   |
 |        v  (NetworkPolicy: only web -> api:3001)                                   |
 |  portfolio-api (NestJS, :3001, ClusterIP only, ADR 0008)  -- ro role -->          |
 |  portfolio-api-migrate (Argo PreSync Job: migrations + seed)  -- owner role -->   |
 +-----------------------------------------------------------------------------------+
      |  sslmode=require                         |
      v                                          v
 CNPG pg-main (ns databases)              OCI Object Storage bucket portfolio-assets
 db eobryandev-portifolio                 (public objects, no listing; ADR 0003)
 OTLP -> otel-collector (ns monitoring) -> Prometheus / Tempo / Loki -> Grafana
```

## 2. Delivery order (prerequisites first)

0. **Hotfix SEC-001 (separate feature, before the epic):** upgrade `next` (+ `eslint-config-next`) to a release with no open high/critical advisory (16.4.1 or later at scan time), `sharp` to 0.35.5 or later, `postcss` to 8.5.18 or later, on the current single-app repo; redeploy. ADR 0009 is conditional on it, and no production promotion in this epic happens before it is closed.
1. Infra preparation (infra gate, can run in parallel with 2-3): SEC-002 backup policy scoping -> bucket `portfolio-assets` (ADR 0003); read-only role + `REVOKE ... FROM PUBLIC` (ADR 0002); ADR 0011 security-list change (affects all apps).
2. F1 Monorepo foundation (ADR 0001), including per-app Dockerfiles, CI scans (SR-CI-*), `.dockerignore`, removal of the unused `@splinetool/react-spline`, and the ephemeral validation workflow (ADR 0012).
3. F2 API and DB foundation (Kysely, ADR 0005): Nest skeleton, `DatabaseModule` with `KYSELY_RO` / `KYSELY_OWNER`, versioning middleware, 405 middleware, problem filter, migrations, seed runner, health.
4. F9 Deploy and environment wiring: manifests, Secrets, NetworkPolicies, PSA labels, flags ConfigMap, dashboards and alerts.
5. F4 Hero, F5 Tech stack, F6 Career, F8 Story section (behind `FEATURE_STORY_SECTION`). Seed finalization is blocked on the passage texts (OQ-2).
6. F7 Projects with bucket images (needs step 1's bucket and uploaded images).

## 3. Repository layout (ADR 0001)

```
apps/web/                 moved from root (src/, public/, next.config.ts, vitest config)
  src/lib/content/        server-only content client (sends X-API-Version: 1), types, fallback helpers
  src/lib/flags.ts        reads FEATURE_* env vars at runtime
  src/app/healthz/route.ts, src/app/readyz/route.ts   (never call the API)
apps/api/
  src/main.ts             OTel first import, bodyParser off, header versioning, JSON logger
  src/common/             method-guard middleware (405), api-version middleware (400), problem filter, request-id
  src/modules/<context>/  hero, tech-stack, career, projects, story, health
    <name>.controller.ts  GET handlers only, @Version('1')
    get-<name>.usecase.ts business rules (ordering, hero education derivation, version -> mapper)
    <name>.repository.ts  interface I<Name>Repository (port, returns entities)
    kysely-<name>.repository.ts  class Kysely<Name>Repository (Kysely queries + row -> entity mapping)
    <name>.entity.ts      domain entity class (no DB types)
  src/database/           database.module.ts (KYSELY_RO, KYSELY_OWNER), database.types.ts (IDatabase, I<Name>Table),
                          migrations/NNNN-<slug>.migration.ts (up/down), seed/portfolio.seed.ts (profiles: production, ci)
  Dockerfile              targets: runtime, migrator
packages/api-types/       TS types matching openapi.yaml
turbo.json, pnpm-workspace.yaml, biome.json (root)
```

Naming follows docs/rules/coding.md: kebab-case files with role suffixes, `I`-prefixed interfaces, `T`-prefixed types, explicit return types, OOP for use cases and repositories, functional React.

## 4. API design

- Read-only: one `GET` per content context (`/hero`, `/tech-stack`, `/career`, `/projects`, `/story-passages`) with no path prefix, plus `/healthz` and `/readyz`.
- Request pipeline: method guard (405 for anything except GET/HEAD/OPTIONS on any path) -> `X-API-Version` validation (absent = `1`; malformed or unsupported = 400 problem with `supportedVersions`) -> routing (404) -> controller -> use case (selects the version's mapper) -> repository. Health endpoints are version-neutral.
- Responses: explicit DTO mappers (allowlist), `X-API-Version` and `Vary: X-API-Version` echoed, `ETag` + `Cache-Control: public, max-age=60`, `X-Content-Type-Options: nosniff`, no `X-Powered-By`, no CORS.
- Separate endpoints per section keep failures independent (FR-12).
- Hero education is derived in `get-hero.usecase.ts` from the career entry of type `EDUCATION` marked primary: one data source for the Hero and the timeline (FR-1, FR-5). Resolved content: the single education source is "Engenharia de Software, Cruzeiro do Sul, 2025" (user decision); the CEUNSP entry no longer exists in the seed.
- Transactions: `/hero` and `/tech-stack` read in one `REPEATABLE READ READ ONLY` transaction (or one statement); the seed runs in one transaction with an advisory lock and deferred order constraints, using Kysely `db.transaction().setIsolationLevel(...).setAccessMode(...)` through an `ITransactionRunner` port owned by the use case (ADR 0005, docs/data/schema.md).
- Errors: RFC 9457 problem+json from one filter; DB connection errors map to 503 with `Retry-After`.
- Logging: Nest built-in `ConsoleLogger` with `json: true`; OpenTelemetry SDK with auto-instrumentations.

## 5. How the web consumes the API (ADR 0007)

1. `app/page.tsx` (Server Component) starts the five section fetches in parallel via `src/lib/content/` (reads `API_BASE_URL`, sends `X-API-Version: 1`).
2. Each fetch is cached for `CONTENT_REVALIDATE_SECONDS` (300). The cached function throws on error so the last good data stays; the caller turns an error with no cached value into an unavailable state.
3. Plain props go to the existing `'use client'` components (GSAP unchanged). `iconKey` -> lucide map and skill-level enum -> pt-BR label map live in the web.
4. `SectionUnavailable` (pt-BR copy by the Designer) for failed sections; the story section is hidden with zero passages or when `FEATURE_STORY_SECTION` is off.
5. Page order: Hero, PersonaWords, StorySection (new), TechStack, CareerTimeline, ProjectShowcase.
6. The home route is rendered on first request, not at build time.
7. Headers: CSP per ADR 0013 (report-only first), SR-HDR-2 set.

## 6. Images (ADR 0003, ADR 0009)

- The owner uploads stripped, compressed images (explicit raster content type) to `portfolio/<kind>/<slug>.<ext>`; the seed stores URL, alt, width and height inline (DBA D1).
- `next.config.ts`: a single `remotePatterns` entry for the bucket path, `maximumRedirects: 0`, SVG off, bounded sizes/qualities, long `minimumCacheTTL`, cache dir on an emptyDir.
- `portrait: null` -> bundled `/hero-me.png`; project `image: null` -> "Sem Imagem" placeholder; load error -> hidden without layout shift.

## 7. Kubernetes wiring (infra repo: web in `k8s/apps/apps/portfolio/`, API and migrator in `k8s/apps/apps/portfolio-api/`, both rendered by `root-app`)

| Object | Notes |
|---|---|
| Deployment `portfolio-web` | probes `/healthz` / `/readyz`; env below; `envFrom` ConfigMap `portfolio-flags`; emptyDirs `/tmp` and `.next/cache`; sync wave 1 |
| Deployment `portfolio-api` | image `portfolio-api`; port 3001; `envFrom` Secret `portfolio-api` (ro role); probes; sync wave 0 |
| Service `portfolio-api` | ClusterIP 80 -> 3001 |
| Job `portfolio-api-migrate` | image `portfolio-api-migrator`; `envFrom` Secret `portfolio-api-migrator` (owner role); Argo PreSync, `BeforeHookCreation`, `activeDeadlineSeconds: 300` |
| NetworkPolicies | `portfolio-api`, `portfolio-api-migrate`, `portfolio-web` per SR-NET-1..3 |
| ConfigMap `portfolio-flags` | `FEATURE_STORY_SECTION`, `FEATURE_CONTENT_API` (GitOps-toggled; ADR 0012) |
| Middleware `portfolio-inflight` | Traefik `InFlightReq` (amount 50) on the web IngressRoute |
| ServiceAccounts | one per workload, `automountServiceAccountToken: false`, no RBAC |
| IngressRoute | web only; no API route |

All three workloads use the SR-K8S-1 `securityContext`. Images are referenced by digest only (OCIR tags are mutable, ADR 0014); `:latest` is no longer pushed.

### Environment variables

| App | Variable | Value / source | Build or runtime |
|---|---|---|---|
| web | `API_BASE_URL` | `http://portfolio-api.apps.svc.cluster.local` | runtime (server-only, never `NEXT_PUBLIC_`) |
| web | `API_VERSION` | `1` (sent as `X-API-Version`) | runtime |
| web | `API_TIMEOUT_MS` | `1500` | runtime |
| web | `CONTENT_REVALIDATE_SECONDS` | `300` (0 in the ephemeral environment) | runtime |
| web | `FEATURE_STORY_SECTION`, `FEATURE_CONTENT_API` | ConfigMap `portfolio-flags` | runtime |
| web | `ASSETS_BASE_URL` | bucket public base URL (TF output; non-secret) | build arg (remotePatterns are build-time) |
| web, api | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=production` | Deployment env | runtime |
| api | `DATABASE_URL` | Secret `portfolio-api`: ro role, host `pg-main-rw.databases.svc.cluster.local`, `sslmode=require` | runtime |
| api | `PORT=3001`, `NODE_ENV=production`, `LOG_LEVEL=info`, `DB_POOL_MAX=5` | Deployment env | runtime |
| migrator | `DATABASE_URL` | Secret `portfolio-api-migrator` (owner role) | runtime |
| migrator | `DB_POOL_MAX=2`, `SEED_PROFILE=production`, `ASSETS_BASE_URL` (seed URL validation) | Job env | runtime |

## 8. Build, CI and validation (app repo)

- Per-app multi-stage Dockerfiles built from the repo root with `turbo prune <app> --docker`; Node 24: `node:24-*-slim` builder and `gcr.io/distroless/nodejs24` runner, both pinned by digest (EOB-210 decision D-210-3, SEC-014: no shell, npm, corepack or yarn in the runner; `preStop` uses the native Kubernetes `sleep` action); non-root uid 1001; `linux/arm64` on free `ubuntu-24.04-arm` runners (public repo). The Next standalone server runs `apps/web/server.js`; the `@img/sharp-linux-arm64` binary is verified in the image.
- Workflows (actions pinned by SHA, top-level `permissions: contents: read`):
  - `ci.yml` on `pull_request` (no secrets): `pnpm turbo run lint test build --filter=...[origin/<base>]`; SCA, SAST (CodeQL, EOB-210 D-210-4), secret scan (gitleaks); Trivy image scan (fixable HIGH/CRITICAL) and SBOM in the shared `web-image.yml`; Postgres service for integration tests.
  - `ephemeral.yml` on story PRs: docker compose environment and QA suite (ADR 0012); artifacts linked in Linear.
  - `web-deploy.yml` / `api-deploy.yml` on push to `main`, path filters `apps/<app>/**`, `packages/**`, `pnpm-lock.yaml`, `turbo.json`, `package.json`, the workflow file. They build, scan the image, push by SHA and bump the matching `images[]` entry. They share `concurrency: gitops-portfolio`, run `git pull --rebase`, use the fine-grained `INFRA_PAT` behind a GitHub environment, and assert the diff touches only `kustomization.yaml`.
- Delivery-system mapping (ADR 0012): `gitops-promote staging` is **not applicable**. Story = ephemeral validation, then PR merge into the feature branch. Feature = merge to `main`, Cybersec gate, production gate, `gitops-promote prod`, production smoke test. `.delivery-system` should gain `staging=none` and `gitops_update_cmd` (DevOps).

## 9. Required infra-repo changes (DevOps / Platform; repo `EoBryanDev/oci-infra`; every apply needs the infra gate)

1. **SEC-002** `terraform/modules/oci/backups.tf`: scope the backup service policy to the `pg-backups` bucket; verify a base backup and WAL archive after apply. Must land before the new bucket holds content.
2. **Bucket** `terraform/modules/oci/portfolio-assets.tf`: `oci_objectstorage_bucket.portfolio_assets` (`ObjectReadWithoutList`, Standard tier, `auto_tiering = "Disabled"`, versioning on), `oci_objectstorage_object_lifecycle_policy` (delete previous versions after 30 days), IAM policy for the Object Storage service to run lifecycle, variable `portfolio_assets_bucket`, output `portfolio_assets_base_url` re-exported at the root. No PARs. Cybersec reviews the plan.
3. **Origin lockdown** (ADR 0011, accepted): `network.tf` security list 80/443 limited to `cloudflare_ip_ranges` (option A), affecting all apps; scheduled monthly `terraform plan` for drift.
4. **DNS:** none.
5. **Postgres** `k8s/apps/infra/postgres/manifests/provision-portfolio.yaml`: role `eobryandev_portifolio_ro` with grants and settings (ADR 0002, SR-DB-2/3), `REVOKE ALL ON DATABASE ... FROM PUBLIC`, `REVOKE CREATE ON SCHEMA public FROM PUBLIC`; Secret `portfolio-db-ro` in ns `databases` (imperative).
6. **App manifests** `k8s/apps/apps/portfolio/`: split into `web.yaml`, `api.yaml`, `migrate.yaml`, `network-policies.yaml`, `flags.yaml`, `middleware.yaml`; API and migrator manifests and their `images:` (`portfolio-api`, `portfolio-api-migrator`, OCIR, digest only) go in `k8s/apps/apps/portfolio-api/kustomization.yaml` instead (EOB-228, ADR 0004); switch web probes; add web env; add the security contexts.
7. **Argo:** `root-app` is always the parent (ADR 0004 detail 1, owner decision 2026-11-29). `apps/portfolio` and `apps/portfolio-api` are rendered through `k8s/apps/kustomization.yaml`; there is no app Application or AppProject (SR-GO-1 becomes a Cybersec residual). Only infra components such as `pg-main` have their own Application.
8. **Secrets in ns `apps`** (imperative, README procedure SR-SEC-2): `portfolio-api` (ro URL) and `portfolio-api-migrator` (owner URL), FQDN host, `sslmode=require`; rotation runbook SR-SEC-3.
9. **Observability:** dashboard JSON for both services and the PrometheusRule alerts in nfr.md section 5.
10. **Namespace `apps`:** Pod Security Admission `warn` / `audit` = `restricted` (not `enforce`).
11. **Cloudflare (dashboard or TF):** rate-limiting rule on `/_next/image*` (SR-RL-1); verify SSL "Full (strict)", HSTS, minimum TLS 1.2 (SEC-013).

## 10. Always Free compliance

Full table in docs/architecture/nfr.md section 8. Summary of each infra change:

| Change | Always Free check |
|---|---|
| Bucket + lifecycle + IAM policy | Object Storage: about 10 MB of 20 GB; requests bounded (browser never hits the bucket); Standard tier with no auto-tiering; IAM policies are free |
| SEC-002 policy scoping | IAM only, free |
| ADR 0011 option A | security list rules are free; LB unchanged |
| Read-only role, REVOKE | inside the existing Postgres; no storage or compute change |
| New API Deployment + migrator Job | +50m / 128Mi requests (Job transient) on nodes already at the 4 OCPU / 24 GB quota; NFR-C8 headroom check before promotion; no new node, volume or LB |
| Web optimizer | inside the existing web limits (512Mi); emptyDir 256Mi on the boot disk (200 GB block allowance untouched) |
| NetworkPolicies, PSA labels, ConfigMap, Traefik middleware | Kubernetes objects only, free |
| No staging (ADR 0012) | avoids about 150m / 350Mi of duplicate pods; validation runs on free GitHub runners |
| Excluded on purpose | private LB or private networking options, OCI WAF/CDN, NAT gateway, vault, extra nodes, second LB: none are used |

## 11. Open items and risks

- **Blocker (user):** passage texts for the story section (OQ-2) are still missing; the seed cannot be finalized without them.
- ADR 0011 must be applied (infra gate) before the epic's production acceptance; until then the origin-bypass risk stays High.
- Resolved: Hero/timeline education conflict, settled as "Cruzeiro do Sul 2025" (single source).
- Production is the first real environment (ADR 0012): residual risks and safeguards are listed there.
- `next/image` emits a `style` attribute that the strict `style-src` blocks (cosmetic). Any relaxation found in report-only mode is a new decision (ADR 0013).
- Migrations must stay backward compatible with the previous API image, because rollback is a git revert of the image tag only.
