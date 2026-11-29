## Why

Story EOB-210 (feature EOB-195 "Reliable and secure site platform", epic P-EOB-5, FR-10): every later story of the epic (API, seed, images, fallback) needs the repo to be a pnpm + Turborepo monorepo (ADR 0001), with PR CI, an ephemeral validation environment (ADR 0012) and a hardened, scanned web image. The live site must not change for visitors while this happens. The move also closes the F1 security items that are open today: SEC-014 (Node 20 EOL base image with high/critical OS and bundled-npm findings), SEC-009 (mutable action tags, `:latest`, `lucide-react: latest`), SEC-010 (no `.dockerignore`), SR-CI-1..7 (no PR CI, no image scan, SAST or secret scan) and SR-WEB-1.

Acceptance criteria (Linear EOB-210):
1. The migrated site looks and behaves the same (Hero, PersonaWords, Tech Stack, Career, Projects).
2. From the repo root, lint, tests and build succeed.
3. A change only in `apps/web` builds and deploys only the web pipeline.
4. The new production image runs under hardened pod settings, serves health endpoints and security headers, with no downtime.
5. The QA production smoke test passes.
6. SEC-014: Node 24 slim or distroless base, npm/corepack/yarn absent from the runner stage, Trivy image scan (high/critical) in CI.

## What Changes

- Move the Next.js app from the repo root to `apps/web` (src, public, next.config.ts, Vitest config, tsconfig, postcss, eslint config) and add the workspace root: `turbo.json` (build, lint, test, typecheck), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tests/*`, `onlyBuiltDependencies` allowlist, `minimumReleaseAge`), root `biome.json`, root scripts delegating to turbo. One lockfile at the root.
- Remove the unused `@splinetool/react-spline`; pin `lucide-react` to a caret range (SEC-009); Node 24 as the engine.
- Add `/healthz` and `/readyz` route handlers to the web (never call the API), a runtime feature-flag module (`FEATURE_STORY_SECTION`, `FEATURE_CONTENT_API`, read at request time, no consumer yet), SR-HDR-2 headers, `Content-Security-Policy-Report-Only` per ADR 0013, and SR-WEB-1 (`poweredByHeader: false`, no browser source maps, `allowedDevOrigins` dev-only).
- New `apps/web/Dockerfile` built from the root with `turbo prune --docker`: Node 24 slim builder and distroless `nodejs24` runner, both digest-pinned (decision D-210-3), so the runner has no shell and no npm/corepack/yarn; non-root uid 1001, arm64 `sharp` binary, `.dockerignore`. The root `Dockerfile` is removed.
- New workflows: `ci.yml` (PR, no secrets: affected lint/test/typecheck/build, SCA, SAST with CodeQL, gitleaks, IaC scan of the Dockerfile, Postgres 17 service scaffold for the API), `ephemeral.yml` (story PRs: docker compose + Playwright, ADR 0012), `web-image.yml` (reusable build + Trivy + SBOM) and `web-deploy.yml` (push to `main`, path filters, push by SHA, no `:latest`, digest bump in `oci-infra`). Dependabot for npm, Docker and Actions. **BREAKING (pipeline)**: `docker-deploy.yml` is deleted and replaced by `web-deploy.yml`.
- New Playwright workspace `tests/e2e` with E2E, header/health checks, visual regression against the current production image, and the production smoke suite.
- Infra (repo `oci-infra`, infra gate + production gate): hardened `portfolio-web` manifests (SR-K8S-1/2, probes `/healthz`/`/readyz`, emptyDirs, flags ConfigMap, Traefik `InFlightReq`), applied as a second gated step after the new image is live (decision D-210-1).
- Promotion: feature EOB-195 is merged into `main` right after this story; the remaining epic work continues on a new feature branch from `main` (decision D-210-2).

## Capabilities

### New Capabilities
- `monorepo-platform`: workspace layout and root commands, affected-only CI with security scans, path-filtered web deploy pipeline, ephemeral PR validation, and the hardened web image (SEC-014).
- `web-delivery`: unchanged visitor experience after the migration, web health endpoints, security headers and report-only CSP, zero-downtime rollout under hardened pod settings, and the production smoke test.

### Modified Capabilities
- `dependency-security`: the requirement "The deploy workflow blocks images with high or critical advisories" moves from `docker-deploy.yml` to `web-deploy.yml` and adds the Trivy image scan as a second blocking check.

## Impact

- Code: everything under the root app moves to `apps/web` (history kept with `git mv`); root gains turbo/pnpm/biome config. No change to component code beyond import paths, if any.
- Dependencies: adds `turbo` (ADR 0001) and `@playwright/test` (stack default for QA E2E) as dev dependencies; removes `@splinetool/react-spline`. No other library is added without a DECISION.
- API contract (`docs/api/openapi.yaml`) and schema: none. The Postgres service in `ci.yml` is a scaffold with no consumer until EOB-214/EOB-221.
- Security: closes SEC-009, SEC-010, SEC-014 and delivers SR-CI-1..7, SR-K8S-4/5, SR-WEB-1, SR-HDR-2/3 and SR-HDR-1 in report-only mode; SR-K8S-1/2 and SEC-008 in production with EOB-222. Cybersec gate before production (threat model section 11).
- Observability: no new telemetry; the existing OTel env stays. Probes move to `/healthz`/`/readyz`; 30-minute alert watch after each production step.
- Existing specs: `hero-3d`, `career-timeline`, `tech-stack`, `project-showcase`, `aesthetic-theme`, `conversion-footer` keep their behavior, verified by visual regression against the current production image. Note: `hero-3d` describes a Three.js/Spline scene that the current site does not render; removing the unused Spline package does not change rendered behavior (see design.md Open Questions).
- Delivery and infra: the production cutover touches two repos and two gated steps (feature merge to `main`, which also deletes `docker-deploy.yml`, then the `oci-infra` manifests PR). Always Free: no new OCI resources; CI runs on free GitHub-hosted `ubuntu-24.04-arm` runners (public repo).
