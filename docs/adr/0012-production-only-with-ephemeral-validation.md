# 0012 - Production-only environment with ephemeral story validation

- Status: accepted (user decision 2026-11-28: no staging environment)
- Date: 2026-11-28

## Context
The infra repo has a single environment (ns `apps`, production hostnames). The delivery system expects QA to validate each story in staging (`gitops-promote staging`). The cluster is at the Always Free compute cap (2 nodes x 2 OCPU / 12 GB = the 4 OCPU / 24 GB quota enforced by `oci_limits_quota.free_tier_guardrails`), and the user chose not to run a staging environment.

## Decision
- **No staging environment.** `gitops-promote staging` is **not applicable** to this project; the orchestrator skips it. The project's `.delivery-system` should record `staging=none` (orchestrator/DevOps) so the scripts and agents do not try it.
- **Story validation in an ephemeral environment, before the story PR merge:**
  - A CI job on every story PR (`pull_request`, no secrets, public repo, free GitHub-hosted `ubuntu-24.04-arm` runner, the same CPU architecture as production) builds the three images and starts them with `docker compose`: `postgres:17` with both roles and the production grants, the migrator (migrations + seed, `SEED_PROFILE=ci`), the API, and the web with `CONTENT_REVALIDATE_SECONDS=0`.
  - QA runs Playwright E2E, the contract tests (every 200 validated against openapi.yaml), FR-8 method checks, FR-12 fallback (API container stopped), header/CSP checks (report-only), SR-IMG-6 optimizer tests and a Lighthouse run against it. Reports, traces and screenshots are uploaded as workflow artifacts and linked in the story's Linear card.
  - Manifests are validated in the same CI run: `kustomize build` of the infra overlay, schema validation, and the IaC scan (SR-CI-6).
  - Images in the ephemeral environment: the seed `ci` profile references at most 2 real bucket objects, at most 30 bucket GETs per run, to protect the shared 50k/month Object Storage request quota.
  - The story DoD "QA validated in staging" becomes "QA validated in the ephemeral environment" for this project.
- **Production validation after promotion:** after the feature PR merges into `main`, the Cybersec gate and the user's production gate, `gitops-promote prod` deploys, and QA runs the production smoke test: page sections, fallback metric present, telemetry arriving, headers, `/_next/image` checks, plus SR-NET-4 from an ephemeral in-cluster pod. Then a 30-minute watch of the NFR alerts.

## Extra safeguards (because production is the first real environment)
1. **Feature flags** as runtime env vars in a ConfigMap in the infra repo, toggled by GitOps commit without a rebuild: `FEATURE_STORY_SECTION` (new pinned section; removed 2026-12-02, story section dropped, EOB-361) and `FEATURE_CONTENT_API` (when off, every section renders the unavailability state and no API calls are made). New sections ship dark and are enabled after the smoke test. Flag flips to production are commits like any other and follow the same gates.
2. **Rollback by `git revert`** of the bump or flag commit (rollback gate); Argo reconciles in minutes. Migrations are expand/contract, so the previous API image keeps working (NFR-A5).
3. **Probes and rollout:** `/readyz` gates traffic and `maxUnavailable: 0`, so a broken image never receives traffic and the old pod keeps serving.
4. **Argo ordering:** migrator `PreSync` hook (a failure stops the sync before any pod changes) -> wave 0 API -> wave 1 web (ADR 0004).
5. **Graceful fallback** (FR-12) and stale-on-error caching (ADR 0007) limit the visitor impact of an API defect.
6. **Destructive migrations** need a DECISION and an on-demand CNPG backup before promotion.

## Residual risks
| Risk | Level | Note |
|---|---|---|
| Environment-specific defects (Traefik routing, Cloudflare caching/headers, NetworkPolicy enforcement, CNPG TLS, real Secrets) are first seen in production | Medium | Covered by the smoke test, flags and fast revert; visitors may see a defect for minutes |
| Infra-repo changes (NetworkPolicies, Secrets, AppProject) are untested before production | Medium | `kustomize build` and schema validation in CI; apply in a quiet window; revert path |
| Migrations run against the production database first | Low | Schema tested on Postgres 17 in CI; content reproducible from the seed; expand/contract |
| Features hidden behind flags drift from the tested combination | Low | The smoke test covers the flag states actually enabled |
| CI ephemeral runs consume bucket requests | Low | Bounded per run (above); free-tier exporter alert |

## Applied to EOB-204 (security hotfix)
User decision 2026-11-28, a deviation for this story only: no PR/ephemeral CI exists yet (F1 scope, SR-CI-7) and the pipeline only runs on push to `main`. So the arm64 sharp binary check and the proof that `needs: audit` blocks a push are validated on promotion (EOB-261 and the production smoke test), not before the story PR merge. The production gate is the owner's merge of the feature PR into `main` (the pipeline deploys on that merge; `gitops-promote` is not used). Node 20 stays in the hotfix; Node 24 moves with the monorepo (EOB-210 / EOB-242). Details: `openspec/changes/eob-204-security-hotfix/design.md`, Decisions recorded.

## Always Free
No OCI resources are added: the ephemeral environment runs on free GitHub-hosted runners (both repos are public); production capacity is unchanged.
