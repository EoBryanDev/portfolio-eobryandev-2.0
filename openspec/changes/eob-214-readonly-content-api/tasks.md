Decisions D-214-1..4 decided by the owner on 2026-11-29 (all option A, see design.md). Existing Linear TASKs (docs/scope/backlog.md) keep their IDs; Updated 2026-11-29 (owner decision: the synit OCIR user and token are reused, no new OCI users; ADR 0014). Each item fits one task branch, and each QA item takes at most about 20 minutes to validate.

Contract clarification done (Architect, commit 901dc5c, D-214-2 = A): `OPTIONS` (204 + `Allow`), `CONNECT`/`TRACE` (405) and Node-rejected method tokens (400) in the `info.description` of `docs/api/openapi.yaml`. No database work in this story: `pg-main`, the read-only role and the migrator are EOB-221.

## 1. API application

- [x] EOB-247 `apps/api` workspace: NestJS 11 + Express adapter, `tsc` build, Biome, Vitest + unplugin-swc, turbo tasks; `main.ts` and `configure-app.ts` (`bodyParser: false`, `x-powered-by` off, SR-API-3 timeouts, shutdown hooks, `--max-old-space-size=160`), typed `env.ts`, request-id middleware (SR-API-4), base headers (SR-API-8), problem builder + global exception filter with the fixed map (SR-API-5, 404 for unknown paths), `/healthz` and `/readyz` per D-214-1 with `no-store`; unit tests (backend)
- [x] EOB-313 Read-only method middleware before routing (SR-API-1): 405 problem + `Allow` for every non-read method on every path, `OPTIONS` 204 per D-214-2, `CONNECT` handled on the server `connect` event, override headers and `_method` ignored, body never read; unit tests (backend)
- [x] EOB-314 Version middleware (ADR 0010): default `1`, `1.0` normalized, 400 `unsupported-api-version` with `supportedVersions` and no echo, health paths skipped, `X-API-Version` + `Vary` on non-health responses, `enableVersioning` HEADER with `VERSION_NEUTRAL` health; unit tests (backend)
- [x] EOB-315 Observability: OTel SDK preload with http, express and nestjs-core instrumentations and OTLP gRPC exporters (`OTEL_SDK_DISABLED` honored), JSON logger per D-214-3 with `trace_id`/`span_id`/`requestId`, one access line per request without IP, user agent, headers or query (SR-OBS-1) (backend)

## 2. Tests

- [x] EOB-253 Integration test of the 405 matrix (methods `POST PUT PATCH DELETE TRACE PROPFIND CONNECT` x the nine listed paths), override header and `_method`, body on `POST`, `OPTIONS` 204, each response validated against `docs/api/openapi.yaml` with the contract helper per D-214-4 (qa)
- [x] EOB-316 Integration tests for versioning (test-only `@Version('1')` controller: absent, `1`, `1.0`, `2`, malformed, order 405 -> 400 -> 404), problem bodies (404, 500 without internals), health (`no-store`, version-neutral, 503 after `SIGTERM`), headers (request id reuse/replacement, `nosniff`, no `X-Powered-By`, no CORS); coverage >= 75 % (qa)

## 3. Image and pipelines

- [x] EOB-252 `apps/api/Dockerfile` target `runtime` (turbo prune, Node 24 slim builder and distroless `nodejs24` runner pinned by digest, `pnpm deploy --prod`, `USER 1001:1001`, OTel preload in `CMD`), `.dockerignore` entries; image <= 250 MB, starts and answers `/readyz` within 10 s (devops)
- [x] EOB-317 `api-image.yml` reusable workflow (arm64 build, Trivy image scan fixable HIGH/CRITICAL, Trivy config scan, CycloneDX SBOM, no shell/package manager, uid 1001, Node 24 checks, optional push by SHA to private OCIR `${OCIR_REGISTRY}/${OCIR_NAMESPACE}/portfolio-api` with `OCIR_USERNAME`/`OCIR_PASSWORD` passed explicitly, no `packages: write`, ADR 0014) with digest output) and `ci.yml` API path filter (`apps/api/**`, `docs/api/openapi.yaml`, lockfile, workspace and turbo config, `api-image.yml`) running API verify + image scan only when it matches (devops)
- [ ] EOB-264 `api-deploy.yml` (push to `main` with the API path filters, audit, `api-image.yml` push `:<sha>` without `:latest`, bump job in environment `production-gitops` with `concurrency: gitops-portfolio`, `git pull --rebase`, digest bump of the OCIR `portfolio-api` entry only, diff assertion), SHA-pinned actions, `permissions: contents: read` (devops)

- [ ] EOB-327 `ocir-seed.yml` (`workflow_dispatch`, SHA-pinned): copy the deployed web digest from GHCR to OCIR with `docker buildx imagetools create`, assert the identical digest, Trivy scan of the copy; depends on EOB-324 and EOB-319 (devops)
- [ ] EOB-329 Web pipeline switch: `web-image.yml` OCIR login and default image from `OCIR_*`, `packages: write` removed; `web-deploy.yml` `IMAGE` from the variables; `ci.yml` check that `secrets.OCIR_`/`secrets.OCI_CLI_` appear only in the allowed workflows; merged only after the infra web switch (EOB-328), ending the freeze (devops)
- [ ] EOB-331 `ocir-retention.yml` (weekly + dispatch, OCI CLI pinned by digest): keep the 10 newest tags plus the deployed and previous digests from the infra kustomization, never "not pulled in X days", dry run for the first two runs, API key (`OCI_CLI_*`) of the reused synit user; depends on EOB-329 (devops)

## 4. Ephemeral environment

- [ ] EOB-263 Add the `api` service to `tests/e2e/compose.ephemeral.yaml` (PR image, uid 1001, read-only, tmpfs `/tmp`, cap_drop ALL, no-new-privileges, `OTEL_SDK_DISABLED=true`, host port `127.0.0.1:3002`, node-based `/readyz` healthcheck) and build, load and wait for it in `ephemeral.yml`; compose logs uploaded (qa)
- [ ] EOB-318 Playwright `api` project (request fixture, no browser) run by `ephemeral.yml` against the API container: 405 matrix, `OPTIONS`, version rules, health, headers, every response validated against `docs/api/openapi.yaml`; report uploaded (qa)

- [ ] EOB-330 Ephemeral baseline rebuilt from the production web commit (latest infra bump commit `chore: portfolio-web <sha>`, fallback merge-base with `main` plus a warning), no registry pull and no secret (DEC-0014-B); merged with the web pipeline switch (qa)

## 5. Release / infra (tracked in Linear, executed after the story and feature PRs are merged; not part of this change's checklist)

- EOB-319 Owner prerequisites (ADR 0014 pt-BR steps 1-6; the owner reuses the synit OCIR user and token, no new OCI users, accepted risk): confirm namespace/region, apply the OCIR Terraform (repositories only), confirm the synit credential works in this tenancy, set `OCIR_REGISTRY`/`OCIR_NAMESPACE` variables and `OCIR_USERNAME`/`OCIR_PASSWORD` and `OCI_CLI_*` secrets in the app repo, `OCIR_PULL_USERNAME`/`OCIR_PULL_PASSWORD` in the infra repo and run the Ansible workflow; add the API jobs to the required checks of the feature branch and `main` (devops, owner action)
- EOB-324 [infra] `terraform/modules/oci/registry.tf`: 3 `oci_artifacts_container_repository` (`is_public = false`, `is_immutable = true`), no users/groups/policies (DEC-0014-A = reuse of the synit credential); plan reviewed, applied by the owner (devops)
- EOB-326 [infra] Ansible role `ocirpull`: idempotent `ocir-pull` dockerconfigjson Secret in ns `apps` from `OCIR_PULL_*` secrets (the synit credential), `no_log`; depends on EOB-324, EOB-325 and EOB-319 (devops)
- EOB-328 [infra] Web registry switch: `web.yaml` placeholder and `kustomization.yaml` name/newName to OCIR with the same digest, `imagePullSecrets: ocir-pull` on the `portfolio-web` ServiceAccount, `maxUnavailable: 0`; starts the web merge freeze; depends on EOB-327 and EOB-326 (devops)
- [x] EOB-325 Threat model: AS-8, TB8, T-C3 to OCIR, new asset `ocir-pull`, verify the real scope of the reused synit OCIR user (recommend a dedicated repos-only user later if broader), token and API-key scopes and rotation (security)
- EOB-332 Production check of the web move: pod `imageID` equals the OCIR digest, `/readyz` 200, revert path checked; depends on EOB-329 and EOB-328 (qa)
- EOB-320 Cybersec gate for the API: SR-API-1..5/8/10, SR-K8S-1/2/4/5, SR-NET-1 and the API image scan evidence from CI (security)
- EOB-208 Argo AppProject + Application `portfolio` (destination ns `apps` only, allowed kinds per ADR 0004), PSA `warn`/`audit` restricted labels on ns `apps` [infra] (devops)
- EOB-228 `portfolio-api` Deployment (SR-K8S-1/2, probes, startup probe, NFR-C2 resources, `preStop` sleep, digest + `IfNotPresent` from the OCIR path, own ServiceAccount with `imagePullSecrets: ocir-pull`, wave 0), ClusterIP Service 80 -> 3001, NetworkPolicy SR-NET-1 with the probe allowance verified; PR validated by `kustomize build`, schema and Trivy config; merged after the infra gate and after the first image push [infra] (devops)
- EOB-321 PrometheusRule `PortfolioApiProbed` (any 405 in 10 min, SR-OBS-2) and the API entry of `PortfolioPodRestarts`, runbook links [infra] (devops)
- EOB-274 Production SR-NET-4: unlabelled ephemeral pod times out on the API Service; API pod cannot reach `https://example.com` or IMDS; no IngressRoute or DNS record for the API (qa)
- EOB-322 Production API smoke from the web pod (`kubectl exec` with the node binary): `GET /healthz` and `/readyz` 200, `POST`/`DELETE` on `/hero` and an unknown path 405 with `Allow`, headers; pod spec and digest check (image from OCIR, `imageID` equals the pushed digest); node requests within NFR-C8 (qa)
- EOB-323 30-minute alert watch after the API rollout (devops)
