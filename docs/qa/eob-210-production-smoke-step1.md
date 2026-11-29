# EOB-306 production smoke, cutover step 1 (EOB-210)

Date: 2026-11-29, run 13:52-14:03 UTC. Read-only / GET-only. No secrets recorded.
Commit under test: bf330dc (PR #4). Digest: sha256:aca938565e1fb413dea5b16a7ff7116ad1790e9bed711f6f00297b4208d2b614

| # | Item | Result | Evidence |
|---|------|--------|----------|
| 1 | Pipeline web-deploy.yml run 46269715259 | PASS | audit 13:52:10-13:52:39 success, then image/build-scan 13:52:44-13:54:45, image/push 13:54:51-13:55:15, bump 13:55:19-13:55:27, all success. audit completed before image started. |
| 2 | oci-infra bump commit | PASS | 5059d50c "chore: portfolio-web bf330dc" 13:55:24Z touches only k8s/apps/apps/portfolio/kustomization.yaml (4+/4-, re-indent expected); carries `digest: sha256:aca93856...b414`, equal to the image/push job digest and the bump step DIGEST. |
| 3 | Cluster (kubectl read-only) | PASS | Argo root-app synced to 5059d50c at ~13:59:30 (about 4 min after the bump, poll interval); `rollout status` successfully rolled out; 1 pod portfolio-web-6c695ddfc4-h8lds ready, restarts 0 (at 3m43s age), imageID digest = pushed digest; root-app Synced/Healthy. No separate `portfolio` Argo app exists, it is managed through root-app. |
| 4 | Playwright production-smoke.spec.ts, EXPECT_NEW_IMAGE=1 | PASS | 11 passed (7.0s): sections, /healthz, /readyz, no X-Powered-By, SR-HDR-2 + CSP report-only, /_next/image webp 200, N-1/2/3/6 rejected never 5xx, no source maps. |
| 5 | Probe loop 180 s on `/` and `/_next/image` | PASS | 326 requests, 0 non-200, max latency 1.315 s (started right after the rollout finished). |
| 6 | Zero-downtime during rollout | NOT VERIFIED | The probe started after the rollout completed; the rollout window itself was only observed by `rollout status`. |

Commands:
- gh run view 46269715259 --json status,conclusion,jobs
- gh api repos/eobryandev/oci-infra/commits?per_page=3 (and /commits/<sha>)
- kubectl -n apps get deploy,pods; kubectl -n apps rollout status deploy/portfolio-web; kubectl -n argocd get app
- PROD_URL=https://eobryandev.synit.top EXPECT_NEW_IMAGE=1 pnpm --filter e2e exec playwright test --project=production specs/production-smoke.spec.ts
- tests/e2e/scripts/probe-loop.sh 180 (uncommitted)

Rollback if needed: revert 5059d50c in oci-infra (needs the owner's rollback gate).
