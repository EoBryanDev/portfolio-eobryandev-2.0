# web-delivery Specification

## Purpose
TBD - created by archiving change eob-210-monorepo-migration. Update Purpose after archive.
## Requirements
### Requirement: The migrated site looks and behaves the same
After the move to `apps/web`, the site SHALL render the Header, Hero, PersonaWords, Tech Stack, Career timeline, Projects and Footer with the same content, appearance, animations and images as the current production image, without console errors, page errors or failed requests.

#### Scenario: Sections render and behave as before
- **GIVEN** the migrated web image running in the ephemeral environment
- **WHEN** Playwright opens `/` and scrolls through the page on desktop and mobile viewports
- **THEN** Hero, PersonaWords, Tech Stack, Career and Projects are visible with their current texts, links and images
- **AND** their scroll and entrance animations run
- **AND** no `console.error`, `pageerror` or failed request is recorded

#### Scenario: Visual regression against the production image
- **GIVEN** the migrated web image and the current production web image running side by side on the same arm64 runner
- **WHEN** the visual regression suite captures each section at the agreed viewports with random or time-based regions masked
- **THEN** the pixel difference per capture is within the tolerance set by a baseline-versus-baseline control run
- **AND** any capture above tolerance fails the run and its diff image is uploaded

### Requirement: Web health endpoints
The web SHALL expose `GET /healthz` (liveness) and `GET /readyz` (readiness) that return 200 with a minimal JSON body `{"status":"ok"}`, `Cache-Control: no-store`, no version or dependency information, and MUST NOT call the API or any other dependency.

#### Scenario: Health endpoints answer without dependencies
- **GIVEN** the web container running with no API reachable
- **WHEN** `/healthz` and `/readyz` are requested
- **THEN** each answers 200 with body `{"status":"ok"}` and `Cache-Control: no-store`
- **AND** the response contains no version, hostname or dependency details

### Requirement: Security headers and report-only CSP
Every HTML response SHALL carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin` and the ADR 0013 policy as `Content-Security-Policy-Report-Only`; responses MUST NOT carry `X-Powered-By`, and production builds MUST NOT publish browser source maps.

#### Scenario: Headers present on the home page and the optimizer
- **GIVEN** the web running in the ephemeral environment or in production
- **WHEN** `/` and `/_next/image?url=/hero-me.png&w=640&q=75` are requested
- **THEN** `/` carries all SR-HDR-2 headers and the ADR 0013 `Content-Security-Policy-Report-Only`
- **AND** neither response carries `X-Powered-By`
- **AND** no `*.js.map` file is served under `/_next/static`

#### Scenario: CSP violations are recorded, not enforced
- **GIVEN** the report-only policy
- **WHEN** Playwright loads `/` and listens for `securitypolicyviolation` events
- **THEN** the page renders unchanged
- **AND** every violation is written to a report artifact for the ADR 0013 enforcement decision

### Requirement: Runtime feature flags
The web SHALL read `FEATURE_STORY_SECTION` and `FEATURE_CONTENT_API` from the server environment at request time (never `NEXT_PUBLIC_`, never inlined at build), and a missing or unrecognized value MUST be treated as off.

#### Scenario: Flag value comes from the runtime environment
- **GIVEN** one image started twice, with `FEATURE_STORY_SECTION=true` and without the variable
- **WHEN** the flag module is evaluated on the server
- **THEN** it returns on for the first container and off for the second
- **AND** the client bundle contains no `FEATURE_` value

### Requirement: Zero-downtime rollout under hardened pod settings
In production the `portfolio-web` pod SHALL run the new image with `runAsNonRoot: true`, `runAsUser: 1001`, `allowPrivilegeEscalation: false`, all capabilities dropped, `RuntimeDefault` seccomp, `readOnlyRootFilesystem: true` with emptyDirs for `/tmp` and the Next cache, `automountServiceAccountToken: false`, CPU/memory/ephemeral-storage limits per NFR-C3, readiness on `/readyz`, liveness on `/healthz` and a native `preStop` sleep action (no exec hooks), and every rollout MUST keep serving with `maxUnavailable: 0`. The new image SHALL reach production first under the current manifests and the hardened manifests SHALL follow as a separate gated step.

#### Scenario: Hardened pod serves the new image
- **GIVEN** the new image and the hardened manifests are synced by Argo
- **WHEN** the running pod spec and the image digest are inspected
- **THEN** the pod runs the digest pushed by `web-deploy.yml` with the hardened security context and limits
- **AND** `/healthz`, `/readyz` and `/` answer 200 through the public hostname

#### Scenario: No downtime during the cutover
- **GIVEN** a request to `/` every second from outside the cluster during each production rollout of this story
- **WHEN** the rollout completes
- **THEN** every request returns 200
- **AND** the old pod terminates only after the new pod is ready

### Requirement: Production smoke test after promotion
After each production step of this story, QA SHALL run the production smoke suite (sections render, health endpoints, security headers, `/_next/image` returns `image/webp`, optimizer negative checks, deployed digest equals the pushed digest) and the promotion MUST be considered done only when it passes.

#### Scenario: Smoke passes in production
- **GIVEN** the production rollout finished and Argo reports the application healthy
- **WHEN** QA runs the production smoke suite against `https://eobryandev.synit.top`
- **THEN** every check passes
- **AND** the report is linked in the Linear story

#### Scenario: Failed smoke leads to rollback
- **GIVEN** a production smoke check fails
- **WHEN** QA reports the failure
- **THEN** the orchestrator stops at the rollback gate with the revert of the last bump or manifest commit as the proposed action

### Requirement: Origin accepts web traffic only from Cloudflare
The OCI security list SHALL allow TCP 80 and 443 only from the Cloudflare IPv4 ranges and MUST keep the SSH (22) rule, the `10.0.0.0/16` rule and the LB health checks working.

#### Scenario: Direct origin access is refused
- **GIVEN** the lockdown applied
- **WHEN** a client outside Cloudflare connects to the LB IP or a node public IP on 80 or 443
- **THEN** the connection is refused or times out

#### Scenario: All hostnames still answer through Cloudflare
- **GIVEN** the lockdown applied
- **WHEN** the portfolio, palpitai, argo and grafana hostnames are requested via Cloudflare
- **THEN** each returns 200 (or its normal auth redirect)
- **AND** the OCI LB backend set reports healthy and SSH on port 22 still works

### Requirement: Image optimizer is rate limited at the edge
Cloudflare SHALL rate limit `/_next/image` with a Terraform-managed rule that fits the free-plan quota.

#### Scenario: Burst on the optimizer is limited
- **GIVEN** the rate-limit rule is active
- **WHEN** one IP exceeds the configured request rate on `/_next/image`
- **THEN** Cloudflare answers 429 for the mitigation period
- **AND** normal page requests are not limited

### Requirement: Strict TLS and HSTS at the edge
The Cloudflare zone SHALL use SSL mode Full (strict), send HSTS and enforce a minimum TLS version of 1.2.

#### Scenario: TLS settings verified
- **GIVEN** the zone settings applied
- **WHEN** the site is requested over HTTPS
- **THEN** the response carries `Strict-Transport-Security`
- **AND** TLS 1.1 is refused (no observed evidence yet, min TLS 1.2 is set as code)

