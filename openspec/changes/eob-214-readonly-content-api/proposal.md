## Why

Story EOB-214 (feature EOB-195 "Reliable and secure site platform", epic P-EOB-5, FR-8, threat T-A2): the epic moves site content into a NestJS API (ADR 0001) that the web reads server-side (ADR 0007). Before any content endpoint exists, the API must be built so that nobody can change site content through it: only `GET`, `HEAD` and `OPTIONS` are served, every other method is refused on every path, and the API cannot be reached from outside the cluster or from any pod other than the web (ADR 0008). Content endpoints (EOB-223..226), the database layer and `/readyz` with a database check (EOB-221 / EOB-217) build on this skeleton.

Acceptance criteria (FR-8, Linear EOB-214, ADR 0008, ADR 0010, SR-API-1..5/8, SR-NET-1/4):
1. Any `POST`, `PUT`, `PATCH`, `DELETE` (and every other non-read method) on any API path, including unknown paths and the health endpoints, is rejected with `405` and `Allow: GET, HEAD, OPTIONS`; method-override headers and parameters have no effect.
2. Read requests are answered as JSON (health now; content endpoints in later stories) with the `X-API-Version` rules of ADR 0010.
3. Errors never leak internals (RFC 9457 problem+json with generic texts).
4. The API is reachable only from the web pod inside the cluster: no public route, no DNS name, no other pod.
5. The API image is hardened, pinned by digest and blocked on fixable high/critical findings; the story is validated in the ephemeral environment (ADR 0012) and smoke-tested in production.

## What Changes

- New workspace `apps/api` (NestJS 11, Express adapter, TypeScript, built with `tsc`): bootstrap without body parsing, server limits, request id, response headers, read-only method middleware (405 before routing), `X-API-Version` middleware (400 before routing), one problem+json exception filter, `/healthz` and `/readyz` (no dependency checks yet, decision D-214-1 = A), OpenTelemetry traces/metrics and JSON logs.
- Vitest + `unplugin-swc` integration tests (ADR 0006) that boot the app in-process and validate every response against `docs/api/openapi.yaml`.
- `apps/api/Dockerfile` `runtime` target (turbo prune, Node 24 builder and distroless `nodejs24` runner, both pinned by digest, uid 1001), a reusable `api-image.yml` (arm64 build, Trivy image and config scan, SBOM, image checks), API path filters in `ci.yml`, and `api-deploy.yml` (push to `main`, digest bump in `oci-infra`, shared `gitops-portfolio` concurrency). Images are pushed to private OCIR repos, not GHCR (ADR 0014, owner decision 2026-11-29), and this story also moves the running web image from GHCR to OCIR without downtime (seed with the same digest, infra switch, pipeline switch, retention job).
- The ephemeral environment (`tests/e2e/compose.ephemeral.yaml`, `ephemeral.yml`) also starts the API image with production-like hardening, and a Playwright `api` suite checks FR-8, health, headers and the contract against the built image.
- Infra (repo `oci-infra`, infra gate): Pod Security Admission labels on ns `apps` (EOB-208), `k8s/apps/apps/portfolio-api/` rendered by `root-app` with the API Deployment + ClusterIP Service + NetworkPolicy SR-NET-1 (EOB-228), alert `PortfolioApiProbed` (SR-OBS-2).
- Contract clarification (decision D-214-2 = A, 2026-11-29, already applied to `docs/api/openapi.yaml`): `OPTIONS` 204 with `Allow`, `405` for `CONNECT`/`TRACE`, Node-rejected method tokens 400.

## Capabilities

### New Capabilities
- `content-api`: read-only enforcement, API versioning header, error format, health endpoints, response headers, reachability only from the web pod, and production verification of the API.

### Modified Capabilities
- `monorepo-platform`: the ephemeral environment also runs and checks the API image; new requirements for the hardened and scanned API image and for the path-filtered API pipeline.

## Impact

- **API contract** (`docs/api/openapi.yaml`): no new paths. Clarification of `OPTIONS` (204 + `Allow`) and of the non-standard methods rejected by Node's parser (D-214-2 = A); edited by the Architect in commit 901dc5c of this story branch. Content paths stay unimplemented in this story.
- **Schema / data**: none. No database is provisioned here: `pg-main` already exists in `oci-infra` (ADR 0002); its read-only role, Secret, DB layer and migrator belong to story EOB-221 (EOB-206, EOB-217, EOB-227). ADR 0005 (Kysely) is accepted and not needed here.
- **Security**: implements SR-API-1..5, SR-API-8, SR-API-10, SR-NET-1, SR-NET-4, SR-K8S-1/2/4/5, SR-CI-3 for the API image, SR-OBS-1/2. SR-API-6/7/9 and SR-DB-* arrive with the content and data stories.
- **Observability**: new service `portfolio-api` (traces, RED metrics including 400/405, JSON logs); one new alert.
- **Existing specs**: `hero-3d`, `career-timeline`, `tech-stack`, `project-showcase`, `web-delivery` are unchanged (the web does not call the API yet; `FEATURE_CONTENT_API` stays off).
- **Always Free**: one pod, requests 50m CPU / 128Mi; worker node goes from 790m to 840m of 2000m CPU (42 %) and from 1344Mi to 1472Mi of 11933Mi memory (12.3 %), inside NFR-C8 (80 % / 75 %). No LB listener, DNS record, volume or paid service.
