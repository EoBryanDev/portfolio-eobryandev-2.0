QA tasks are sized to fit 20 minutes (DECISION D-210-5 in design.md, approved 2026-11-28); EOB-213, EOB-243 and EOB-237 were split and the new tasks are Linear sub-issues of EOB-210.

## 1. Workspace move

- [x] EOB-239 Move the app to `apps/web` with `git mv`; add root `turbo.json` (build, lint, test, typecheck), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tests/*`, `onlyBuiltDependencies` allowlist, `minimumReleaseAge: 1440`), root `biome.json` ignores, `packageManager` pnpm 10.27.0, `engines.node >=24`, `@types/node ^24`, `lucide-react` caret pin, `outputFileTracingRoot`/`turbopack.root`, SR-WEB-1 (`poweredByHeader: false`, no browser source maps, `allowedDevOrigins` dev-only); root `pnpm lint|test|typecheck|build` pass; verify docs/rules/versioning.md is already promoted (frontend)

## 2. Web app changes (parallel, after EOB-239)

- [x] EOB-241 Remove the unused `@splinetool/react-spline` from `apps/web` and the lockfile; lint, tests and build pass (frontend)
- [x] EOB-216 Add `/healthz` and `/readyz` route handlers (`{"status":"ok"}`, `no-store`, no dependencies), `src/lib/flags.ts` (server-only, runtime `FEATURE_*`, default off) with Vitest tests, SR-HDR-2 headers and the ADR 0013 `Content-Security-Policy-Report-Only` in `next.config.ts` (frontend)

## 3. Image and CI

- [x] EOB-242 Add `apps/web/Dockerfile` (`turbo prune web --docker`, Node 24 digest-pinned builder, runner per D-210-3 without npm/corepack/yarn, `USER 1001:1001`, `node apps/web/server.js`, writable `.next/cache` dir, native arm64 `sharp`) and root `.dockerignore`; delete the root `Dockerfile`; image <= 300 MB (devops)
- [x] EOB-212 Add `web-image.yml` (reusable: arm64 build, Trivy image scan fixable HIGH/CRITICAL, Trivy config scan, CycloneDX SBOM, package-manager absence and `@img/sharp-linux-arm64` presence checks), `ci.yml` (`pull_request`, no secrets, SHA-pinned actions, affected `lint typecheck test build`, SCA prod-high/dev-critical, SAST per D-210-4, gitleaks, `postgres:17` service job gated on `apps/api/**`) and `.github/dependabot.yml` (npm, docker, github-actions) (devops)
- [x] EOB-213 Add `tests/e2e/compose.ephemeral.yaml` (services `web` = PR image, `web-baseline` = current production digest from `oci-infra`) and `ephemeral.yml` (`pull_request`, `ubuntu-24.04-arm`, build via `web-image.yml` without push, compose up, wait for both `/readyz`, upload compose logs; confirm `.delivery-system` `staging=none`) (qa)
- [x] EOB-300 Scaffold the `tests/e2e` Playwright workspace (`ephemeral` and `production` projects, a readiness spec), run it from `ephemeral.yml` and upload report, traces and screenshots (qa)
- [x] EOB-219 Add `web-deploy.yml` (push to `main` with the web path filters, `audit` -> `web-image.yml` push `:<sha>` without `:latest` -> `bump` in environment `production-gitops`: fine-grained `INFRA_PAT`, `concurrency: gitops-portfolio`, `git pull --rebase`, digest bump with `kustomize edit set image`, diff assertion); delete `docker-deploy.yml` in the same commit; document `gitops_update_cmd` in `.delivery-system` (devops)

## 4. QA in the ephemeral environment

- [x] EOB-243 E2E of the five sections of the migrated site: Hero, PersonaWords, Tech Stack, Career and Projects visible with their texts, links and images; scroll and entrance animations run; no `console.error`, `pageerror` or failed request, on desktop and mobile viewports (qa)
- [x] EOB-301 Header and health checks: `/healthz` and `/readyz` body and `no-store`; SR-HDR-2 headers and the ADR 0013 report-only CSP on `/`; no `X-Powered-By` on `/` and `/_next/image`; no `*.js.map` served; `securitypolicyviolation` events written to a report artifact (qa)
- [x] EOB-302 Visual regression `web` vs `web-baseline` per section and viewport with masks and a baseline-vs-baseline control run that sets the tolerance; diffs uploaded (qa)
- [x] EOB-237 Production smoke suite in the `production` project (GET only): sections render, health endpoints, headers, `/_next/image` 200 `image/webp`, optimizer negatives N-1..N-3 from docs/qa/eob-204-test-plan.md (qa). The 1 s probe loop script and the deployed-versus-pushed digest check belong to EOB-306/EOB-307

## 5. Release / infra (tracked in Linear, executed after the story and feature PRs are merged; not part of this change's checklist)

Order per design.md D7, as decided by the owner on 2026-11-28 (D-210-1 = A, two-step cutover; D-210-2 = A, EOB-195 merges into main right after this story).

- EOB-303 Owner prerequisites before step 1: environment `production-gitops` with the rotated fine-grained `INFRA_PAT` and the old secret deleted (SEC-007), secret scanning push protection, Dependabot alerts, required checks on the feature branch and `main` (devops, owner action)
- EOB-308 Cybersec closure of SEC-009, SEC-010 and SEC-014 with the CI evidence of threat model section 11; the Cybersec gate precedes step 1 (security)
- EOB-304 Step 1: the owner merges feature EOB-195 into `main` (production gate); `web-deploy.yml` pushes the image and bumps the digest under the current manifests (devops)
- EOB-306 Production smoke part 1: write the 1 s probe loop script for `/` and run it during the step 1 rollout, run the smoke suite with `EXPECT_NEW_IMAGE=1` (new image is live at step 1), plus the deployed-versus-pushed digest check; report linked in Linear (qa)
- EOB-222 `portfolio-web` hardened manifests in `oci-infra` (`web.yaml`, `flags.yaml`, `middleware.yaml`; SR-K8S-1/2, probes `/healthz`/`/readyz`, emptyDirs, `preStop` sleep, `IfNotPresent` by digest, own ServiceAccount); PR validated by `kustomize build`, schema and Trivy config, merged only at step 2 (platform)
- EOB-305 Step 2: deploy of the hardened manifests after the infra gate and the production gate (merge of the EOB-222 PR, Argo CD rollout, rollback plan confirmed) (platform)
- EOB-307 Production smoke part 2 with the probe loop, smoke suite re-run with `EXPECT_NEW_IMAGE=1` during the step 2 rollout, plus pod spec checks (securityContext, limits, probes, SA token off, running digest equals the pushed digest) (qa)
- EOB-309 30-minute alert watch after the step 1 and step 2 rollouts (devops)
