## Context

Story EOB-204 (feature EOB-194) closes threat-model finding SEC-001 (docs/security/threat-model.md) and satisfies prerequisite SR-IMG-0 of ADR 0009 (docs/adr/0009-image-delivery.md). It is step 0 of docs/architecture/overview.md section 2 and ships alone, on the current single-app repo, before any epic work.

Current state (lockfile at `c45646e`, the deployed image tag):

- `next@16.2.6`, `eslint-config-next@16.2.6`, `react`/`react-dom@19.2.4`, built with `output: 'standalone'` (next.config.ts) in a two-stage `node:20-bookworm-slim` Dockerfile, natively on `ubuntu-24.04-arm` (linux/arm64), pushed to GHCR and promoted by a GitOps tag bump in `oci-infra`.
- `next` pulls `sharp@0.34.5` (optional dependency, used by the image optimizer), `postcss@8.4.31` (exact pin), `styled-jsx@5.1.6` (which links the dev tree's `@babel/core@7.29.0`, `browserslist@4.28.2`), `baseline-browser-mapping@2.10.29`. `postcss@8.5.14` also exists through the Tailwind dev toolchain; `nanoid@3.3.12` and `source-map-js@1.2.1` hang off postcss.
- App surface touched by the upgrade: App Router, `next/font/google` (Geist), `next/image` with local sources only (`/hero-me.png` with `priority`, project images under `public/`), `next/link`, client components using GSAP + `@gsap/react` + ScrollTrigger. No middleware/proxy, no rewrites, no Server Actions, no `use cache`, no `next/og`, no `images` config. `@splinetool/react-spline` is declared but not imported anywhere in `src/` (its removal is F1 work).
- No PR CI exists; the only workflow is `.github/workflows/docker-deploy.yml` (push to `main`).

`pnpm audit --prod` on 2026-11-28: 39 advisories (5 critical, 16 high, 16 moderate, 2 low). Every one has a published fix:

| Package (path) | Advisories | Fixed in |
|---|---|---|
| `next` | 5 critical (RCE in image optimizer x2, `use cache`, `next/og`, Windows), 8 high, 13 moderate, 1 low | 16.2.11 / 16.3.3 / 16.3.6 / 16.3.8 / **16.4.1** / **16.4.5** |
| `sharp` (`next>sharp`) | 3 high (libvips, libheif, librsvg) | 0.35.5 |
| `postcss` (`next>postcss`) | 3 high, 2 moderate | 8.5.23 (covers the 8.5.18 floor) |
| `nanoid` (`next>postcss>nanoid`) | 2 high | 3.3.18 |
| `source-map-js` (`next>postcss>source-map-js`) | 1 high | 1.2.2 |
| `browserslist` (`next>styled-jsx>@babel/core>...`) | 2 high | 4.28.7 |
| `baseline-browser-mapping` (`next>`) | 1 moderate | 2.11.0 |
| `@babel/core` (`next>styled-jsx>@babel/core`) | 1 low | 7.29.6 |

Note: the scan-time floor `>= 16.4.1` in SEC-001 and the spec leaves 5 moderate `next` advisories open (fixed only in 16.4.5, among them "SVG rejection bypass in the image optimization" and "cross-client response injection in self-hosted apps", both relevant to this deployment).

## Goals / Non-Goals

**Goals:**
- Zero open advisories in `pnpm audit --prod` (all severities), not just "no high/critical", so the epic starts from a clean baseline.
- Upgrade within the current major and stack: no change to the app's source, config semantics, UI, contract or infrastructure.
- Prove the standalone arm64 image still optimizes images (sharp binary present) and the site renders identically.
- Leave a blocking audit gate in the deploy workflow so a regression cannot be pushed silently.
- Rollback in minutes to the previous image tag.

**Non-Goals:**
- Monorepo move (ADR 0001, F1), per-app Dockerfiles, `.dockerignore`, SHA-pinned actions, stopping `:latest`, Trivy/CodeQL/gitleaks (SR-CI-1, SR-CI-3..7): all F1.
- Removing `@splinetool/react-spline`, pinning `lucide-react` (SEC-009): F1.
- React upgrade beyond what is installed (19.2.4 satisfies Next's peer `^19.0.0`; no React advisory is open).
- ESLint 10 (supported from `eslint-config-next@16.4.0` but not required; stays on `eslint@^9`).
- Adopting new Next features (Cache Components, Partial Prefetching, `next upgrade --agent` future defaults), replacing the deprecated `priority` prop with `preload`, `images` hardening (SR-IMG-1..6 belong to F7 with ADR 0009).
- Dev-only advisories (full audit: 98) beyond what the refresh fixes for free; they are reported, not gated, per SR-CI-2.
- Base image change (see Open Questions, DECISION D-HF-1).
- UI: none. Data: none (no schema, no migration, no DB access in this app).

## Decisions

### D1. Target versions (exact pins in the lockfile)

| Package | From | To | Where | Why |
|---|---|---|---|---|
| `next` | 16.2.6 | **16.4.6** (exact, as today) | `package.json` dependencies | npm `latest` on the 16 line; first release clearing every `next` advisory (16.4.5) plus the latest patch. Same major, so the v16 guide's breaking changes were already absorbed at 16.0-16.2. |
| `eslint-config-next` | 16.2.6 | **16.4.6** (exact) | devDependencies | Must match `next`; supports ESLint 9. |
| `sharp` | 0.34.5 | **0.35.6** (latest, satisfies Next's `^0.35.5`) | transitive only (`next` optional dep) | Clears the 3 libvips/libheif/librsvg highs. Not added as a direct dependency: Next declares it and the standalone tracer copies it. |
| `postcss` (Next's) | 8.4.31 | **8.5.23** (exact pin by Next 16.4.6) | transitive | Clears all postcss advisories (highest floor is 8.5.23). |
| `postcss` (Tailwind toolchain) | 8.5.14 | **8.5.34** (latest) | transitive, dev | Build-time only, but brought to >= 8.5.18 so no copy in the lockfile is below the floor. |
| `nanoid` | 3.3.12 | 3.3.20 | transitive | Postcss 8.5.23 requires `^3.3.16`. |
| `source-map-js` | 1.2.1 | 1.2.4 | transitive | 1.2.1 still satisfies postcss's `^1.2.1`, so it must be refreshed explicitly. |
| `@babel/core` | 7.29.0 | 7.29.16 (v7 line, not 8.x) | transitive (dev tree, linked into styled-jsx's optional peer) | Clears the low; stays on 7 to avoid a Babel major. |
| `browserslist` | 4.28.2 | 4.29.6 | transitive | Within `@babel/helper-compilation-targets` range `^4.24.0`. |
| `baseline-browser-mapping` | 2.10.29 | 2.11.40 | transitive | Within Next's `^2.9.19`. |
| `react`, `react-dom` | 19.2.4 | unchanged | | Peer satisfied; no advisory; avoids widening the change. |

Method: `pnpm add next@16.4.6` and `pnpm add -D eslint-config-next@16.4.6`, then `pnpm update --depth Infinity sharp postcss nanoid source-map-js @babel/core browserslist baseline-browser-mapping` (in-range lockfile refresh; no `package.json` range changes for transitive deps). Only if a transitive package refuses to move within its range, add a floor in `pnpm-workspace.yaml` `overrides` (pnpm 10 location), e.g. `source-map-js: ^1.2.2`, and record it in the PR.

Alternatives considered:
- `next@16.4.1` (the scan-time floor): rejected, leaves 5 moderate image-optimizer/self-hosting advisories open for no benefit (same minor).
- `next@16.5.0-rc.0` / canary: rejected, pre-release in production.
- Backport line `15.5.x`: rejected, downgrade across a major with breaking changes in reverse.
- `pnpm.overrides` for everything up front: rejected as first choice; overrides outlive the reason they were added and must be removed by hand. Fallback only.
- `npx next@canary upgrade --agent` / `next upgrade`: rejected as the mechanism; the bump is a plain version change, and the agent flow writes `experimental.agentUpgrade` into `next.config.ts`, which is a config change outside the hotfix.

No ADR: no technology, pattern or default changes; this is a patch-level upgrade inside the accepted stack. The decision trail is SEC-001, SR-IMG-0 and this design.

### D2. Next 16.2 -> 16.4 compatibility for this app (from the bundled v16 upgrade guide)

Checked against `node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md` of 16.4.6:

- **Breaking changes of Next 16** (async request APIs, middleware->proxy, `next lint` removal, Turbopack default, image defaults `qualities: [75]`, `minimumCacheTTL` 4 h, `maximumRedirects`, local IP restriction, local images with query strings): all landed in 16.0, already in effect on 16.2.6. None newly applies.
- **Removed in 16.3/16.4**: `experimental.viewTransition` (16.3), `experimental.appNewScrollHandler` (16.4). Neither is set in next.config.ts. No action.
- **Standalone output**: unchanged contract (`.next/standalone/server.js`, `public` and `.next/static` copied manually, which the Dockerfile already does). No action.
- **Image optimizer**: `next/image` reference version history has no change after 16.1.7; app uses local, query-less sources, so behavior is unchanged. `priority` stays (deprecated since 16.0, still functional); migrating to `preload` is not part of a hotfix.
- **React 19**: peer `^19.0.0`; App Router uses the bundled React canary, as on 16.2. Installed 19.2.4 stays.
- **GSAP / @gsap/react**: client-only, peers on `react >=17` and `gsap ^3.12.5`; unaffected by Next. ScrollTrigger behavior can be affected by the scroll handler change (16.3 enabled the new scroll handler by default; it "leaves focus unchanged"); this only affects client-side navigations, and the site is a single page, so risk is low and covered by visual parity.
- **Spline**: not imported; its optional peer `next >=14.2.0` accepts 16.4. No runtime effect.
- **Node**: `engines.node >= 20.9.0`; the Docker image (Node 20) and local dev (Node 24) both satisfy it.
- **Upgrade reminders (new, 16.4)**: `experimental.agentUpgrade` defaults to `security` and may print or, when it detects a coding agent, stop `next dev`/`next build` once if the installed version has an advisory. On 16.4.6 there is none, so no effect today. Not configured in this hotfix (Non-Goal); see Risks.

Conclusion: no source or config change is expected. If the build or tests require one, the developer stops and escalates (scope check), except trivial type fixes that do not change behavior.

### D3. Sharp in the standalone arm64 image

`sharp` is in `ignoredBuiltDependencies` in `pnpm-workspace.yaml`. Sharp 0.35.x has no install script; it resolves prebuilt binaries through optional dependencies (`@img/sharp-linux-arm64` + `@img/sharp-libvips-linux-arm64` 1.3.5). The image is built natively on arm64, so pnpm installs the arm64 variant and Next's output tracing copies it into `.next/standalone/node_modules/.pnpm/`. No Dockerfile change. Verification is explicit (see Verification) because a missing binary fails only at request time.

Alternative rejected: moving `sharp` to `onlyBuiltDependencies` or adding it as a direct dependency; unnecessary for 0.35 and touches SR-CI-1 policy owned by F1.

### D4. Audit gate in the deploy workflow

Add one job `audit` to `.github/workflows/docker-deploy.yml`, required by `build-push` (`needs: audit`): checkout, `pnpm/action-setup` + `actions/setup-node` with the repo's pnpm 10.27.0, `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm audit --prod --audit-level=high`. `permissions: contents: read` only, no secrets. This blocks an image push on any high/critical production advisory (SR-CI-2 minimum) until F1 replaces it with the full PR pipeline. The same job also runs `pnpm lint` and `pnpm test`; `pnpm build` is already exercised by the Docker build in `build-push`.

Alternative rejected: `RUN pnpm audit` inside the Dockerfile builder stage (network-dependent layer, defeats build cache, ships audit behaviour inside the image recipe). Alternative rejected: a new PR workflow now (that is F1 SR-CI-7 scope with action pinning).

The proposal's Impact and EOB-238's scope include `.github/workflows/docker-deploy.yml` (app-repo CI, not infrastructure, so no infra gate).

## Verification

Task EOB-240 (QA, with the developer's evidence from EOB-238):

1. **Audit**: `pnpm audit --prod` reports 0 advisories (target) and `pnpm audit --prod --audit-level=high` exits 0 (gate). `pnpm why next sharp postcss` shows next 16.4.6, sharp 0.35.6, every postcss >= 8.5.23. Full `pnpm audit` result attached for the record (dev advisories reported only).
2. **Static checks**: `pnpm install --frozen-lockfile` clean; `pnpm lint` (Biome) passes; `pnpm exec tsc --noEmit` passes.
3. **Unit tests**: `pnpm test` (Vitest, 7 component specs) passes unchanged.
4. **Build**: `pnpm build` succeeds with no new warnings relevant to config; `.next/standalone/server.js` exists.
5. **Image**: `docker buildx build --platform linux/arm64 --target runner` succeeds; inside the image, `find /app/node_modules -path '*@img/sharp-linux-arm64*' -name '*.node'` returns the binary; size within NFR-C7 (web <= 300 MB) or no worse than the current image.
6. **Runtime smoke (local container)**: `/` returns 200; `/_next/image?url=%2Fhero-me.png&w=1080&q=75` returns 200 with `content-type: image/webp` (or avif); a project image under `public/` likewise; no server error in logs; no browser console errors.
7. **Visual parity**: before/after screenshots (desktop + mobile) of every section, including GSAP/ScrollTrigger animations triggered by scroll.
8. **CI**: the new `audit` job passes on the merge to `main`, then `build-push` and `bump-gitops` run.
9. **Production smoke (EOB-261)**: same checks 6-7 against `https://eobryandev.synit.top`, 30-minute alert watch; Cybersec re-runs the audit against the deployed tag and records SEC-001 closed in docs/security/threat-model.md.

## Risks / Trade-offs

- [Transitive packages stay on vulnerable versions because they still satisfy their ranges (e.g. `source-map-js@1.2.1`)] -> explicit `pnpm update --depth Infinity` list in D1; audit gate fails otherwise; overrides as fallback.
- [Sharp arm64 binary missing from the standalone output, optimizer returns 500 at runtime] -> before merge: the x64 image analogue of steps 5-6 plus static lockfile evidence (`sharp@0.35.6` resolves `@img/sharp-linux-arm64@0.35.6` and `@img/sharp-libvips-linux-arm64@1.3.5`); the real arm64 check runs on promotion in EOB-261 and the production smoke test (user decision, see Decisions recorded). Residual risk: a failure is first seen in production, and a rollback restores the RCE exposure, so a forward fix is preferred.
- [The `needs: audit` gate does not actually block the push] -> before merge: workflow review and the audit command failing on the baseline lockfile (QA W-4b); the real blocking behavior is proven on the first run on `main` (EOB-261), because the pipeline only runs on push to `main` (user decision, see Decisions recorded).
- [Hidden behavior change between 16.2 and 16.4 (scroll handler, RSC/prefetch changes) alters animations] -> visual parity with scroll-triggered animations; single-page site limits exposure.
- [Next upgrade reminder (`experimental.agentUpgrade`, default `security`) interrupts a CI or agent `next build` when a future advisory hits 16.4.6] -> acceptable: it is a signal, not a silent failure. If it blocks CI builds, set `experimental.agentUpgrade: false` in a follow-up and rely on the audit gate (decision for F1).
- [`lucide-react: "latest"` resolves a different version on a fresh lockfile refresh] -> do not run a global `pnpm update`; only the named packages move. `--frozen-lockfile` in CI and Docker.
- [New advisory published between merge and deploy] -> the audit job runs on the merge commit; a failure blocks the push and is handled as a new hotfix or an SR-CI-8 exception (user acceptance).
- [Deploy on `main` pushes `:latest` and uses mutable action tags] -> pre-existing (SEC-009), F1.
- [Trade-off: going to 16.4.6 rather than the 16.4.1 floor] -> slightly larger diff within the same minor, in exchange for clearing all `next` advisories.

## Migration Plan

1. EOB-238 on its task branch: bumps per D1, audit job per D4, evidence for Verification 1-5.
2. EOB-240: QA verification 1-7 on the story branch.
3. EOB-260: PRs story -> feature -> main (user merges); Cybersec review on the PR (security impact); on merge, the workflow runs `audit` -> `build-push` (tag = short SHA) -> `bump-gitops`; the production gate is the owner's merge of the feature PR into `main` (no `gitops-promote`).
4. EOB-261: production smoke, alert watch, SEC-001 closure.

**Rollback** (gated, minutes): revert the `chore: portfolio image <sha>` commit in `EoBryanDev/oci-infra` (`k8s/apps/apps/portfolio/kustomization.yaml` back to `newTag: c45646e`, the current production tag); Argo CD syncs the previous image. Code rollback, if needed afterwards: `git revert` of the hotfix merge on `main`. Note that rolling back restores the critical RCE exposure, so it is a last resort; the preferred path for a functional regression is a forward fix.

**Always Free**: no change to build or runtime resources. Same runner (`ubuntu-24.04-arm`, free for public repos), one extra short job (~1 min) in the existing workflow, same base image, same pod requests/limits (NFR-C3), same single replica, no new cloud resources. Image size is expected to stay within +/- a few MB (sharp/libvips 1.3.5 binaries).

## Decisions recorded

User decisions of 2026-11-28 (reported by the orchestrator):
- **Validation on promotion**: the arm64 sharp binary check (Verification 5-6 on the real linux/arm64 image) and the proof that `needs: audit` blocks a push (Verification 8) are validated on promotion, in EOB-261 and the production smoke test, not before merge. Reason: the pipeline only runs on push to `main`, and a PR/CI trigger is F1 scope (SR-CI-7). This deviates from ADR 0012's pre-merge ephemeral validation for this story only (noted in the ADR).
- **Production gate**: the owner's merge of the feature PR into `main` is the production gate; the pipeline deploys on that merge (`audit` -> `build-push` -> `bump-gitops`), and `gitops-promote` is not used.
- **D-HF-1 resolved as option A**: Node 20 stays in this hotfix; Node 24 moves with the monorepo (EOB-210 / EOB-242).

## Open Questions

- **DECISION D-HF-1 (base image, user; resolved as A, see Decisions recorded)**: the Dockerfile uses `node:20-bookworm-slim`; Node 20 reached end of life on 2026-04-30 and no longer receives security fixes. Options: (A, recommended) keep Node 20 in this hotfix to close the RCE fastest with the smallest change, and move to Node 24 LTS (pinned by digest) in F1's per-app Dockerfiles; (B) bump the base image to `node:24-bookworm-slim` in this hotfix (local dev already runs 24.12; Next requires >= 20.9), adding a runtime change to the verification scope. Either way it is not required for SEC-001.
- **Alignment with PO (no user decision)**: spec and proposal say `next >= 16.4.1`; this design pins 16.4.6, which satisfies it. Proposal Impact lists `.github/workflows/docker-deploy.yml` (D4).
- No advisory without a fix was found, so no SR-CI-8 exception is expected.
