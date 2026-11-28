## Why

Story EOB-204 (feature EOB-194, security hotfix): the live site runs `next@16.2.6`, which matches 5 critical advisories (two unauthenticated RCE in the Image Optimization API) and 11 high ones, plus `sharp@0.34.5` (3 high) and `postcss` (2 high). `/_next/image` is publicly reachable today (threat-model finding SEC-001). The baseline production audit shows 5 critical and 16 high advisories. This must be closed now, alone, before any other epic work reaches production.

## What Changes

- Upgrade `next` and `eslint-config-next` to 16.4.6 (exact pins; satisfies the `>= 16.4.1` floor), `sharp` to 0.35.6 (floor 0.35.5) and `postcss` to 8.5.23 (floor 8.5.18) (`next` and `eslint-config-next` pinned in `package.json`; `sharp` and `postcss` are transitive and move in `pnpm-lock.yaml` only), on the current single-app repo (no monorepo work mixed in).
- Add a small `audit` job to `.github/workflows/docker-deploy.yml` (`pnpm audit --prod --audit-level=high`, lint, tests; read-only permissions, no secrets) that `build-push` depends on, so an image with a high or critical production advisory cannot be pushed.
- Verify the upgrade: clean production audit for these packages, lint/tests/build, visual parity, and the `@img/sharp-linux-arm64` binary in the linux/arm64 image with a working `/_next/image`.
- Deploy through the hotfix PR chain (task -> story -> feature -> main) with the Cybersec gate; the production gate is the owner's merge of the feature PR into `main`, on which the pipeline builds and deploys (`gitops-promote` is not used).
- Run the production smoke test and have Cybersec record SEC-001 closed.
- No functional, UI, API contract, schema or infrastructure change (Always Free: no infra change).

## Capabilities

### New Capabilities
- `dependency-security`: the deployed site must not carry open high or critical advisories for `next`, `sharp` and `postcss`, must keep its behavior and image optimization intact after the upgrade, and must be verified and closed in production.

### Modified Capabilities
<!-- None: no requirement of hero-3d, career-timeline, tech-stack, project-showcase, aesthetic-theme or conversion-footer changes. They must only keep working unchanged. -->

## Impact

- Code and dependencies: `package.json` (next, eslint-config-next), `pnpm-lock.yaml` (those plus the transitive bumps) and `.github/workflows/docker-deploy.yml` (new `audit` job; app-repo CI, not infrastructure, so no infra gate); no source changes expected beyond fixes for upstream breaking changes, if any.
- API contract and schema: none.
- Security: closes SEC-001 (critical); reduces the production audit baseline of 5 critical / 16 high; supports SR-IMG-0 and decision D1a.
- Observability: 30-minute alert watch after deploy; no new metrics or alerts.
- Existing specs (hero-3d, career-timeline, tech-stack, project-showcase): behavior must be unchanged, verified by visual parity (before/after screenshots).
- Delivery: deploys alone via PR plus production gate, ahead of any other epic change (overview section 2 step 0). Rollback is a gated git revert of the image tag.
