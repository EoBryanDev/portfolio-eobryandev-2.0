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
1. **Dedicated Argo Application + AppProject `portfolio`** (SR-GO-1): sources = infra repo, destination = ns `apps` only, no cluster-scoped resources, namespaced kinds limited to Deployment, Service, Job, NetworkPolicy, ConfigMap, ServiceAccount, IngressRoute, Middleware. `apps/portfolio` is removed from the root-app kustomization and registered as its own Application, as `pg-main` is today.
2. **Ordering in each sync:** migrator Job as `PreSync` hook (`hook-delete-policy: BeforeHookCreation`, `activeDeadlineSeconds: 300`, `backoffLimit: 2`, `ttlSecondsAfterFinished: 3600`; SR-GO-2) -> sync wave 0 `portfolio-api` -> sync wave 1 `portfolio-web`. If the hook fails, the sync stops and the previous pods keep serving.
3. **Probes:** `/healthz` (liveness) and `/readyz` (readiness) on both apps. Web readiness never depends on the API (FR-12); API readiness checks the DB and the applied migrations.
4. **Secrets** (SR-SEC-1): `portfolio-api` (read-only role) mounted only by the API; `portfolio-api-migrator` (owner role) mounted only by the Job. Both are created imperatively and never stored in git.
5. **CI bump hygiene** (SEC-007, SR-CI-7): fine-grained `INFRA_PAT` (single repo, `contents: write`, expiry 90 days or less) used only in the bump job, behind a GitHub `environment`. Both deploy workflows share `concurrency: gitops-portfolio` and run `git pull --rebase` before pushing. Each bump job asserts that `git diff --name-only` equals exactly its own file: `k8s/apps/apps/portfolio/kustomization.yaml` for `web-deploy.yml`, `k8s/apps/apps/portfolio-api/kustomization.yaml` for `api-deploy.yml`.
   - Note for EOB-208/EOB-228 (not a decision; oci-infra PR #3 is under review): the PR #3 Application (`k8s/apps/apps/portfolio-argo`) points only at `apps/portfolio`, so the API directory needs Argo coverage. Recommended: a second Application `portfolio-api` in the same AppProject `portfolio` (the AppProject limits repos, destinations and kinds, not paths, so it needs no change), source path `k8s/apps/apps/portfolio-api`, destination ns `apps`. The migrator PreSync hook goes in that Application, so it runs before the API rollout. This drops the cross-app ordering API wave 0 -> web wave 1 of detail 2, which is acceptable because web readiness never depends on the API (FR-12) and the web tolerates an absent API (ADR 0007). The alternative is a multi-source `portfolio` Application with both paths, which keeps one sync and its waves but couples web and API syncs. EOB-208 adds the Application, and EOB-228 creates the directory.
6. **Pod hardening** for all three workloads (SR-K8S-1/2): non-root, read-only root filesystem with emptyDirs, drop ALL capabilities, `RuntimeDefault` seccomp, `automountServiceAccountToken: false`, CPU/memory/ephemeral-storage limits.

## Consequences
- Rollback is `git revert` of the bump commit (rollback gate). It does not undo schema changes, so migrations must be expand/contract and backward compatible with the previous API image (NFR-A5).
- No staging overlay: promotion goes straight to production after ephemeral validation (ADR 0012). `gitops-promote staging` is not applicable to this project.
- Always Free: no new nodes, LB or volumes. The migrator Job is short-lived (requests 50m / 128Mi for under 5 minutes).
