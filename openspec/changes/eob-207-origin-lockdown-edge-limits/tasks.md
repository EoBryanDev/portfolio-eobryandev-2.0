## 1. Origin lockdown (repo: eobryandev-infra)
- [ ] 1.1 EOB-250: In `terraform/modules/oci/network.tf`, add the `cloudflare_ip_ranges` data source and generate 80/443 ingress rules per Cloudflare IPv4 CIDR, replacing the `0.0.0.0/0` rules. Keep SSH 22, `10.0.0.0/16`, 6443 and egress. Add a precondition on rule count below 200. Plan only in the PR. Repo: eobryandev-infra.

## 2. Edge limits and TLS (repo: eobryandev-infra)
- [ ] 2.1 EOB-209: In the cloudflare module, add the rate-limit rule on `/_next/image` (fits the free-plan quota), set SSL `strict`, HSTS and min TLS 1.2 as code, and verify with curl and plan output. Repo: eobryandev-infra.

## 3. Drift detection (repo: eobryandev-infra)
- [ ] 3.1 EOB-257: Add a scheduled (monthly cron) GitHub Actions workflow running `terraform plan -detailed-exitcode`, plan only, reporting drift. Repo: eobryandev-infra.

## 4. Apply and verification (repo: eobryandev-infra)
- [ ] 4.1 EOB-258: The Terraform apply NEEDS THE `infra` GATE (recorded approval, valid 4 h, recorded by the orchestrator after the user's yes) and a QUIET WINDOW; show the plan to the user first. Post-apply checks: curl 200 via Cloudflare for the portfolio, palpitai, argo and grafana hostnames; direct 80/443 to the LB IP and node IPs from outside Cloudflare refused or timing out; SSH 22 still works; the `10.0.0.0/16` rule kept; OCI LB backend health OK; node-to-node traffic OK. Rollback: `git revert` of the infra commit, then apply again (infra gate). Repo: eobryandev-infra.

## 5. Security evidence (repos: portfolio-eobryandev-2.0 and Linear)
- [x] 5.1 EOB-259: Collect Cybersec gate evidence (plan review, post-apply check output, threat model residual risk update) and request the verdict. Repo: portfolio-eobryandev-2.0 (docs) and Linear.
