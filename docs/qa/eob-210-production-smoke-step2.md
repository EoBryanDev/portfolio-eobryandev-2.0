# EOB-307 / EOB-210 production smoke, cutover step 2 (hardened manifests)

Date 2026-11-29. oci-infra PR #1 merged 14:21:24Z. Read-only checks (GET, kubectl get/describe/logs).

## Findings first
- FAIL (minor) zero-downtime: 1 of 1338 probe requests failed. `GET /` at 14:23:15-14:23:25Z returned 000 after the 10 s client timeout. It happened at pod cutover (new pod Ready ~14:23:12Z, rollout complete 14:23:21Z). Probes before and after were 200 (the next request, 2 s later, was 200 in 0.28 s). The old pod was likely terminating while still receiving traffic, or the connection was dropped at endpoint removal. Single occurrence, not reproduced (no second rollout run).
- DECISION (owner): accept the single timed-out request as a transient cutover blip, or require a graceful-shutdown fix (preStop sleep / terminationGracePeriod / maxUnavailable=0 check) before calling the step zero-downtime. No rollback recommended: every functional check passed. Rollback gate if wanted: revert the merge commit in oci-infra.

## Results
| Item | Result |
|---|---|
| PR #1 MERGED | PASS (14:21:24Z) |
| Argo sync + rollout | PASS (generation 4 -> 5, rolled out 14:23:21Z, about 2 min after merge) |
| New pod Ready, 0 restarts | PASS (portfolio-web-598cc968dc-f68m5, 1/1, restarts 0) |
| Old pod gone | PASS (only the new pod remains; old pod portfolio-web-6c695ddfc4-h8lds replaced) |
| securityContext | PASS runAsUser/Group 1001, runAsNonRoot, readOnlyRootFilesystem true, capabilities drop ALL, allowPrivilegeEscalation false, seccomp RuntimeDefault |
| emptyDirs mounted | PASS /tmp (64Mi), /app/apps/web/.next/cache (256Mi) |
| Probes | PASS readiness /readyz, liveness and startup /healthz |
| ConfigMap portfolio-flags | PASS FEATURE_CONTENT_API=false, FEATURE_STORY_SECTION=false |
| Middleware portfolio-inflight | PASS present in ns apps |
| Image digest unchanged | PASS sha256:aca938565e1fb413dea5b16a7ff7116ad1790e9bed711f6f00297b4208d2b614 |
| No EROFS/permission errors (logs tail 200) | PASS (grep EROFS/EACCES/permission/read-only/error: none) |
| Argo root-app | PASS Synced/Healthy (all 9 apps Synced/Healthy) |
| Playwright production-smoke.spec.ts (EXPECT_NEW_IMAGE=1) | PASS 11/11 |
| Zero-downtime probe | FAIL (see above) |

## Probe summary
Log: /tmp/claude-1000/-home-bryan-galaxy-zos-dev-claude-delivery-system/3ec73869-fcaf-4157-9ebe-6d53830106a4/scratchpad/probe2.log
Window 14:18:01Z-14:29:51Z (stopped about 6.5 min after Ready, earlier than the 14 min planned). Requests 1338, non-200 1 (14:23:25Z `/`, 000 timeout 10 s), max latency 10.000 s (that request); next max is 1.35 s. Baseline before: pod portfolio-web-6c695ddfc4-h8lds, deploy generation 4.

## Watch 30 min (EOB-309)

Checked 2026-11-29 14:53:39Z (pod Ready ~14:23:12Z). Read-only. Result: PASS.

| Check | Result |
|---|---|
| Pod | portfolio-web-598cc968dc-f68m5, same pod, 1/1 Running, restarts 0, age 30m |
| Events (apps, tail 8) | Only Normal rollout events (create/scale/kill old pod) from 30m ago; no Warning |
| Logs (tail 300) | 0 matches for 5xx / EROFS / EACCES / permission / error |
| Resources (kubectl top) | CPU 1m (limit 500m, request 100m); memory 90Mi (limit 192Mi) |
| Argo root-app | Synced / Healthy |
| Curl GET x20 each | / : 20/20 200; /_next/image?url=%2Fhero-me.png&w=640&q=75 : 20/20 200 |
| Alerts (Prometheus /api/v1/alerts via service proxy) | Only Watchdog (severity none, always firing by design); no firing alerts for namespace apps |
