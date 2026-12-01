## Why
Story EOB-207 (the site stays available under abusive traffic). ADR 0011 (accepted, option A) records that OCI security list `k3s_sec_list` allows TCP 80/443 from `0.0.0.0/0`, so anyone with the LB or node public IP bypasses Cloudflare WAF, rate limiting, cache and HSTS for every app on the cluster (portfolio, palpitai, argo, grafana). Edge rate limiting (SR-RL-1) is only effective once the origin is locked down (SR-RL-4).

## What Changes
- EOB-250 (infra repo): `k3s_sec_list` ingress 80/443 limited to the Cloudflare IPv4 ranges from the `cloudflare_ip_ranges` data source; SSH (22), `10.0.0.0/16` and 6443 rules kept.
- EOB-209 (infra repo, cloudflare module): rate-limit rule on `/_next/image`, plus Terraform-managed SSL mode Full (strict), HSTS and minimum TLS, verified.
- EOB-257 (infra repo): scheduled monthly `terraform plan` workflow to detect Cloudflare range drift.
- EOB-258 (infra repo): post-apply checks for all cluster hostnames and direct-origin refusal.
- EOB-259 (this repo and Linear): Cybersec gate evidence.
- No application code or IngressRoute changes. ADR 0011 is not reopened.

## Impact
- API contract and schema: none.
- Security: closes origin bypass (residual risk "origin bypass" drops from High); WAF and rate limiting become effective.
- Observability: outside-Cloudflare blackbox check of the LB IP on 443 (per ADR 0011).
- Existing specs: extends `web-delivery` (edge protection requirements) and `monorepo-platform` (infra drift and gate evidence). hero-3d, career-timeline, tech-stack and project-showcase are unaffected.
- Risk: a wrong rule set takes every site offline; the infra apply needs the `infra` gate and a quiet window.
- Cost: Always Free OCI and free Cloudflare only.
