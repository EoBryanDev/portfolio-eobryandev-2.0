# content-api Specification

## Purpose
TBD - created by archiving change eob-214-readonly-content-api. Update Purpose after archive.
## Requirements
### Requirement: The API rejects every non-read method on every path
The API SHALL accept only `GET`, `HEAD` and `OPTIONS`. Any other method on any path, including unknown paths, `/` and the health endpoints, MUST be answered with `405`, header `Allow: GET, HEAD, OPTIONS` and an `application/problem+json` body of type `https://eobryandev.synit.top/problems/method-not-allowed`, before routing and without reading the request body. Method-override headers and parameters MUST have no effect.

#### Scenario: Write methods are rejected on every path
- **GIVEN** the running API
- **WHEN** a client sends `POST`, `PUT`, `PATCH`, `DELETE`, `TRACE` or `PROPFIND` to `/healthz`, `/readyz`, `/hero`, `/tech-stack`, `/career`, `/projects`, `/story-passages`, `/` or an unknown path
- **THEN** the response status is `405`
- **AND** the `Allow` header is `GET, HEAD, OPTIONS`
- **AND** the body is valid against the `MethodNotAllowed` response of `docs/api/openapi.yaml`

#### Scenario: CONNECT is rejected
- **GIVEN** the running API
- **WHEN** a client sends a `CONNECT` request
- **THEN** the response status is `405` with `Allow: GET, HEAD, OPTIONS`

#### Scenario: Method override is ignored
- **GIVEN** the running API
- **WHEN** a client sends `GET /healthz` with header `X-HTTP-Method-Override: DELETE`
- **THEN** the request is handled as `GET` and returns `200`
- **AND WHEN** a client sends `POST /healthz?_method=GET`
- **THEN** the response status is `405`

#### Scenario: A request body never reaches the application
- **GIVEN** the running API
- **WHEN** a client sends `POST /projects` with a JSON body
- **THEN** the response status is `405` and no handler runs

#### Scenario: OPTIONS advertises the read-only methods
- **GIVEN** the running API
- **WHEN** a client sends `OPTIONS` to any path
- **THEN** the response status is `204` with `Allow: GET, HEAD, OPTIONS`
- **AND** no `Access-Control-*` header is present

### Requirement: Read requests return JSON with the API version rules
Non-health requests SHALL be resolved to an API version from the `X-API-Version` header (absent means `1`, `1.0` equals `1`, supported `{1}`) before routing. A malformed or unsupported value MUST return `400` problem+json of type `https://eobryandev.synit.top/problems/unsupported-api-version` with `supportedVersions: ["1"]` and MUST NOT echo the received value. Successful non-health responses MUST carry `X-API-Version` with the resolved version and `Vary: X-API-Version`.

#### Scenario: Default version
- **GIVEN** the running API with a version-1 route
- **WHEN** a client sends `GET` to that route without `X-API-Version`
- **THEN** the version-1 handler answers with `Content-Type: application/json; charset=utf-8`
- **AND** the response carries `X-API-Version: 1` and `Vary: X-API-Version`

#### Scenario: Equivalent minor version
- **GIVEN** the running API with a version-1 route
- **WHEN** a client sends `GET` to that route with `X-API-Version: 1.0`
- **THEN** the version-1 handler answers and the response carries `X-API-Version: 1`

#### Scenario: Unsupported or malformed version
- **GIVEN** the running API
- **WHEN** a client sends `GET /hero` with `X-API-Version: 2` or `X-API-Version: <script>`
- **THEN** the response status is `400` and the body is valid against `UnsupportedApiVersion`
- **AND** the body contains `supportedVersions: ["1"]` and not the received value

#### Scenario: Method check comes before the version check
- **GIVEN** the running API
- **WHEN** a client sends `DELETE /hero` with `X-API-Version: 9`
- **THEN** the response status is `405`

#### Scenario: Unknown path
- **GIVEN** the running API
- **WHEN** a client sends `GET /unknown` without `X-API-Version`
- **THEN** the response status is `404` and the body is valid against `NotFound`

### Requirement: Errors never leak internal details
Every error response SHALL be RFC 9457 `application/problem+json` with `type`, `title`, `status`, `detail` from a fixed map, `instance` (request path without query) and `requestId`, and MUST NOT contain stack traces, exception messages of non-HTTP errors, SQL, file paths or environment values.

#### Scenario: Unexpected error
- **GIVEN** a handler that throws an unexpected error
- **WHEN** a client calls it
- **THEN** the response status is `500` with the generic internal-error problem
- **AND** the error is logged server-side as JSON with the same `requestId`

### Requirement: Health endpoints are version-neutral and not cached
`/healthz` SHALL return `200 {"status":"ok"}` while the process runs, without dependency checks. `/readyz` SHALL return `200` with the `Health` schema and `checks.database = "ok"` once bootstrap has finished, the database answers `SELECT 1` within 500 ms and the migration expected by this API image is applied; otherwise, and once shutdown has started, it SHALL return `503` with `status: "error"`. Readiness MUST NOT wait for a free pool connection longer than the probe budget and MUST NOT expose dependency details beyond `ok`/`error`. Both endpoints MUST send `Cache-Control: no-store`, MUST ignore `X-API-Version` and MUST never return `400`.

#### Scenario: Probes ignore the version header
- **GIVEN** the running API with a migrated database
- **WHEN** a client sends `GET /healthz` or `GET /readyz` with `X-API-Version: 99`
- **THEN** the response status is `200` with `Cache-Control: no-store` and a body valid against `Health`

#### Scenario: Readiness turns off on shutdown
- **GIVEN** the running API
- **WHEN** it receives `SIGTERM`
- **THEN** `/readyz` returns `503` while in-flight requests complete and the process then exits with status 0

#### Scenario: Readiness depends on the database
- **GIVEN** the running API
- **WHEN** the database is unreachable, or the expected migration is not applied
- **THEN** `/readyz` returns `503` with `{"status":"error","checks":{"database":"error"}}`
- **AND** `/healthz` still returns `200`

### Requirement: Every response carries safe identification and security headers
Every API response SHALL carry `X-Request-Id` (the incoming value only if it matches `^[A-Za-z0-9._-]{1,64}$`, otherwise a new UUID) and `X-Content-Type-Options: nosniff`, and MUST NOT carry `X-Powered-By` or any CORS header.

#### Scenario: Valid request id is reused
- **GIVEN** the running API
- **WHEN** a client sends `GET /healthz` with `X-Request-Id: abc-123`
- **THEN** the response carries `X-Request-Id: abc-123`

#### Scenario: Invalid request id is replaced
- **GIVEN** the running API
- **WHEN** a client sends `GET /healthz` with an `X-Request-Id` containing spaces or longer than 64 characters
- **THEN** the response carries a newly generated UUID as `X-Request-Id`
- **AND** no `X-Powered-By` header is present

### Requirement: The API is reachable only from the web pod
In production the API SHALL be exposed only as the `ClusterIP` Service `portfolio-api` in namespace `apps`, with no IngressRoute and no DNS record, and a NetworkPolicy MUST allow ingress only from pods labelled `app: portfolio-web` on TCP 3001 and egress only to DNS, pg-main 5432 and the OTel collector 4317.

#### Scenario: Another pod cannot connect
- **GIVEN** the API deployed in production
- **WHEN** an ephemeral pod without the `app: portfolio-web` label requests `http://portfolio-api.apps.svc.cluster.local/healthz`
- **THEN** the connection times out

#### Scenario: The web pod can connect and still cannot write
- **GIVEN** the API deployed in production
- **WHEN** the web pod requests `GET /healthz` and `POST /hero` on the API Service
- **THEN** `GET /healthz` returns `200` and `POST /hero` returns `405` with `Allow: GET, HEAD, OPTIONS`

#### Scenario: No public route exists
- **GIVEN** the production cluster and DNS
- **WHEN** the IngressRoutes of namespace `apps` and the Cloudflare DNS records are listed
- **THEN** none routes to `portfolio-api`

#### Scenario: The API pod has no internet egress
- **GIVEN** the API deployed in production
- **WHEN** a connection from the API pod to `https://example.com` or `http://169.254.169.254/` is attempted
- **THEN** it times out

### Requirement: The API runs under hardened pod settings within the Always Free budget
The API Deployment SHALL run non-root (uid 1001) with read-only root filesystem, all capabilities dropped, `RuntimeDefault` seccomp, no service-account token, liveness `/healthz`, readiness `/readyz`, `maxUnavailable: 0`, requests 50m CPU / 128Mi and limits 300m / 256Mi / 64Mi ephemeral storage, and the node's CPU and memory requests MUST stay at or below 80 % and 75 % of allocatable.

#### Scenario: Pod spec in production
- **GIVEN** the API deployed in production
- **WHEN** the running pod spec and the node allocation are inspected
- **THEN** the securityContext, probes, resources and the running image digest match the requirement and the pushed digest
- **AND** the node's requested CPU and memory are within 80 % and 75 % of allocatable

