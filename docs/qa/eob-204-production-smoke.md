# EOB-261 production smoke, SEC-001 hotfix (main 34abed4)

Executed 2026-11-28 23:00-23:08 UTC. Read-only. Site: https://eobryandev.synit.top

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | audit before build-push | PASS | Run 46199391680 success. audit 23:00:00-23:00:21, build-push 23:00:26-23:01:42 (needs audit), bump-gitops 23:01:45-23:01:51 |
| 2 | bump-gitops commit | PASS | oci-infra ea6393b (portfolio-deploy[bot], 23:01:47) touches 1 file k8s/apps/apps/portfolio/kustomization.yaml, `newTag: c45646e` -> `34abed4` |
| 3 | pod imageID == pushed digest | PASS | kubectl: pod portfolio-web-74d5446d47-jxs2f imageID sha256:1957197e...29233d7; `docker buildx imagetools inspect ghcr.io/eobryandev/portfolio-web:34abed4` Digest identical. Rolled out ~23:05 (ArgoCD sync, ~4 min after bump) |
| 4 | next 16.4.6 / sharp 0.35.6 / libvips 1.3.5 / uid 1001 | PASS (static inspection; runtime exec NOT VERIFIED) | Read from exported arm64 image filesystem (no execution): next 16.4.6, sharp 0.35.6, @img/sharp-libvips-linux-arm64 1.3.5, sharp-linux-arm64 0.35.6. Image Config.User=nextjs. `docker run --platform linux/arm64` fails (exec format error, no qemu on host); `kubectl exec` into prod was not run (denied by permission classifier). uid 1001 confirmed: image /etc/passwd has nextjs:x:1001:1001 (file read from exported image) |
| 5a | `/` | PASS | 200 text/html (23:02 old pod, 23:06 new pod) |
| 5b | `/_next/image?url=/hero-me.png&w=640&q=75&cb=2` with Accept avif,webp | PASS | 200 image/webp on new pod (cache-busting param is ignored by the allowlist but harmless) |
| 5c | N-1 external URL | PASS | 400 |
| 5d | N-2 IMDS SSRF | PASS | 400 |
| 5e | N-3 protocol-relative | PASS | 400 |
| 5f | N-6 nonexistent local | PASS | new pod 404 (old pod returned 400; no 5xx either way) |
| 6 | `pnpm audit --prod` | PASS | 2026-11-28 23:02 UTC: "No known vulnerabilities found" |
| 7 | watch | PASS (short) | kubectl: new pod Running, restarts 0 at 23:06 and 23:07 (age 2m11s). curl / and image URL x3 at 23:06:46, :58, 23:07:10 all 200/200. Watch was ~2 min, not a long soak |

Notes: only one observation window after rollout; no 5xx seen. Old pod (c45646e) was serving until ~23:05.
