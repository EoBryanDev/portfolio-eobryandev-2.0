## Context

Story EOB-214 (FR-8). Inputs: ADR 0001 (Turborepo, `apps/api` NestJS), 0004 (GitOps topology, three images, `root-app` as the parent of every app), 0005 (Kysely, accepted; not used in this story), 0006 (Vitest + unplugin-swc), 0007 (web consumes the API server-side), 0008 (cluster-internal API, NetworkPolicies mandatory), 0010 (`X-API-Version` header, default `1`, no URL prefix), 0011 (origin lockdown, accepted), 0012 (production only, ephemeral validation), `docs/api/openapi.yaml`, `docs/architecture/nfr.md`, `docs/security/threat-model.md` (SR-API-*, SR-NET-*, SR-K8S-*, SR-RL-3, SR-CI-*). The repo already has the web pipeline from EOB-210 (`ci.yml` with an `api` path filter and a `postgres:17` scaffold job, `web-image.yml`, `ephemeral.yml`, `tests/e2e`).

This story delivers the API process and its delivery path, with no content and no database. Later stories add the database layer and real readiness (EOB-221), then the content endpoints (EOB-223..226), on top of the same middleware chain.

## Goals / Non-Goals

Goals: FR-8 enforced in the application (405 on every non-read method, every path) and in the network (only the web pod can connect); ADR 0010 versioning in place before the first content endpoint; contract-validated tests; hardened, scanned image; ephemeral and production verification.

Non-goals: content endpoints, `ETag`/`Cache-Control: public` on content (NFR-F2, content stories), database pool, migrations, seed, `/readyz` database check (EOB-217), web consumption (EOB-218), web NetworkPolicy SR-NET-3 and migrator policy SR-NET-2 (see Follow-ups), rate limiting (SR-RL-3: not needed with ADR 0008).

**No database is provisioned or configured by this story** (owner note, 2026-11-29). The database already exists: CNPG cluster `pg-main` in `oci-infra` (ADR 0002), managed by GitOps/Argo. `pg-main` is one physical cluster shared by several projects; each project is a logical database plus an app role declared as an idempotent provision Job in `oci-infra` `k8s/apps/infra/postgres/manifests/` (`provision-portfolio.yaml` creates role `eobryandev_portifolio_app` and database `eobryandev-portifolio`). Further DB-side changes for this project (EOB-206 read-only role, REVOKE PUBLIC) follow that same pattern, in story EOB-221. The read-only role, `REVOKE PUBLIC` and its Secret (EOB-206), the DB layer and `/readyz` database check (EOB-217) and the migrator PreSync Job and API Secret wiring (EOB-227) all belong to story EOB-221. This story only pre-opens NetworkPolicy egress to pg-main 5432 (SR-NET-1) so EOB-221 needs no policy change; the API Deployment carries no `DATABASE_URL`.

## Decisions (Architect, technical)

### T1. `apps/api` skeleton
- NestJS 11 with `@nestjs/platform-express` (Express 5). Dependencies: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`. No `class-validator`, no Swagger module, no config library (no request input exists; config is a small typed `env.ts` that validates `PORT`, `LOG_LEVEL`, `OTEL_*` at startup and fails fast).
- Built with `tsc -p tsconfig.build.json` (`emitDecoratorMetadata`, `experimentalDecorators`, target ES2023, module `nodenext`), output `dist/`. Turbo tasks `build`, `lint` (Biome), `typecheck`, `test` like `apps/web`.
- Layout per docs/rules/coding.md: `src/main.ts` (bootstrap only), `src/app.module.ts`, `src/configure-app.ts` (registers every middleware, filter and server setting; used by `main.ts` and by the tests so tests exercise the production chain), `src/http/` (middlewares, problem builder, filter), `src/health/` (controller), `src/observability/` (OTel bootstrap, logger).
- Port 3001, `0.0.0.0`.
- Alternatives rejected: Fastify adapter (a second HTTP stack and new libraries; SR-API-8 and the threat model are written for Express); Nest CLI build (`@nestjs/cli`, larger dev tree, adds nothing over `tsc` for one app); `@nestjs/config` + Joi (new libraries for three variables).

### T2. Request pipeline and read-only enforcement (SR-API-1/2)
Order, all registered with `app.use()` in `configure-app.ts` before Nest's router, so they also run for unknown paths:
1. request id (SR-API-4): reuse `X-Request-Id` only if it matches `^[A-Za-z0-9._-]{1,64}$`, else `crypto.randomUUID()`; set on the response; stored on the request for logs and problems.
2. base headers (SR-API-8): `X-Content-Type-Options: nosniff`; `x-powered-by` disabled; no CORS headers ever.
3. **read-only method middleware**: `GET` and `HEAD` pass; `OPTIONS` answers `204` with `Allow: GET, HEAD, OPTIONS` on every path (D-214-2 = A, decided 2026-11-29); any other method answers `405` problem+json (`type .../problems/method-not-allowed`, `detail: "This API is read-only."`) with `Allow: GET, HEAD, OPTIONS`, without reading the body. It inspects only `req.method` as parsed by Node: `X-HTTP-Method-Override`, `X-HTTP-Method`, `X-Method-Override` and `_method` are never consulted (no method-override package exists in the tree; a test proves the header is ignored).
4. version middleware (T3).
5. Nest router -> controllers; unmatched path -> `NotFoundException` -> problem filter (`404 .../problems/not-found`).

Two cases do not reach Express and are handled explicitly:
- `CONNECT`: Node's `http.Server` emits `connect` instead of `request`, and with no listener it destroys the socket. `configure-app.ts` registers `server.on('connect', ...)` that writes a raw `405` problem response with `Allow` and `X-Request-Id`, then ends the socket.
- Method tokens Node's parser does not know (e.g. `FOO`): Node answers `400 Bad Request` and closes the connection before any application code runs. Accepted: no write is possible, and the contract states it (D-214-2 = A; `docs/api/openapi.yaml` `info.description` updated in commit 901dc5c).

Body parsing is off: `NestFactory.create(AppModule, { bodyParser: false })`. No upload, no static files, no `/docs`.

Alternatives rejected: a Nest guard or interceptor (runs only for matched routes, so unknown paths would get 404, violating SR-API-1); `MiddlewareConsumer.forRoutes('*')` (works, but ordering against versioning and the Nest 11 wildcard syntax is less explicit than `app.use` in one file); Traefik/ingress method filtering (there is no ingress for the API, ADR 0008; application-level enforcement is required anyway as one of two layers).

### T3. `X-API-Version` (ADR 0010)
- `app.enableVersioning({ type: VersioningType.HEADER, header: 'X-API-Version', defaultVersion: '1' })`; health controller `VERSION_NEUTRAL`; content controllers (later) `@Version('1')`.
- Version middleware, after the method check and before routing: skips `/healthz` and `/readyz` (version-neutral, never 400). Otherwise: absent header -> `1`; value matching `^[0-9]{1,3}(\.[0-9]{1,3})?$` is normalized (`1.0` -> `1`, the header on the request is rewritten to the canonical value because Nest matches the string exactly); not in `{1}` or malformed -> `400 .../problems/unsupported-api-version` with `supportedVersions: ["1"]`, never echoing the received value (NFR-S12). On non-health responses it sets `X-API-Version: <resolved>` and `Vary: X-API-Version`.
- Because the check runs before routing, `GET /unknown` with `X-API-Version: 9` returns 400, and with a valid or absent version 404 (processing order 405 -> 400 -> 404 of ADR 0010).
- This story has no content controller, so the integration tests register a test-only `@Version('1')` controller in the testing module to prove header dispatch end to end; it is never part of `AppModule`.

### T4. Errors (SR-API-5)
One global exception filter and one problem builder shared with the raw middlewares. Fixed map status -> `type`/`title`/`detail`: 400 unsupported-api-version, 404 not-found, 405 method-not-allowed, 500 internal-error, 503 dependency-unavailable (+ `Retry-After`, used from EOB-217). Body `application/problem+json; charset=utf-8` with `instance` = request path without query, truncated to 256 characters, and `requestId`. The original exception is logged server-side with `requestId`; responses never carry stack, message of non-HTTP errors, file paths or env values. HEAD responses carry headers only.

### T5. Health endpoints
- `/healthz`: 200 `{"status":"ok"}`, `Cache-Control: no-store`, no dependency checks.
- `/readyz` in this story: 200 `{"status":"ok","checks":{}}` once the app has finished bootstrap and is not shutting down; 503 `{"status":"error"}` after `SIGTERM` (so the endpoint drops out before the process stops). Decision **D-214-1 = A** (decided 2026-11-29): until EOB-217 adds the `database` check, readiness does not depend on Postgres. This matches the `Health` schema (`checks` optional), and the contract text "200 when the database answers" becomes true with EOB-217. No content route exists, so a ready pod without a database serves nothing that could be wrong.
- Both version-neutral, both behind the read-only middleware (POST `/healthz` -> 405).

### T6. Server limits and shutdown (SR-API-3)
`headersTimeout` 10 s, `requestTimeout` 10 s, `keepAliveTimeout` 5 s, default `maxHeaderSize` (16 KB); `app.enableShutdownHooks()`; on `SIGTERM` readiness turns 503, in-flight requests finish, process exits within `terminationGracePeriodSeconds` 30 (with the native `preStop` `sleep: 5` already used for the web). `NODE_OPTIONS=--max-old-space-size=160` so the heap stays inside the 256Mi limit.

### T7. Observability (observability-standards, NFR section 5, SR-OBS-1/2)
- OTel Node SDK started from a `--import ./dist/observability/otel.js` preload: `@opentelemetry/sdk-node`, `@opentelemetry/api`, OTLP gRPC trace and metric exporters, and only `@opentelemetry/instrumentation-http`, `-express`, `-nestjs-core` (`-pg` joins with EOB-217). Not `auto-instrumentations-node` (large tree, image budget NFR-C7 250 MB). `OTEL_SERVICE_NAME=portfolio-api`, `deployment.environment` from env; in CI `OTEL_SDK_DISABLED=true`.
- Metrics: `http.server.request.duration` per route and status, so 400 and 405 rates are visible; the alert `PortfolioApiProbed` (any 405 in 10 min) is added in `oci-infra`.
- Logs: one JSON line per event to stdout with `level`, `service`, `requestId`, `trace_id`, `span_id`; one access line per request with method, route template (or `unmatched`), status, duration. No IP, no user agent, no headers, no query string (SR-OBS-1). Implementation: Nest's built-in `ConsoleLogger` in JSON mode wrapped to add the trace fields (decision **D-214-3 = A**, decided 2026-11-29, no new library).

### T8. Tests (ADR 0006, NFR-M1/M2)
- Vitest + `unplugin-swc`; integration tests build the app with `@nestjs/testing`, call `configureApp()`, listen on port 0 and use Node `fetch` (raw `http.request` for `CONNECT` and for a body on `GET`).
- Contract validation: a helper loads `docs/api/openapi.yaml` and validates status, headers and body of every response against the operation or component (`MethodNotAllowed`, `NotFound`, `UnsupportedApiVersion`, `Health`), with `additionalProperties: false` already in the schemas. Needs dev-only libraries, decision **D-214-4 = A** (decided 2026-11-29: `ajv` + `ajv-formats` + `yaml`, dev dependencies only), also reused by the Playwright `api` suite.
- 405 matrix: methods `POST PUT PATCH DELETE TRACE CONNECT PROPFIND` x paths `/healthz /readyz /hero /tech-stack /career /projects /story-passages /unknown /` plus `GET` with `X-HTTP-Method-Override: DELETE` and `POST` with `_method=GET`.
- No Postgres is needed in this story; the existing `api-integration` job keeps its service container for EOB-221.
- Coverage >= 75 % for `apps/api` (NFR-M1).

### T9. Image (SR-K8S-4/5, SR-CI-3, NFR-C7)
`apps/api/Dockerfile`, target `runtime`, built from the repo root: `turbo prune api --docker` -> Node 24 slim builder pinned by digest (`pnpm install --frozen-lockfile`, `tsc`, `pnpm --filter api deploy --prod /out`) -> distroless `nodejs24` runner pinned by digest (same base as the web, D-210-3), `USER 1001:1001`, `WORKDIR /app`, `CMD ["--import","./dist/observability/otel.js","dist/main.js"]`. No shell, no npm/corepack/yarn, no dev dependencies. Target `migrator` is added by EOB-265. Size <= 250 MB.

`api-image.yml` (reusable, `workflow_call`, inputs `push`, `target`): arm64 build on `ubuntu-24.04-arm`, Trivy image scan fixable HIGH/CRITICAL (fail), Trivy config scan of the Dockerfile, CycloneDX SBOM artifact, checks for no package manager, no `/bin/sh`, uid 1001, Node major 24, then optional push `:<short-sha>` and digest output. It is a sibling of `web-image.yml` rather than a generalization of it, so the web pipeline proven in production is not touched in this story (consolidation is a follow-up). Alternative rejected: one parametrized `image.yml` now (changes the web pipeline and its path filters in an API story).

### T10. CI and deploy pipeline (SR-CI-7, ADR 0004)
- `ci.yml`: the `api` filter also matches `docs/api/openapi.yaml`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, root `package.json`, `.github/workflows/(api-image|ci)\.yml`; API lint/typecheck/test/build and `api-image.yml` (no push) run only when it is true. A change only in `apps/api` does not run the web image build, and vice versa.
- `api-deploy.yml`: push to `main` with the API path filters -> audit -> `api-image.yml` push `:<sha>` (no `:latest`) -> bump job in environment `production-gitops` (fine-grained `INFRA_PAT`, `concurrency: gitops-portfolio` shared with `web-deploy.yml`, `git pull --rebase`, `kustomize edit set image <registry>/<ns>/portfolio-api=...@<digest>` (OCIR, ADR 0014; login with `vars.OCIR_REGISTRY` and `secrets.OCIR_USERNAME`/`OCIR_PASSWORD`), diff assertion on `k8s/apps/apps/portfolio-api/kustomization.yaml` only; the web stays in `k8s/apps/apps/portfolio/`; rendered by `root-app` through `k8s/apps/kustomization.yaml`, ADR 0004 detail 1). SHA-pinned actions, top-level `permissions: contents: read`.

### T11. Ephemeral environment (ADR 0012)
- `compose.ephemeral.yaml`: service `api` from the PR image (`pull_policy: never`), `user 1001:1001`, `read_only`, `tmpfs /tmp`, `cap_drop ALL`, `no-new-privileges`, `OTEL_SDK_DISABLED=true`, port `127.0.0.1:${API_PORT:-3002}:3001` (3001 is already the baseline web host port), healthcheck with `/nodejs/bin/node -e fetch('http://127.0.0.1:3001/readyz')`. The web does not depend on it yet (`FEATURE_CONTENT_API` off).
- `ephemeral.yml` builds the API through `api-image.yml` (no push), loads it, waits for `/readyz`, runs a new Playwright project `api` (request fixture only, no browser): 405 matrix on the real image, OPTIONS, version rules, health, headers, contract validation; uploads report and compose logs.
- Not coverable in compose and left to the production smoke test (ADR 0012 residual risk): NetworkPolicy enforcement, kubelet probe allowance, the real Argo sync order.

### T12. Kubernetes (repo `oci-infra`, EOB-208, EOB-228; SR-K8S-1/2, SR-NET-1, ADR 0008)
- Deployment `portfolio-api` (sync wave 0, `replicas: 1`, `maxUnavailable: 0`, `maxSurge: 1`, image by digest with `IfNotPresent`), own ServiceAccount, `automountServiceAccountToken: false`, securityContext per SR-K8S-1, `readOnlyRootFilesystem` with `emptyDir` `/tmp` (sizeLimit 16Mi), liveness `/healthz`, readiness `/readyz`, startup probe (<= 10 s, NFR-C6), resources requests 50m / 128Mi, limits 300m / 256Mi, ephemeral-storage 64Mi (NFR-C2), `preStop` native `sleep: 5`. No `DATABASE_URL` yet (EOB-227).
- Service `portfolio-api` `ClusterIP` 80 -> 3001. No IngressRoute, no DNS record.
- NetworkPolicy SR-NET-1: ingress only from `app: portfolio-web` on TCP 3001; egress DNS, pg-main 5432 (ready for EOB-221), OTel collector 4317. Kubelet probes: verify on the K3s netpol controller; add the node-subnet `ipBlock` `10.0.0.0/24` on TCP 3001 only if probes fail (recorded in the PR).
- PR validated by `kustomize build`, schema validation and Trivy config (SR-CI-6); merged only after the infra gate, after the first API image is pushed.

### T13. Always Free fit
| Item | CPU request | Memory request | Note |
|---|---|---|---|
| Worker today (oci-infra PR #1 headroom) | 790m / 2000m | 1344Mi / 11933Mi | measured allocatable |
| + `portfolio-api` | +50m | +128Mi | limits 300m / 256Mi |
| After | 840m (42 %) | 1472Mi (12.3 %) | NFR-C8: <= 80 % / <= 75 % |
| During a rollout (`maxSurge: 1`) | 890m (44.5 %) | 1600Mi (13.4 %) | transient |

No LB listener, DNS record, block volume, Object Storage requests or paid service. GitHub-hosted arm runners are free. The API and migrator images go to OCIR (ADR 0014): storage is billed as Object Storage and must fit the ADR 0014 budget (at most 5 GB, mandatory retention); whether it counts against the 20 GB Always Free allowance is NOT VERIFIED. If the scheduler places the pod on the other node, NFR-C8 is checked there with `kubectl describe nodes` before promotion.

## Risks / Trade-offs

| Risk | Mitigation |
|---|---|
| NetworkPolicy is first enforced in production (no staging) | SR-NET-4 in the production smoke test; revert path; policy selects only `app: portfolio-api` |
| K3s netpol controller blocks kubelet probes, pod never ready | first rollout watched; documented `ipBlock` fallback; `maxUnavailable: 0` means nothing else is affected |
| OCIR repo `portfolio-api` missing, `ocir-pull` missing or not on the ServiceAccount, or a re-push overwrites a mutable SHA tag | repos (Terraform) and `ocir-pull` (Ansible) exist before the first push and the infra merge (EOB-319); `kustomize build` check that both ServiceAccounts carry `imagePullSecrets`; deploys use digests only, so an overwritten tag never changes what runs (tags are mutable, ADR 0014) |
| Web registry switch breaks the running site | same digest seeded and asserted first; `maxUnavailable: 0`; merge freeze between the infra and pipeline switches; revert of the infra commit with the GHCR package kept 30 days |
| OCIR storage grows per commit | retention per DEC-0014-3 before the API pipeline runs regularly |
| `/readyz` without database check (D-214-1) hides DB faults | no content route exists until EOB-217 adds the check |
| Two image workflows drift apart | follow-up to consolidate after the epic |
| Node answers unknown method tokens with 400, not 405 | not a write path; documented in the contract |

## Migration Plan

Release order after the story and feature PRs merge (no checkboxes in tasks.md): owner prerequisites (ADR 0014: OCIR Terraform (repositories only), push `github-cicd-user` in GitHub secrets only, read-only `k8s-pull-user` for `ocir-pull`, registry `phx.ocir.io`, GitHub secrets/variables, `ocir-pull`; required checks) -> web registry move (seed, infra switch, pipeline switch, QA check) -> Cybersec gate -> feature merge into `main` (production gate) pushes the API image and bumps its digest (no workload uses it yet) -> EOB-208 PSA labels on ns `apps` (infra gate) -> EOB-228 API manifests (infra gate) -> production smoke (SR-NET-4, API checks) -> 30-minute alert watch. Rollback: `git revert` of the EOB-228 merge removes the API; the web is unaffected because it does not call the API yet.

## Decisions recorded (owner, 2026-11-29)

| ID | Decision | Chosen | Rejected |
|---|---|---|---|
| D-214-1 | `/readyz` before the database check exists | A: ready once bootstrap finished and not shutting down; database check added by EOB-217 | B: keep the API out of production until EOB-221 (FR-8 unverified in production); C: DB check now (pulls EOB-217/206/227 scope into this story) |
| D-214-2 | `OPTIONS` and non-read methods (contract clarification) | A: `OPTIONS` any path -> 204 + `Allow: GET, HEAD, OPTIONS`, no CORS headers; `CONNECT`/`TRACE` -> 405; tokens Node cannot parse -> 400 from Node. Contract updated (commit 901dc5c) | B: Express default `OPTIONS` (per-route `Allow`, 404 on unknown paths); C: `OPTIONS` -> 405 (contradicts contract and ADR 0008) |
| D-214-3 | Logger | A: Nest built-in `ConsoleLogger` JSON mode plus trace fields, no new library | B: `nestjs-pino` + `pino` (two new runtime libraries); C: plain `console.log` JSON |
| D-214-4 | Contract validation libraries | A: `ajv` + `ajv-formats` + `yaml`, dev only | B: OpenAPI-specific validator (less maintained, larger); C: hand-written assertions (weaker NFR-M2) |

## Open Questions

- Linear descriptions of EOB-214, EOB-221 and EOB-218 were not readable from this session; scope was taken from docs/scope/backlog.md and FR-8. The Product Owner reconciles the task list with Linear after the gate.

## Follow-ups (outside this change)

- SR-NET-3 web NetworkPolicy (ingress from Traefik, egress except private ranges/IMDS): affects the live web and its optimizer egress; place it with EOB-207 or a web hardening task (Product Owner).
- SR-NET-2 migrator policy with EOB-227 (EOB-221).
- Consolidate `web-image.yml` and `api-image.yml` into one reusable workflow after the epic.

## Registry move to OCIR (ADR 0014, owner 2026-11-29: private repos, web moves in this story, CI retention)

All three images live in private OCIR repos (`<registry>/<ns>/portfolio-{web,api,api-migrator}`). The workflows use the owner's convention: variables `OCIR_REGISTRY`/`OCIR_NAMESPACE`, secrets `OCIR_USERNAME`/`OCIR_PASSWORD`, no GitHub environment for the push. They keep our rules: digest-only deploy, no `:latest`, Trivy gate, SHA-pinned actions. The cluster pulls with Secret `ocir-pull` (created by Ansible from infra-repo secrets) referenced by the `portfolio-web` and `portfolio-api` ServiceAccounts. The ephemeral baseline is rebuilt from the production commit, so the run stays secretless (DEC-0014-B). The API and migrator use OCIR from their first push. The running web moves in the following no-downtime order (ADR 0014 "Migration"): Terraform -> pull secret -> seed with the same digest -> infra web switch (merge freeze) -> pipeline switch -> retention -> QA. Rollback is a revert of the infra switch, and the GHCR packages are kept 30 days.
