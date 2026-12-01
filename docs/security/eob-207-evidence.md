# EOB-207 security evidence: origin lockdown and edge limits

- Story: EOB-207 (change `openspec/changes/eob-207-origin-lockdown-edge-limits`), task EOB-259 (tasks.md 5.1).
- Findings addressed: SEC-003 (origin bypass, High), SEC-013 (Cloudflare zone settings unverified, Info). Threat T-W3.
- Decision implemented: ADR 0011, option A (security-list ingress 80/443 limited to Cloudflare IPv4 ranges).
- Infra repo: `EoBryanDev/oci-infra` (local clone `eobryandev-infra`), all PRs merged to `main`:
  - #17 `b8a74d2` drift workflow `terraform-drift.yml` (EOB-257) and masking of the `meu_ip*` variables.
  - #18 `380c196` Cloudflare SSL strict, min TLS 1.2, HSTS, `/_next/image` rate limit (EOB-209).
  - #19 `6d809c9` origin 80/443 only from Cloudflare IPv4 (EOB-250).
- Apply: from `main` through workflow `terraform.yml` after the `infra` gate; result 3 added, 1 changed, 0 destroyed.
- Evidence date: 2026-12-01 (post-apply checks by the orchestrator; code review by Cybersecurity against `origin/main`).

## 1. Plan / code review (against `origin/main` `6d809c9`)

| Area | Check | Result |
|---|---|---|
| Origin lockdown | `terraform/modules/oci/network.tf`: `data "cloudflare_ip_ranges"`, one ingress rule per sorted Cloudflare IPv4 CIDR x port (80, 443); no `0.0.0.0/0` ingress left | OK |
| Fail-safe | Precondition: Cloudflare IPv4 list must be non-empty (avoids wiping HTTP/HTTPS access); precondition: total ingress rules < 200 (OCI limit) | OK |
| Kept rules | SSH 22 from `var.meu_ip`, `10.0.0.0/16` (intra-VCN), 6443 from `var.meu_ip_adm`, egress `0.0.0.0/0` | OK (unchanged by this story) |
| Edge TLS | `terraform/modules/cloudflare/edge.tf`: `ssl = "strict"`, `min_tls_version = "1.2"`, `always_use_https = "on"` | OK |
| HSTS | `max_age = var.hsts_max_age` (default 86400), `include_subdomains = false`, `preload = false` | OK for rollout; raise later (I-1) |
| Rate limit | Single free-plan rule, expression `http.request.uri.path eq "/_next/image"`, 30 requests / 10 s per IP, 10 s block | OK (fits free plan) |
| Drift | `.github/workflows/terraform-drift.yml`: monthly cron, `terraform plan -detailed-exitcode`, never applies; actions pinned by SHA | OK |
| Secrets | `meu_ip`, `meu_ip_adm` masked in logs (#17); no secrets in diffs reviewed | OK |
| Apply workflow | `.github/workflows/terraform.yml` uses `actions/checkout@v4`, `hashicorp/setup-terraform@v3` (mutable tags) and prints the plan in a public log | Non-blocking (I-3, I-4) |

## 2. Post-apply evidence (2026-12-01)

| Requirement | Observation | Result |
|---|---|---|
| Rate limit `/_next/image` | 60 parallel requests from one client: 22 answered `429` | PASS |
| SSL mode / TLS / HTTPS redirect | Zone settings applied as code: SSL strict, min TLS 1.2, Always Use HTTPS | PASS (SEC-013) |
| HSTS | `Strict-Transport-Security` header present on all hosts below, `max-age=86400` | PASS (rollout value) |
| Hosts via Cloudflare | argo `200`, grafana `302`, palpitai `307`, eobryandev `200`; all served through Cloudflare with HSTS | PASS |
| Origin certificate | Cloudflare Origin CA, valid to 2041 (compatible with SSL strict) | PASS |
| Direct origin 80/443 | Direct 80/443 to node IP from outside Cloudflare: timeout | PASS (SEC-003) |
| Admin access kept | SSH 22 works; `kubectl` works; all nodes `Ready` | PASS |
| Drift workflow | Present on `main`, plan only, detailed exit code | PASS |

Not verified (recorded as residual, see section 4):

- OCI Load Balancer backend health from the OCI console/API. Indirect evidence: traffic through Cloudflare is served, so the LB has healthy backends.
- Behaviour of the kept `10.0.0.0/16` rule (node-to-node). Indirect evidence: nodes `Ready`, apps serving.
- Direct 80/443 to the LB public IP (only the node IP was tested), and whether any workload calls the LB public IP (it would now be blocked unless its egress source is a Cloudflare IP).
- `X-Content-Type-Options: nosniff` header check (app-level, SR-HDR-2; Cloudflare `nosniff` is off by design).

## 3. Incident disclosed during apply

Applying #19 from its own branch (which did not yet contain #18) planned the #18 Cloudflare resources as removed and destroyed them for a few minutes. The sites stayed up. Fixed by merging and re-applying from `main` (final apply: 3 added, 1 changed, 0 destroyed).
Lesson (process control): apply only from `main` after merge; never from a feature branch. Recommend enforcing it in `terraform.yml` (apply job restricted to `refs/heads/main`), see I-6.

## 4. Residual risk and improvements (non-blocking, to improvement cards)

| ID | Residual / improvement | Risk |
|---|---|---|
| R-1 | Cloudflare IP ranges are read at plan time; a new Cloudflare range needs a re-apply (traffic from a new range would time out until then). The monthly drift workflow will flag it. | Low (availability) |
| R-2 | IP allowlisting trusts all of Cloudflare, not only this zone: another Cloudflare account could point a hostname at the origin IP and bypass this zone's rate limit/WAF. Defence in depth: Cloudflare Authenticated Origin Pulls (zone-level, free) enforced in Traefik (ADR 0011 option B). | Low |
| R-3 | Not verified: LB backend health, `10.0.0.0/16` behaviour, direct test to the LB public IP, in-cluster callers of the LB public IP (section 2). | Low |
| I-1 | Raise HSTS `max-age` to 15552000 after 1-2 weeks of verified HTTPS; consider `includeSubDomains` only after checking all subdomains. | - |
| I-2 | Read-only OCI user/policy for the drift workflow (it currently plans with apply-capable credentials). | Low |
| I-3 | Pin GitHub Actions by SHA in `terraform.yml` (drift workflow already pinned). | Low |
| I-4 | `terraform.yml` prints the plan into a public Actions log (sensitive vars masked); consider summary-only output or a private artifact. | Low |
| I-5 | Cloudflare API token scoped to the zone (DNS edit, Zone Settings edit, WAF edit); bootstrap documented in the infra README. Review scope and expiry at rotation. | Info |
| I-6 | Enforce "apply only from `main`" in `terraform.yml` (branch condition or GitHub environment protection). | Low |
| I-7 | Run the `nosniff` and full SR-HDR-4 header check on the portfolio hosts. | Info |

## 5. Verdict

**PASS with improvements** (Cybersecurity, 2026-12-01).

- SEC-003: MITIGATED. Origin 80/443 accepts only Cloudflare IPv4 ranges; direct access times out; admin paths intact.
- SEC-013: VERIFIED. SSL strict, min TLS 1.2, Always Use HTTPS, HSTS managed as code and observed on all hosts.
- No open high/critical findings from this story. Residuals R-1..R-3 are Low; improvements I-1..I-7 go to the improvement backlog as `[TASK]` cards (label `improvement`). No risk acceptance by the user is required for this verdict.
