# 0004 - GitOps deployment topology for web, api and migrations

- Status: accepted; registry part superseded by ADR 0014 (OCIR instead of GHCR, owner decision 2026-11-29). User constraints: kustomize digest bump + Argo, production-only per ADR 0012. Details 1-6 are binding unless DevOps raises an objection.
- Date: 2026-11-28

## Context
Today `docker-deploy.yml` builds `ghcr.io/eobryandev/portfolio-web:<sha>` on ARM runners and bumps `newTag` in `EoBryanDev/oci-infra:k8s/apps/apps/portfolio/kustomization.yaml`; the Argo `root-app` syncs all of `k8s/apps` (project `default`, cluster-wide). There is a single environment (ns `apps`, production hostnames).

## Decision
- Three images, `linux/arm64`, tagged with the short git SHA; `:latest` is no longer pushed (SEC-009, SR-GO-3):
  - `<region-key>.ocir.io/<ns>/portfolio-web` (apps/web; today still `ghcr.io/eobryandev/portfolio-web` until the ADR 0014 migration)
  - `<region-key>.ocir.io/<ns>/portfolio-api` (apps/api `runtime` target, no migration tooling inside)
  - `<region-key>.ocir.io/<ns>/portfolio-api-migrator` (apps/api `migrator` target: programmatic migrations + idempotent seed, then exit)
- Web manifests live in `k8s/apps/apps/portfolio/`. API and migrator manifests live in `k8s/apps/apps/portfolio-api/`, with their own `kustomization.yaml`; the `images[]` entries are `<OCIR_REGISTRY>/<OCIR_NAMESPACE>/portfolio-api` and `.../portfolio-api-migrator`, digest only, created by EOB-228. Each deploy workflow bumps only its own kustomization, by digest.
- Namespace `apps`; API is a `ClusterIP` Service with NetworkPolicies (ADR 0008).

## Details
1. **Apps deploy pattern, `root-app` is always the parent** (owner decision 2026-11-29; replaces the earlier dedicated Application + AppProject `portfolio` and the later note proposing a second Application or two sources). Every app is a directory under `k8s/apps/apps/`, rendered by `root-app` through `k8s/apps/kustomization.yaml`, as `portfolio` and `palpitai` are today. The web stays in `k8s/apps/apps/portfolio/` (no migration). The API and migrator live in `k8s/apps/apps/portfolio-api/`, which EOB-228 adds to `k8s/apps/kustomization.yaml`. No Application or AppProject is created for any app. Infra components such as `pg-main` are the existing exception: they already have their own Application. Consequence: SR-GO-1 (a dedicated AppProject limiting destinations and kinds) is not implemented. The portfolio manifests sync under the `default` project of `root-app`, so Cybersec must record this as an accepted residual or exception (EOB-320).
2. **Ordering in each sync:** migrator Job as `PreSync` hook (`hook-delete-policy: BeforeHookCreation`, `activeDeadlineSeconds: 300`, `backoffLimit: 2`, `ttlSecondsAfterFinished: 3600`; SR-GO-2) -> sync wave 0 `portfolio-api` -> sync wave 1 `portfolio-web`, all inside the single `root-app` sync. If the hook fails, the sync stops and the previous pods keep serving. Risk under the rule in detail 1: a `PreSync` hook in the `portfolio-api` manifests is a hook of `root-app` itself. It runs before every `root-app` sync, and if it fails, it blocks the sync of every app and infra directory that `root-app` renders. EOB-221/EOB-227 must keep the Job idempotent and bounded (SR-GO-2), and record in their PR whether that cluster-wide blocking is acceptable. The alternative is a sync-wave Job ahead of wave 0, as `palpitai-migrate` uses.
3. **Probes:** `/healthz` (liveness) and `/readyz` (readiness) on both apps. Web readiness never depends on the API (FR-12); API readiness checks the DB and the applied migrations.
4. **Secrets** (SR-SEC-1): `portfolio-api` (read-only role) mounted only by the API; `portfolio-api-migrator` (owner role) mounted only by the Job. Both are created imperatively and never stored in git.
5. **CI bump hygiene** (SEC-007, SR-CI-7): fine-grained `INFRA_PAT` (single repo, `contents: write`, expiry 90 days or less) used only in the bump job, behind a GitHub `environment`. Both deploy workflows share `concurrency: gitops-portfolio` and run `git pull --rebase` before pushing. Each bump job asserts that `git diff --name-only` equals exactly its own file: `k8s/apps/apps/portfolio/kustomization.yaml` for `web-deploy.yml`, `k8s/apps/apps/portfolio-api/kustomization.yaml` for `api-deploy.yml`.
6. **Pod hardening** for all three workloads (SR-K8S-1/2): non-root, read-only root filesystem with emptyDirs, drop ALL capabilities, `RuntimeDefault` seccomp, `automountServiceAccountToken: false`, CPU/memory/ephemeral-storage limits.

## Consequences
- Rollback is `git revert` of the bump commit (rollback gate). It does not undo schema changes, so migrations must be expand/contract and backward compatible with the previous API image (NFR-A5).
- No staging overlay: promotion goes straight to production after ephemeral validation (ADR 0012). `gitops-promote staging` is not applicable to this project.
- Always Free: no new nodes, LB or volumes. The migrator Job is short-lived (requests 50m / 128Mi for under 5 minutes).

## Amendment 2026-11-29 (owner decision, story EOB-221, D-221-1 / D-221-3)
Detail 2 is replaced for the migrator: Job `portfolio-api-migrate` is a **sync-wave Job** (wave `-1`, its ServiceAccount and NetworkPolicy wave `-2`) like `palpitai-migrate`, not a `PreSync` hook. It carries `argocd.argoproj.io/sync-options: Force=true,Replace=true` so a new digest recreates it (Job templates are immutable), `activeDeadlineSeconds: 300`, `backoffLimit: 2` and no `ttlSecondsAfterFinished` (Argo would recreate a TTL-deleted Job). A failed Job stops wave `0`, so the previous API pods keep serving; API readiness also requires the expected migration. The image is the API image (ADR 0014 amendment); the `portfolio-api-migrator` `images[]` entry is not created. Residual: while it is failed, later waves of the whole `root-app` sync wait (alert `PortfolioMigratorFailed`, revert runbook).
