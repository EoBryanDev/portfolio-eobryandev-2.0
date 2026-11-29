## Context

Story EOB-210 (feature EOB-195, FR-10) is step 2 of docs/architecture/overview.md section 2. It follows the SEC-001 hotfix (EOB-204, closed 2026-11-28, threat model 4.1) and is the base of every later story of the epic.

Current state (branch `feat/EOB-210-monorepo-migration`, from `main` at the hotfix merge):

- Single Next.js 16.4.6 app at the repo root (`src/`, `public/`, `next.config.ts` with `output: 'standalone'` and `allowedDevOrigins`), React 19.2.4, GSAP, Tailwind 4, Biome 2.4 (`pnpm lint` = `biome check .`), Vitest 4 component tests (`src/components/*.spec.tsx`), an unused `eslint.config.mjs`, pnpm 10.27.0 without a `packageManager` field. `pnpm-workspace.yaml` only lists `ignoredBuiltDependencies: [sharp, unrs-resolver]`. `lucide-react: "latest"`; `@splinetool/react-spline` declared but not imported.
- Root `Dockerfile`: `node:20-bookworm-slim` (tag, not digest) for builder and runner, corepack in the base, user `nextjs` 1001, `CMD node server.js`. No `.dockerignore`.
- Only workflow `.github/workflows/docker-deploy.yml`: on push to `main` with paths `src/**`, `public/**`, `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `Dockerfile`, itself. Jobs `audit` -> `build-push` (arm64, pushes `:<sha>` and `:latest`, actions by mutable tag) -> `bump-gitops` (classic `INFRA_PAT`, regex bump of `newTag` in `oci-infra` `k8s/apps/apps/portfolio/kustomization.yaml`, push to `main`).
- Production (`oci-infra` `k8s/apps/apps/portfolio/app.yaml`, synced by the Argo `root-app`): Deployment `portfolio-web`, 1 replica, `maxUnavailable: 0`/`maxSurge: 1`, image `portfolio-web` with `imagePullPolicy: Always`, probes on `/`, requests 100m/128Mi, limits 500m/512Mi, no securityContext (SEC-008), default SA token mounted; Service and IngressRoute on `eobryandev.synit.top`. The GHCR package is pulled without an imagePullSecret, so it is public.

Constraints: ADR 0001 (monorepo layout), ADR 0004 (GitOps topology, bump hygiene, pod hardening), ADR 0006 (Vitest everywhere, Postgres 17 in CI), ADR 0012 (no staging; ephemeral validation on story PRs; production smoke after promotion), ADR 0013 (CSP), threat model SR-CI-1..8, SR-K8S-1..5, SR-WEB-1, SR-HDR-1..4, SEC-009/010/014, NFR-A5, NFR-C3, NFR-C6, NFR-C7, Always Free (no new OCI resources).

## Goals / Non-Goals

**Goals:**
- Visitor-invisible move to `apps/web` in a pnpm + Turborepo workspace; root `lint`, `test`, `typecheck`, `build` pass.
- PR CI with the F1 scans, an ephemeral validation workflow, and a path-filtered web deploy that replaces `docker-deploy.yml`.
- A hardened Node 24 web image (SEC-014) and hardened production pod settings, promoted with no downtime.
- QA evidence: E2E, header/health checks, visual regression against the current production image, production smoke.

**Non-Goals:**
- `apps/api`, `packages/api-types`, migrator, API manifests, NetworkPolicies, AppProject, Secrets (EOB-214, EOB-218, EOB-221, EOB-208, EOB-228).
- Consuming the API, `SectionUnavailable`, flag consumers (EOB-218). The flag module ships without a consumer, so the home route stays statically prerendered in this story.
- Image optimizer hardening (`remotePatterns`, sizes, SVG off: EOB-256), Cloudflare rate limits (EOB-209), dashboards and alerts (EOB-220).
- Enforcing CSP (ADR 0013: after report-only in the ephemeral environment and a period in production), OTel instrumentation of the web.
- Changing component code, UI or copy. Designer: no UI work. DBA: no data work (the CI Postgres service is a scaffold).

## Decisions

### D1. Workspace layout and tooling (ADR 0001)
- `git mv` of `src/`, `public/`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `vitest.config.ts`, `vitest.setup.ts`, `eslint.config.mjs`, `next-env.d.ts` (if tracked) to `apps/web/`; `apps/web/package.json` named `web` holds the app dependencies; the root `package.json` holds only `turbo`, `@biomejs/biome` and workspace scripts, `"packageManager": "pnpm@10.27.0"`, `engines.node: ">=24"`.
- `pnpm-workspace.yaml`: `packages: [apps/*, packages/*, tests/*]`; `minimumReleaseAge: 1440`; `onlyBuiltDependencies:` an explicit list, starting empty and extended only with packages whose install script is required for the build (each addition named in the task PR and reviewed); keep `ignoredBuiltDependencies` for `sharp` (prebuilt `@img/*` binaries, no script needed) and `unrs-resolver`.
- `turbo.json`: tasks `build` (outputs `.next/**`, excluding `.next/cache/**`), `lint`, `test` (outputs `coverage/**`), `typecheck`; `TURBO_TELEMETRY_DISABLED=1` in CI; no remote cache (no Vercel account; local and `actions/cache` only).
- Root `biome.json` stays the single config (docs/rules/linting.md); ignore `**/.next`, `**/.turbo`, `**/coverage`, `tests/e2e/test-results`, `tests/e2e/playwright-report`.
- `next.config.ts`: `outputFileTracingRoot` and `turbopack.root` set to the repo root; standalone server at `.next/standalone/apps/web/server.js`; `poweredByHeader: false`, `productionBrowserSourceMaps: false`; `allowedDevOrigins` only when `NODE_ENV !== 'production'` (SR-WEB-1).
- `lucide-react` pinned to `^<installed version>` (SEC-009); `@types/node` to `^24`; `@splinetool/react-spline` removed (ADR 0013).
- The existing `eslint.config.mjs` moves unchanged (removing ESLint is out of scope; lint stays `biome check`).
- `docs/rules/versioning.md` was already promoted (commit `effe792`); EOB-239 only verifies it.
- Alternatives rejected: keeping Playwright inside `apps/web` (every E2E edit would match `apps/web/**` and redeploy the site); Nx (ADR 0001).

### D2. Playwright workspace `tests/e2e`
`@playwright/test` (stack default for QA E2E) lives in a private workspace package `tests/e2e` with projects `ephemeral` (base URLs of the two compose services) and `production` (`https://eobryandev.synit.top`, GET only). It is outside `apps/web/**`, so test-only changes never trigger `web-deploy.yml`. Visual regression baselines are not committed: each run captures the current production image (pulled by the digest in `oci-infra` kustomization) and the PR image in the same runner and compares them, following docs/qa/eob-204-test-plan.md section 4 (masks for `canvas` and the Hero binary pattern, `animations: 'disabled'`, fonts loaded, `maxDiffPixelRatio` derived from a baseline-vs-baseline control run).

### D3. Web image (`apps/web/Dockerfile`, EOB-242)
Stages: `pruner` (`turbo prune web --docker`) -> `builder` (`node:24-<debian>-slim@sha256:...`, pnpm 10.27.0 activated with corepack in the builder only, `pnpm install --frozen-lockfile` from `out/json` + lockfile, then `out/full`, `pnpm turbo run build --filter=web`) -> `runner`. The runner copies only `apps/web/.next/standalone`, `.next/static` and `public`, sets `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0`, `USER 1001:1001`, creates `apps/web/.next/cache` owned by 1001, and starts `apps/web/server.js` with the distroless entrypoint (`/nodejs/bin/node`). Runner base: `gcr.io/distroless/nodejs24-debian13@sha256:...` (decision D-210-3, amended 2026-11-28 from debian12; no shell, no npm/corepack/yarn; the digest is the multi-arch index digest). The writable cache dir is created in the builder and copied with `--chown=1001:1001`, since the runner has no shell to run `mkdir`. Built natively on `ubuntu-24.04-arm` so pnpm resolves `@img/sharp-linux-arm64`. `.dockerignore` at the repo root (build context is the root): `.git`, `**/node_modules`, `**/.next`, `**/.turbo`, `**/coverage`, `.env*`, `*.pem`, `docs/`, `openspec/`, `tests/`, `.github/`. The root `Dockerfile` is deleted. NFR-C7: image <= 300 MB.

### D4. Workflows (EOB-212, EOB-213, EOB-219)
All workflows: actions pinned by commit SHA (Dependabot updates them), top-level `permissions: contents: read`, `pull_request` only for PR events, no secrets on PRs.
- `web-image.yml` (`workflow_call`, inputs `push: boolean`): build arm64 image from `apps/web/Dockerfile`, Trivy (digest-pinned `aquasec/trivy` image or SHA-pinned action) `--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1` on the image, Trivy config scan of the Dockerfile (SR-CI-6), CycloneDX SBOM artifact, filesystem check that `npm`/`corepack`/`yarn` are absent and `@img/sharp-linux-arm64` is present (via `docker create` + `docker export`, works without a shell). Push only when `push: true`, tag `:<short sha>`, output the digest. One definition, so PR runs prove the exact build that `main` will push.
- `ci.yml` (`pull_request`): install with `--frozen-lockfile`; `pnpm turbo run lint typecheck test build --filter=...[origin/${{ github.base_ref }}]`; SCA: `pnpm audit --prod --audit-level=high` (fail) and `pnpm audit --audit-level=critical` (fail) with the high dev report as artifact (SR-CI-2); SAST with CodeQL (`github/codeql-action`, `javascript-typescript`, SHA-pinned; decision D-210-4); gitleaks via its digest-pinned container (full history on the first run, PR range afterwards; avoids the gitleaks-action license question); `web-image.yml` with `push: false` when web inputs changed; a `api-integration` job with a `postgres:17` service gated on `apps/api/**` changes (no consumer until EOB-214/EOB-221; ADR 0006).
- `ephemeral.yml` (`pull_request` into feature branches, `ubuntu-24.04-arm`): builds the PR image (`web-image.yml`, no push), `docker compose -f tests/e2e/compose.ephemeral.yaml up` with services `web` (PR image, `CONTENT_REVALIDATE_SECONDS=0`, flags off) and `web-baseline` (current production digest), waits for `/readyz`, runs `pnpm --filter e2e test --project=ephemeral`, uploads report, traces, screenshots, diffs and CSP violation log (14-day retention). The `postgres:17`, migrator and API services join in EOB-263/EOB-265.
- `web-deploy.yml` (push to `main`, paths `apps/web/**`, `packages/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `package.json`, `.github/workflows/web-deploy.yml`, `.github/workflows/web-image.yml`; `workflow_dispatch` for re-runs): `audit` -> `web-image.yml` (`push: true`, `packages: write` only there) -> `bump` (GitHub environment `production-gitops` holding a fine-grained `INFRA_PAT`, `concurrency: gitops-portfolio`, `git pull --rebase`, `kustomize edit set image ghcr.io/eobryandev/portfolio-web=ghcr.io/eobryandev/portfolio-web@<digest>`, assert `git diff --name-only` == `k8s/apps/apps/portfolio/kustomization.yaml`, commit `chore: portfolio-web <sha>`). No `:latest`. `docker-deploy.yml` is deleted in the same task.
- `.github/dependabot.yml`: `npm` (root, weekly, grouped, `cooldown` aligned with `minimumReleaseAge`), `docker` (`/apps/web`), `github-actions` (`/`).
- `.delivery-system`: `staging=none` is already set; EOB-219 fills `gitops_update_cmd` if the scripts need it (pipeline-driven bump, so it may stay empty; DevOps documents the choice).
- Repo settings outside git (owner): GitHub secret scanning with push protection, Dependabot alerts, environment `production-gitops` with the rotated fine-grained PAT, required checks on the feature and `main` branches.

### D5. Web runtime endpoints, flags and headers (EOB-216)
- `apps/web/src/app/healthz/route.ts` and `readyz/route.ts`: `GET` only, `dynamic = 'force-dynamic'`, `{"status":"ok"}`, `Cache-Control: no-store` (SR-HDR-3, NFR-F4). Readiness never depends on the API (FR-12, ADR 0004 detail 3).
- `apps/web/src/lib/flags.ts`: `import 'server-only'`, reads `process.env.FEATURE_*` inside the function (not at module scope), `'true'` = on, anything else = off; Vitest unit tests.
- `next.config.ts` `headers()`: SR-HDR-2 set as in ADR 0013 (ADR 0013 omits `interest-cohort=()`, which supersedes the threat model list) and `Content-Security-Policy-Report-Only` with the ADR 0013 policy on `/:path*`. No `report-uri`/`report-to` endpoint (no reporting backend); violations are collected by Playwright in the ephemeral run and by the browser console in production. The expected `next/image` `style` attribute violation is recorded, not fixed (ADR 0013 consequence).

### D6. Production manifests (EOB-222, `oci-infra`)
`k8s/apps/apps/portfolio/web.yaml` (split from `app.yaml`): SR-K8S-1 securityContext (pod and container), emptyDirs `/tmp` (64Mi) and `/app/apps/web/.next/cache` (256Mi), requests 100m/192Mi, limits 500m/512Mi, ephemeral-storage 512Mi (NFR-C3), readiness `/readyz` (period 5 s), liveness `/healthz`, `startupProbe` within NFR-C6 (15 s), `terminationGracePeriodSeconds: 30` with the native `lifecycle.preStop.sleep` action (`seconds: 5`; decision D-210-3: no exec hooks, the distroless runner has no shell or `sleep` binary; EOB-222 confirms the K3s version supports it, Kubernetes >= 1.30, and raises a blocker if not), `imagePullPolicy: IfNotPresent` with the digest, dedicated ServiceAccount with `automountServiceAccountToken: false`; `flags.yaml` ConfigMap `portfolio-flags` (both flags `"false"`) via `envFrom`; `middleware.yaml` Traefik `InFlightReq` (amount 50) on the IngressRoute. The `images[]` entry is kept so the CI bump keeps working. Validated in the `oci-infra` PR with `kustomize build`, schema validation and Trivy config (SR-CI-6). Argo Application/AppProject split is EOB-208, not this task.

### D7. Cutover (decisions D-210-1 = A, D-210-2 = A)
Facts that drive the order:
- GitHub runs a workflow from the pushed commit's tree, so deleting `docker-deploy.yml` in the same merge as adding `web-deploy.yml` means exactly one pipeline runs on that merge. Leaving both would run the old one against a deleted root `Dockerfile` (fails, no bump) and must be avoided.
- The new image is compatible with the current manifests (port 3000, non-root, probes on `/` still answer, writable root filesystem). The current image (`34abed4`) is not compatible with the new manifests: it has no `/healthz`/`/readyz`, and its cache path is `/app/.next/cache`, so a manifests-first apply leaves a new pod failing probes (no downtime thanks to `maxUnavailable: 0`, but a stuck, degraded rollout).
- Story merges into the feature branch do not deploy; production changes only when the owner merges the feature PR into `main`.

Plan (D-210-1 option A, two gated steps):
1. Right after the EOB-210 story PR merges into the feature branch, the owner merges feature EOB-195 into `main` (Cybersec gate + production gate; D-210-2). That merge commit deletes `docker-deploy.yml` and adds `web-deploy.yml`. `web-deploy.yml` builds, scans, pushes `:<sha>` and bumps the digest in the existing `app.yaml` setup. Rolling update with readiness on `/`, `maxUnavailable: 0`. QA runs smoke part 1 (suite with `EXPECT_NEW_IMAGE=1`: the new image already serves `/healthz`, `/readyz`, SR-HDR-2 headers, no `X-Powered-By`) and the no-downtime probe loop.
2. Infra gate + production gate: merge the EOB-222 `oci-infra` PR (rebased on the bot bump, not touching the `images[]` digest). Rolling update to the hardened pod spec with `/healthz`/`/readyz`. QA runs smoke part 2 (suite again with `EXPECT_NEW_IMAGE=1`; adds pod spec and hardening checks) and the probe loop.
3. 30-minute watch of the existing alerts after each step (DevOps).

Rollback: step 2 by `git revert` of the manifests commit (back to the step 1 state); step 1 by `git revert` of the bump commit (back to `34abed4`; the old image works with the old manifests). Each needs the rollback gate. Reverting the app-repo merge is not needed to roll back production.

## Risks / Trade-offs

- [Visual parity flakiness: EOB-204 mobile pixel parity was unstable even for the control] -> baseline and candidate on the same runner in the same job, control run sets the tolerance, masks for random regions; a residual mobile difference goes to human review with screenshots, as accepted in EOB-204.
- [`turbo prune` output and `pnpm-workspace.yaml` settings (`minimumReleaseAge`, `onlyBuiltDependencies`) not carried into the pruned workspace] -> EOB-242 verifies the pruned file and the frozen install inside the builder; fail the build if the settings are missing.
- [Next standalone in a monorepo misses traced files (fonts, `sharp`)] -> `outputFileTracingRoot` at the root; the image filesystem check and the `/_next/image` E2E check in the ephemeral run.
- [Trivy `--ignore-unfixed` hides unfixable high/critical OS findings] -> required by SR-CI-3 wording ("fixable"); the full report (including unfixed) is uploaded and reviewed by Cybersec at the production gate; distroless (D-210-3 option A) minimizes them.
- [Trivy action supply chain] -> pin by SHA or run the digest-pinned container; no secrets in the scan job.
- [Two production steps double the gate overhead] -> accepted for a clean rollback boundary per step (D-210-1).
- [Bot bump and the EOB-222 PR edit the same `kustomization.yaml`] -> EOB-222 never edits `images[]`; rebase before merge; the bump job's `git pull --rebase` handles the other direction.
- [Distroless has no shell for debugging] -> `kubectl debug` with an ephemeral container; probes are HTTP, no exec probes.
- [Classic `INFRA_PAT` still in repo secrets after cutover] -> owner rotates to the fine-grained PAT in the `production-gitops` environment and deletes the old secret before step 1 (SEC-007).
- [The new CI checks run for the first time on this story's own PR] -> expected; findings are fixed in the story or escalated as SR-CI-8 exceptions (user acceptance only).

## Migration Plan

See D7 for production. In the repo: EOB-239 (move) first; EOB-241, EOB-216, EOB-242, EOB-212 in parallel on top of it; EOB-213 after EOB-242; EOB-219 after EOB-212 and EOB-242; QA suites after EOB-213 and EOB-216; EOB-237 suite authoring last. The story PR into the feature branch runs `ci.yml` and `ephemeral.yml`; merge only with both green and the QA artifacts linked in Linear. The EOB-222 `oci-infra` PR can be prepared and validated in parallel but is merged only at step 2.

## Decisions recorded

Owner decisions of 2026-11-28 (also recorded as Linear comments by the orchestrator):

- **D-210-1 Cutover order = A.** Two steps: the feature merge into `main` deploys the new image under the current manifests and deletes `docker-deploy.yml` in the same commit; the hardened manifests (EOB-222) ship as a second step behind the infra gate and the production gate. Rejected: B (single step with a held bump; one rollout mixes image and manifest faults), C (manifests first; the current image has no `/healthz`/`/readyz`).
- **D-210-2 Promotion timing = A.** EOB-195 is merged into `main` right after EOB-210; the remaining epic work continues on a new feature branch created from `main`. Rejected: B (promote only when the whole feature is done; large production change, AC4/AC5 delayed).
- **D-210-3 Runner base = A.** `gcr.io/distroless/nodejs24` (Debian) pinned by digest for the runner stage; the builder stays on `node:24-*-slim` by digest. `preStop` uses the native Kubernetes `sleep` action, with no shell and no exec hooks. Rejected: B (`node:24-slim` with the package managers deleted; shell present, more OS findings). Amended 2026-11-28 to debian13 because debian12 had 7 fixable libssl3 CVEs (1 critical, CVE-2026-31789); the builder stays on `node:24-bookworm-slim` by digest (verified: build, sharp, smoke pass with the debian13 runner).
- **D-210-4 SAST = A (CodeQL)**, the default unless the owner objects at the proposal gate. Rejected: B (Semgrep CE; revisit if SR-API-6 custom rules for apps/api cannot be expressed in CodeQL or Biome).
- **D-210-5 QA task sizing: splits approved.** EOB-213 -> EOB-213 + scaffold task; EOB-243 -> E2E + headers/health/CSP + visual regression; EOB-237 = suite authoring, with the two production runs as separate release tasks; the 30-minute alert watches belong to DevOps. The PO creates the Linear tasks and owns tasks.md.
- **Owner exception 2026-11-28 (EOB-239):** `minimumReleaseAgeExclude` lists `sharp` and its `@img/*` packages one by one (no wildcard) so the lockfile keeps sharp 0.35.6 (libvips 1.3.5), already in production. Temporary: remove after 2026-11-29 19:02 UTC.

No new ADR: D-210-1/2 are delivery sequencing for this story, D-210-3 applies SEC-014 inside the Docker defaults, D-210-4 picks one of the SR-CI-4 options. The overview (section 8) reflects D-210-3 and D-210-4.

## Open Questions

None pending for this story. Earlier options, kept for traceability:
- **D-210-1 Cutover order.** A: image first under the current manifests, then hardened manifests (two gated steps, clean rollback per step; recommended). B: single step: the first `web-deploy.yml` run pushes but its bump waits on the `production-gitops` environment approval and is skipped; the EOB-222 PR sets the new digest and the hardened manifests together (one rollout, one gate pair, harder to tell an image fault from a manifest fault). C: manifests first (rejected: the current image lacks `/healthz`/`/readyz`, the rollout stalls).
- **D-210-2 Promotion timing.** A: the owner merges EOB-195 into `main` right after EOB-210, and the feature branch continues for the next stories (small blast radius, AC4/AC5 met in this story; recommended). B: promote only when the whole feature EOB-195 is done (one big production change, AC4/AC5 wait for months of work).
- **D-210-3 Runner base (SEC-014).** A: `gcr.io/distroless/nodejs24-debian13` (originally debian12, amended 2026-11-28) by digest: no shell, no package managers, fewest OS packages; no shell for debugging and no `sleep` for exec hooks (recommended). B: `node:24-bookworm-slim`/`trixie-slim` by digest with npm, npx, corepack and yarn deleted in the runner: familiar, shell available, more OS findings to triage.
- **D-210-4 SAST tool (SR-CI-4).** A: CodeQL (`github/codeql-action`, free for public repos, results in the Security tab; SR-WEB-2 is already enforced by Biome `noDangerouslySetInnerHtml`; recommended). B: Semgrep CE (easier custom rules for SR-API-6, needs its rule packs pinned).
- **D-210-5 QA task sizing.** Every QA task must fit in 20 minutes; EOB-213, EOB-243 and EOB-237 do not. Proposed splits are in tasks.md with placeholder IDs `EOB-NEW-n`; the orchestrator creates the Linear sub-issues and replaces the placeholders after approval.

## Follow-ups (outside this change)

- **Stale spec `openspec/specs/hero-3d`:** it requires an interactive Three.js/Spline 3D scene, but the current Hero renders a 2D particle canvas and never imported Spline. This change does not modify the spec. A separate spec-only change (new Linear item for the PO) should align it with the real Hero.
