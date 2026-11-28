# 0011 - Origin lockdown to Cloudflare (SEC-003)

- Status: accepted (user decision 2026-11-28: option A). Affects ALL apps on the cluster; applying it needs the infra gate.
- Date: 2026-11-28

## Context
The OCI security list `k3s_sec_list` (`terraform/modules/oci/network.tf`) allows TCP 80/443 from `0.0.0.0/0`. That list is attached to the only subnet `10.0.0.0/24`, which holds both the public flexible LB (10 Mbps, TCP listeners on 80/443, passthrough to Traefik) and the two K3s nodes, which have public IPs (`assign_public_ip = true`). Anyone who learns the LB IP or a node IP can send `Host: eobryandev.synit.top` directly and bypass Cloudflare's WAF, rate limiting (SR-RL-1), cache and HSTS. This affects every hosted app (portfolio, palpitai, Argo UI, Grafana). The user accepts only a solution within the OCI Always Free plan and free Cloudflare features.

Existing facts: the Cloudflare Terraform provider is already configured (DNS module); TLS at the origin uses a Cloudflare origin certificate (`argo-origin-tls`, no ACME HTTP-01 challenge reaches the origin); the security list already allows `10.0.0.0/16` (LB-to-node and node-to-node traffic).

## Options
### A. Security list (or NSG) ingress 80/443 limited to Cloudflare IP ranges (chosen)
Replace the two `0.0.0.0/0` rules with one rule per Cloudflare IPv4 CIDR and port, generated from the provider's `cloudflare_ip_ranges` data source (about 15 CIDRs, so about 30 rules, well under the 200-rule limit per security list). Keep the `10.0.0.0/16` and SSH rules.
- Always Free: security lists and NSGs are free; the LB, its shape and its listeners are unchanged; no new service.
- + Also closes the nodes' public IPs on 80/443, not just the LB.
- + Low ops burden: ranges change rarely, and every `terraform plan` refreshes them. A scheduled monthly `plan` in the infra workflow (free on a public repo) shows drift.
- + No change to any app or IngressRoute.
- - The IP check proves "comes from Cloudflare", not "comes from this zone": another Cloudflare account can point its own proxied record at the origin IP. Traefik only routes known Host headers, which limits but does not remove that risk.
- - A wrong rule set takes all sites offline. Mitigation: apply in a quiet window, run `curl` checks per hostname straight after apply, and roll back with `git revert` + apply.
### B. Cloudflare Authenticated Origin Pulls (mTLS) enforced by Traefik
Enable AOP in Cloudflare (free). Add a Traefik `TLSOption` named `default` (so every IngressRoute inherits it) with `clientAuth.clientAuthType: RequireAndVerifyClientCert` and the Cloudflare origin-pull CA in a Secret.
- Always Free: free on both sides.
- + No IP list to maintain; the proof is cryptographic.
- - With the free zone-level shared Cloudflare CA, any Cloudflare zone presents a valid client cert, so the assurance equals option A. Proving "this zone" needs a zone-level custom client certificate uploaded through the API (check plan availability before choosing).
- - Port 80 stays reachable from anywhere unless option A is also applied or the `web` entrypoint stops serving content (redirect only).
- - Highest-impact failure mode: if the CA/cert rotates or expires and the Secret is not updated, every site fails at the edge at the same time. It needs a rotation runbook and an expiry alert.
- - Touches Traefik (K3s-packaged chart config via Ansible/HelmChartConfig) and therefore every app.
### C. A + B (defense in depth)
- + Network-level and cryptographic checks; port 80 closed by A.
- - The sum of both ops burdens; the B part only adds real value with a zone-level custom certificate.

Not evaluated in depth: Cloudflare Tunnel (`cloudflared`). It is free and outbound-only, so it could close 80/443 entirely, but it is a new cluster component that changes the ingress path for all apps. It would need a separate decision.

## Decision
**A (accepted):** the OCI security list `k3s_sec_list` allows TCP 80/443 only from the Cloudflare IPv4 ranges, taken from the Cloudflare provider's `cloudflare_ip_ranges` data source. The `10.0.0.0/16` and SSH rules stay. It fits Always Free, has the lowest ops burden, also closes the node public IPs, and is one Terraform change in the infra repo, applied through the infra gate with the plan reviewed by Cybersec. Post-apply checks: `curl` per hostname through Cloudflare (200), and a direct connection to the LB IP and node IPs on 443 from outside Cloudflare (refused or timeout). Rollback: `git revert` + apply. A scheduled monthly `terraform plan` detects range drift.

## Rejected alternatives
- **B, Authenticated Origin Pulls (mTLS) in Traefik:** with the free shared CA it gives the same assurance as A, it leaves port 80 open, and a CA/cert rotation miss takes every site down at once.
- **C, A + B:** double the ops burden for little gain without a zone-level custom certificate. Revisit if the residual risk (another Cloudflare account pointing at the origin) becomes relevant.
- **Cloudflare Tunnel:** a new cluster component that changes ingress for all apps; out of scope.
- **Accept the bypass risk:** rejected by the user.

## Consequences
- Edge rate limiting (SR-RL-1) and the WAF become effective only after this ADR is applied (SR-RL-4); until then the residual risk "origin bypass" stays High (threat model section 8).
- The Terraform change and its plan go through the infra gate and Cybersec review; it is scheduled as an infra feature independent of the epic (it affects all apps).
- Monitoring: a blackbox check from outside Cloudflare (for example the owner's workstation) confirms that the LB IP refuses connections on 443.
