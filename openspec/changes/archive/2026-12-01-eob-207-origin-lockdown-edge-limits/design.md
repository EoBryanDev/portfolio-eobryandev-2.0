## Context
`terraform/modules/oci/network.tf` (infra repo) defines `k3s_sec_list` with ingress: 22 from `var.meu_ip`, 80 and 443 from `0.0.0.0/0`, all protocols from `10.0.0.0/16`, 6443 from `var.meu_ip_adm`. It is attached to the single subnet `10.0.0.0/24` holding the flexible LB and both K3s nodes (public IPs). The Cloudflare provider is already configured (DNS module).

## Decisions
- Option A of ADR 0011: replace the two `0.0.0.0/0` rules with one rule per Cloudflare IPv4 CIDR and port, via a `dynamic "ingress_security_rules"` block over `data.cloudflare_ip_ranges.cf.ipv4_cidr_blocks` and ports 80 and 443. IPv6 is out of scope (the VCN has no IPv6).
- Kept untouched: SSH 22, `10.0.0.0/16` (all protocols), 6443, egress.
- Cloudflare side, all as code in the cloudflare module: rate-limit rule on `/_next/image` (http_ratelimit phase), zone SSL mode `strict`, HSTS, `min_tls_version` 1.2.

## Limits and risks
- Cloudflare free plan: the rate-limiting quota is one rule per zone, with a fixed 10 s period and a 10 s block, counting by IP. The design uses a single rule scoped to `/_next/image`. If the zone already has a rule, merge or replace it rather than add. Confirm the quota in the plan before applying. Rules are per zone, so confirm which zones must be covered.
- OCI security list limit is 200 ingress rules. Count: about 15 Cloudflare IPv4 CIDRs x 2 ports = about 30, plus 4 kept rules = about 34. A Terraform precondition asserts the total stays below 200 so range growth fails at plan time.
- Risk: OCI LB health checks and LB-to-backend traffic originate from the LB's private addresses, assumed to be inside the subnet `10.0.0.0/24`, hence covered by the kept `10.0.0.0/16` rule. This is an assumption to verify, not a fact: after the change, check that the LB backend set reports OK. If backends turn unhealthy, roll back at once. Node-to-node traffic is likewise covered by `10.0.0.0/16`.
- Residual: another Cloudflare account can proxy to the origin IP; Traefik routes only known Hosts (accepted in ADR 0011).
- A bad rule set blackholes all sites at once.

## Rollout and rollback
1. PRs in the infra repo (the owner merges). Cybersec reviews the plan (EOB-259).
2. The Terraform apply needs the recorded `infra` approval (valid 4 h) and a quiet window. The plan is shown to the user first.
3. Run the post-apply checks immediately (EOB-258).
4. Rollback: `git revert` of the infra commit, PR, then apply again under the infra gate.

## Drift
A scheduled workflow runs `terraform plan -detailed-exitcode` monthly (cron) in the infra repo. Exit code 2 reports drift so range changes are applied deliberately. Plan only, never apply.
