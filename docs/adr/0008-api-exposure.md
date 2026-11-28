# 0008 - API exposure: cluster-internal only

- Status: accepted (user decision 2026-11-28)
- Date: 2026-11-28

## Context
The only consumer is the web server (ADR 0007). FR-8 requires a read-only public surface. Ingress today: Traefik `IngressRoute` on `websecure`, Cloudflare-proxied DNS records in `terraform/modules/cloudflare/dns.tf`. No NetworkPolicy exists in the cluster (SEC-004).

## Decision
- `ClusterIP` Service `portfolio-api` in ns `apps` (port 80 -> container 3001). No IngressRoute and no DNS record. The web calls `http://portfolio-api.apps.svc.cluster.local`.
- **NetworkPolicies are part of the decision** (SR-NET-1..3), not optional hardening:
  - `portfolio-api`: ingress only from `app=portfolio-web` on TCP 3001 (plus a kubelet-probe allowance if K3s needs it); egress only to DNS, pg-main 5432 and the OTel collector 4317.
  - migrator: no ingress; egress to DNS and pg-main 5432.
  - `portfolio-web`: ingress from Traefik on TCP 3000; egress to DNS, the API on 3001, the collector on 4317, and TCP 443 to the internet except private ranges, CGNAT and `169.254.0.0/16` (IMDS).
- Defense in depth for FR-8: a global middleware answers every method other than GET/HEAD/OPTIONS with 405 (SR-API-1), and the runtime DB role is read-only (ADR 0002).

## Alternatives rejected
- Public subdomain `api.eobryandev.synit.top` or same-host path routing: they need a DNS/Traefik change, rate limiting, CORS and a security review, with no consumer that needs them.

## Preconditions for any future exposure (new ADR + DECISION)
SR-RL-3 (Cloudflare rule on the API path, Traefik `RateLimit` keyed on `CF-Connecting-IP`, app-level limiter), SEC-003 fixed (ADR 0011), a Cybersec review, and `/healthz` / `/readyz` never routed publicly.

## Consequences
- QA verifies FR-8 and SR-NET-4 from inside the ephemeral environment (CI) and with an ephemeral pod in production during the smoke test (ADR 0012).
- Always Free: no LB listener, no DNS, no new component. NetworkPolicies are enforced by K3s's built-in controller.
