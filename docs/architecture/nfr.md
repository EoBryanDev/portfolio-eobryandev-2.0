# Non-functional requirements - Dynamic portfolio via API

Epic P-EOB-5. Based on the accepted ADRs 0001-0013 (0005 Kysely, 0011 security list limited to Cloudflare ranges). Measurement windows are rolling 30 days unless stated. Metric names follow the OpenTelemetry HTTP semantic conventions as exported by the existing collector to Prometheus (`http_server_request_duration_seconds` histogram). **Hard constraint: every requirement must be met inside the OCI Always Free plan (section 8).**

## 1. Performance

| ID | Requirement | Target | How measured |
|---|---|---|---|
| NFR-P1 | API content endpoint latency (server-side, in cluster) | p95 <= 100 ms, p99 <= 250 ms at 20 rps | `http_server_request_duration_seconds{service_name="portfolio-api"}` per route |
| NFR-P2 | API payload size per content endpoint | <= 50 KB uncompressed | integration test on seed data |
| NFR-P3 | Web home page TTFB at origin, cached render | p95 <= 300 ms | `http_server_request_duration_seconds{service_name="portfolio-web",http_route="/"}` |
| NFR-P4 | Web home render on cache miss (5 parallel API calls) | p95 <= 1.0 s | Tempo trace of `/` with `content.fetch` child spans |
| NFR-P5 | Web call timeout to the API | 1500 ms per call, no retry; page budget with the API down <= 2.0 s | content client config; ephemeral-environment test with the API stopped |
| NFR-P6 | Core Web Vitals, home, mobile (Lighthouse slow 4G profile) | LCP <= 2.5 s, CLS <= 0.1, INP <= 200 ms; Lighthouse performance >= 90 | Lighthouse in the ephemeral environment (ADR 0012) and in production |
| NFR-P7 | Hero portrait transfer | <= 200 KB on mobile (AVIF/WebP via the optimizer); bucket originals <= 500 KB | Lighthouse "properly size images"; bucket object sizes |
| NFR-P8 | No regression of the pinned sections | no long task > 200 ms during scroll on a mid-range mobile | Chrome performance trace by QA |

## 2. Availability and resilience

| ID | Requirement | Target |
|---|---|---|
| NFR-A1 | Home page availability SLO (non-5xx on `GET /`) | 99.5 % monthly (about 3.6 h error budget) |
| NFR-A2 | API availability SLO (non-5xx on content routes) | 99.0 % monthly (single-instance Postgres; the web absorbs outages) |
| NFR-A3 | Graceful degradation (FR-12) | With the API or DB down, `GET /` returns 200 within the NFR-P5 budget; static parts render; affected sections show the pt-BR unavailability message |
| NFR-A4 | Stale-on-error | A section rendered successfully once since the web pod started keeps serving that content during an API outage of any length; after a pod restart, fallbacks show until the API recovers |
| NFR-A5 | Zero-downtime deploys | `maxUnavailable: 0`, readiness gates traffic; migrations are expand/contract and backward compatible with the previous API image |
| NFR-A6 | Recovery | Content reproducible from the seed: RTO <= 15 min (re-run the migrator), RPO = last merged seed. Bad deploy: `git revert` + Argo sync <= 10 min |
| NFR-A7 | Production-only safety (ADR 0012) | Every story passes the ephemeral-environment suite before merge; new sections ship behind `FEATURE_*` flags; production smoke test within 15 min of each promotion |

## 3. Freshness and caching

| ID | Requirement | Target |
|---|---|---|
| NFR-F1 | Content freshness after the seed Job completes | Visible on the site within <= 5 min (`CONTENT_REVALIDATE_SECONDS=300`). Acceptance criteria "when the page is reloaded" are verified after this window (or with 0 in the ephemeral environment) |
| NFR-F2 | API HTTP caching | `Cache-Control: public, max-age=60`, `ETag`, `304` on `If-None-Match`, `Vary: X-API-Version` |
| NFR-F3 | Images | `/_next/image` responses have `Cache-Control: public, max-age >= 2592000`; object keys change when an image changes |
| NFR-F4 | Health endpoints are never cached | `Cache-Control: no-store` |
| NFR-F5 | Edge offload (protects the 10 Mbps free LB) | Cloudflare cache hit ratio >= 90 % of bytes for `/_next/static/*` and `/_next/image*`, measured in Cloudflare analytics over 7 days |

## 4. Capacity and resources

| ID | Requirement | Target |
|---|---|---|
| NFR-C1 | Sustained load | 20 rps on `/` (cached render) and 50 rps on the API with P1/P3 met, 1 replica each. The origin bandwidth ceiling is the 10 Mbps LB: about 1.25 MB/s, which is why NFR-F5 is required |
| NFR-C2 | API pod | requests 50m CPU / 128Mi, limits 300m / 256Mi, ephemeral-storage 64Mi; idle RSS <= 120 MiB |
| NFR-C3 | Web pod (image optimizer included) | requests 100m / 192Mi, limits 500m / 512Mi, ephemeral-storage 512Mi (optimizer cache emptyDir 256Mi) |
| NFR-C4 | Migrator Job | requests 50m / 128Mi, limits 200m / 256Mi, `activeDeadlineSeconds: 300` |
| NFR-C5 | DB connections | API pool max 5 (ro role limit 10), migrator max 2 (owner role limit 20); cluster `max_connections=100` shared |
| NFR-C6 | Startup | API ready <= 10 s; web ready <= 15 s |
| NFR-C7 | Images (ARM64) | api runtime <= 250 MB, migrator <= 300 MB, web <= 300 MB; non-root; base pinned by digest |
| NFR-C8 | Node headroom (Always Free cap) | After the epic, the sum of pod CPU requests <= 80 % and memory requests <= 75 % of node allocatable, checked before the deploy feature is promoted (section 8) |

## 5. Observability (observability-standards)

Both services export OTLP to `otel-collector-opentelemetry-collector.monitoring.svc.cluster.local:4317` with `OTEL_SERVICE_NAME` = `portfolio-web` / `portfolio-api` and `deployment.environment=production`; the ephemeral CI environment uses `deployment.environment=ci` and exports to a local collector or nowhere.

- Traces: HTTP server/client and `pg` auto-instrumentation; W3C `traceparent` web -> api -> DB; a `content.fetch` span per section (attribute `section`).
- Web tracing bootstrap (EOB-346): `apps/web/src/instrumentation.ts` starts the SDK in the Node runtime only (`src/lib/observability/otel.ts`): `TracerProvider` + batch OTLP gRPC exporter to `OTEL_EXPORTER_OTLP_ENDPOINT`, W3C propagator, AsyncLocalStorage context, sampler `parentbased_always_on` (API default). Resource = `service.name` (`OTEL_SERVICE_NAME`, default `portfolio-web`) + `OTEL_RESOURCE_ATTRIBUTES` + host/os detectors only; no cloud detectors, so no metadata probes to 169.254.169.254. No-op when the endpoint is unset or `OTEL_SDK_DISABLED=true` (local, tests, CI); invalid values fail fast like the API. Next's root span drops the query string from `http.target` (SR-OBS-1). Server-side only: no browser SDK, CSP unchanged. The `content.fetch` span is the parent sent in `traceparent`, so the API's server span joins the web trace. The fallback counter (metrics export) is not wired yet.
- Metrics (RED + saturation): rate, errors and latency per route; CPU/memory; DB pool usage; `portfolio_web_section_fallback_total{section}`; API responses by status, including 400 (version) and 405 (method).
- Logs: JSON, one line per event, with `trace_id`, `span_id`, `level`, `service`, `requestId`; no secrets, no `DATABASE_URL`, no visitor IPs or user agents.
- Dashboard as code in `k8s/apps/infra/observability/dashboards`: golden signals of both services, fallback rate, DB pool, deploy markers (image SHA), error-log panel linked to Tempo.

### Alerts (PrometheusRule, label `release: kube-prometheus`, owner DevOps, runbook link required)
| Alert | Condition | Severity |
|---|---|---|
| PortfolioWebAvailabilityBurn | 5xx ratio on `/` burns the NFR-A1 budget at 14.4x over 1 h and 5 m | critical |
| PortfolioApiAvailabilityBurn | 5xx ratio on content routes burns NFR-A2 at 14.4x over 1 h | warning |
| PortfolioApiLatencyHigh | API p95 > 100 ms for 10 min | warning |
| PortfolioWebLatencyHigh | web `/` p95 > 300 ms for 10 min | warning |
| PortfolioSectionFallback | `increase(portfolio_web_section_fallback_total[10m]) > 0` | warning |
| PortfolioApiProbed | any 405 on the API in 10 min (something in the cluster is probing it, SR-OBS-2) | warning |
| PortfolioPodRestarts | > 3 restarts in 15 min (web, api) | warning |
| PortfolioDbPoolSaturated | pool usage > 80 % for 10 min | warning |
| PortfolioMigrateFailed | migrator Job failed | critical |

The existing Always Free alerts (`AlwaysFreeProjectedOverage`, `AlwaysFreeSpending`) stay the guard rail for cost. QA's production smoke test also checks that traces from both services and the fallback metric series arrive.

## 6. Security (with Cybersec, docs/security/threat-model.md)

| ID | Requirement |
|---|---|
| NFR-S1 | Only GET/HEAD/OPTIONS are reachable; other methods get 405 from a global middleware before routing (SR-API-1); no body parsing; no CORS headers. |
| NFR-S2 | The API is cluster-internal; NetworkPolicies SR-NET-1..3 for api, migrator and web are mandatory (ADR 0008). |
| NFR-S3 | Bucket `ObjectReadWithoutList`, no PARs, no app credentials; SEC-002 (backup policy scoped) applied before production content is uploaded. |
| NFR-S4 | Image optimizer hardening SR-IMG-0..6 (ADR 0009); SEC-001 hotfix shipped first. |
| NFR-S5 | Secrets only in k8s Secrets created outside git; `DATABASE_URL` never logged (SR-SEC-4); `sslmode=require`. |
| NFR-S6 | CSP per ADR 0013 (`'unsafe-inline'` in `script-src` only, everything else strict), report-only first, then enforced; SR-HDR-2 headers; `poweredByHeader: false`. |
| NFR-S7 | **Mandatory**: the runtime API uses the read-only role `eobryandev_portifolio_ro`; the owner role is used only by the migrator (ADR 0002, SR-DB-1..6). |
| NFR-S8 | Pods: non-root, read-only root filesystem, drop ALL, `RuntimeDefault` seccomp, no service-account token (SR-K8S-1). |
| NFR-S9 | CI scan policy: SCA blocks on fixable high/critical prod dependencies (SR-CI-2), image scan blocks on fixable high/critical (SR-CI-3), SAST blocks on high (SR-CI-4), secret scan blocks on any finding (SR-CI-5); exceptions only with the user's acceptance (SR-CI-8). |
| NFR-S10 | Origin lockdown (SEC-003, ADR 0011, accepted): OCI security list 80/443 limited to Cloudflare IPv4 ranges, applied via the infra gate before the epic's production acceptance; verified by a direct connection to the LB IP and node IPs on 443 being refused. Until applied, the residual "origin bypass" risk stays High. |
| NFR-S11 | Edge rate limiting on `/_next/image*` (one Cloudflare free-plan rule, SR-RL-1) plus Traefik `InFlightReq` (SR-RL-2). |
| NFR-S12 | API versioning errors (400) and method errors (405) never leak internals; unknown `X-API-Version` values are not reflected unescaped in the body. |

## 7. Maintainability and quality

| ID | Requirement |
|---|---|
| NFR-M1 | Coverage >= 75 % per app; use cases 100 % (docs/rules/testing.md). |
| NFR-M2 | Every content endpoint has an integration test that validates its responses (200, 400, 405) against docs/api/openapi.yaml. |
| NFR-M3 | `pnpm build`, `pnpm lint`, `pnpm test` succeed from the repo root via turbo (FR-10); PR CI runs only the affected apps plus the ephemeral environment for story PRs. |
| NFR-M4 | Seed is idempotent: running it twice yields identical content; removed seed items are deleted. |
| NFR-M5 | The migrated schema equals docs/data/schema.md (constraint names, deferrability, partial index), asserted by an integration test that also checks `IDatabase` in `database.types.ts` against the introspected schema (ADR 0005, Kysely); every migration's `down` is exercised in CI (up -> down -> up). |

## 8. Always Free compliance

Limits are those enforced or tracked by the infra repo (`terraform/modules/finops`: A1 quota of 4 OCPU / 24 GB, budget alert at R$1; free-tier exporter: Object Storage 20 GB and 50,000 requests/month, block volume 200 GB, outbound 10 TB/month, one flexible LB at 10 Mbps).

| Resource | Limit | Current use | Added by this epic | Verdict / requirement |
|---|---|---|---|---|
| A1 compute | 4 OCPU / 24 GB (quota-locked; both nodes 2 OCPU / 12 GB = at cap; no new node possible) | Declared pod requests in manifests about 1.97 vCPU / 4.7 GiB, plus undeclared system pods (Argo CD, Traefik, Grafana, K3s) to be measured | API +50m / 128Mi; web +64Mi; migrator 50m / 128Mi for under 5 min; limits api 300m / 256Mi, web 500m / 512Mi (optimizer peak inside the existing web limit) | Fits on paper (about 3.8 vCPU allocatable). NFR-C8 is checked with `kubectl describe nodes` before promotion. No staging namespace (ADR 0012). |
| Block volume | 200 GB | 2 boot volumes (default size, about 94 GB); Postgres PVC is local-path on the boot volume | none (emptyDirs use the boot disk: about 1 GB worst case) | Fits |
| Object Storage capacity | 20 GB (shared with pg-backups) | Barman backups, 1-week retention | about 10 MB images including versions; 30-day previous-version lifecycle (ADR 0003); OCIR container images (ADR 0014): budget at most 5 GB with mandatory retention (last 10 tags + deployed + previous), worst case about 0.7 GB per commit uncompressed | Fits only with retention; whether OCIR storage counts against this allowance is NOT VERIFIED (check Cost Analysis after the first push, ADR 0014) |
| Object Storage requests | 50,000/month (shared; WAL archiving is the main consumer) | tracked by the free-tier exporter | uploads: tens per year; optimizer: about 100 GETs per web pod restart; CI ephemeral runs: <= 30 GETs each | Fits; browser never hits the bucket (ADR 0009) |
| Load balancer | 1 flexible LB, 10 Mbps | in use (TCP 80/443) | none (no new listener, no private LB, no API hostname) | Fits; NFR-F5 keeps origin bytes low |
| Outbound transfer | 10 TB/month | small | optimizer fetches and HTML only | Fits |
| Network security | security lists / NSGs are free | 1 security list | ADR 0011 option A changes rules only | Fits |
| Paid OCI services | none allowed | none | none: no OCI WAF, CDN, NAT, private LB, vault or managed DB | Fits |
| Outside OCI (free tiers) | GitHub public repos (free Actions minutes including ARM runners; GHCR only until the ADR 0014 migration), Cloudflare free plan (proxy, cache, one rate-limiting rule, free managed ruleset, Authenticated Origin Pulls) | in use | ephemeral CI environment; one rate-limiting rule | Fits |

Any later change that would cross a limit (more replicas, a staging namespace, a new LB or hostname tier, a CDN, larger images) needs a new ADR checked against this table.
