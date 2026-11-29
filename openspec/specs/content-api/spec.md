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

### Requirement: Hero facts come from one consistent snapshot
`GET /hero` SHALL return the profile `main` (location, role, portrait) and the education summary derived from the single primary `EDUCATION` career entry, both read in one `REPEATABLE READ, READ ONLY` transaction. The body MUST be valid against the `Hero` schema. `education` MUST be `null` when no primary entry exists, and its `label` MUST be `"{fieldOfStudy}, {institution} {endYear}"`, without the year when `endYear` is `null`. `portrait` MUST be `null` when the profile has no image. When the profile `main` does not exist the response MUST be `404` problem+json `not-found`.

#### Scenario: Production Hero
- **GIVEN** a database migrated and seeded with the production profile
- **WHEN** a client sends `GET /hero`
- **THEN** the response status is `200` and the body is valid against `Hero`
- **AND** `location` is `Itu, São Paulo, Brasil.`, `role` is `Desenvolvedor Fullstack`, `education.careerEntryId` is `edu-eng`, `education.label` is `Engenharia de Software, Cruzeiro do Sul 2025` and `portrait.alt` is `Mauricio Bryan`

#### Scenario: No primary education
- **GIVEN** a seed without a primary education entry
- **WHEN** a client sends `GET /hero`
- **THEN** the response status is `200` and `education` is `null`

#### Scenario: Missing profile
- **GIVEN** a database without the profile `main`
- **WHEN** a client sends `GET /hero`
- **THEN** the response status is `404` and the body is valid against `NotFound`

#### Scenario: Seed commit during reads
- **GIVEN** two seed variants applied alternately in a loop
- **WHEN** `GET /hero` is requested repeatedly at the same time
- **THEN** every response has the location and the education of the same variant

### Requirement: Collections are served whole, sorted and mapped to the contract
`GET /career`, `GET /tech-stack`, `GET /projects` and `GET /story-passages` SHALL return every row of their collection ordered by `order` ascending (tech-stack skills ordered by `order` within their category), with bodies valid against `Career`, `TechStack`, `Projects` and `StoryPassages` respectively. Responses MUST contain only contract fields (explicit mapping, no column passthrough), absent optional values MUST be `null`, career dates MUST be `YYYY-MM` independent of the server time zone, and an empty collection MUST be a `200` with an empty array.

#### Scenario: Career timeline
- **GIVEN** the production seed
- **WHEN** a client sends `GET /career`
- **THEN** the body is valid against `Career` with 3 entries in seed order
- **AND** `role-senior` has `startDate` `2022-12` and `endDate` `null` under any process time zone

#### Scenario: Tech stack
- **GIVEN** the production seed
- **WHEN** a client sends `GET /tech-stack`
- **THEN** the body is valid against `TechStack` with categories `fullstack`, `devops`, `softskills` in that order and 19 skills in total, each category's skills ordered by `order`

#### Scenario: Projects
- **GIVEN** the production seed
- **WHEN** a client sends `GET /projects`
- **THEN** the body is valid against `Projects` with 5 projects in seed order
- **AND** `project-synit` has `githubUrl` `null` and every project has `image` `null`

#### Scenario: No story passages
- **GIVEN** the production seed (no passages)
- **WHEN** a client sends `GET /story-passages`
- **THEN** the response status is `200` and the body is `{"passages":[]}`

#### Scenario: Payload size
- **GIVEN** the production seed
- **WHEN** each content endpoint is requested
- **THEN** each body is at most 50 KB

### Requirement: Content responses are cacheable and conditional
Every `200` content response SHALL carry `Cache-Control: public, max-age=60`, a strong `ETag` derived from the resolved API version and the exact body, `X-API-Version` and `Vary: X-API-Version`. A request whose `If-None-Match` matches the current ETag (weak comparison, `*` or a list) MUST receive `304` with the same `ETag` and cache headers and no body. `HEAD` MUST return the `GET` headers without a body. Problem responses MUST carry `Cache-Control: no-store`, and health responses MUST NOT carry an `ETag`.

#### Scenario: First request
- **GIVEN** the running API with seeded content
- **WHEN** a client sends `GET /projects`
- **THEN** the response carries `Cache-Control: public, max-age=60`, a quoted strong `ETag`, `X-API-Version: 1` and `Vary: X-API-Version`

#### Scenario: Revalidation
- **GIVEN** an `ETag` returned by `GET /career`
- **WHEN** a client sends `GET /career` with `If-None-Match` equal to that value, or to `W/` plus that value
- **THEN** the response status is `304` with that `ETag` and no body

#### Scenario: Content changed
- **GIVEN** an `ETag` returned by `GET /career` before a seed changed a career entry
- **WHEN** a client sends `GET /career` with that `If-None-Match`
- **THEN** the response status is `200` with a different `ETag`

#### Scenario: HEAD
- **GIVEN** the running API with seeded content
- **WHEN** a client sends `HEAD /tech-stack`
- **THEN** the response has the same status and `ETag` as `GET /tech-stack` and no body

### Requirement: Content endpoints fail safely when the database is unavailable
When the database is unreachable, refuses connections, times out, is shutting down or the pool cannot provide a connection within 1 s, a content endpoint SHALL answer `503` problem+json of type `https://eobryandev.synit.top/problems/dependency-unavailable` with `Retry-After: 5` and `Cache-Control: no-store`, within 1.5 s for connection failures. The body MUST NOT contain the error message, host, port, database name, SQLSTATE, SQL or stack; the error MUST be logged server-side redacted with the `requestId`. Any other unexpected error MUST remain the generic `500` problem.

#### Scenario: Database down
- **GIVEN** the API configured with an unreachable database
- **WHEN** a client sends `GET /hero`
- **THEN** the response status is `503` within 1.5 s with `Retry-After: 5` and the body is valid against `ServiceUnavailable`
- **AND** the body contains no host, port, error code or stack

#### Scenario: Pool exhausted or server shutting down
- **GIVEN** a repository call that fails with a pool connect timeout or SQLSTATE `57P03`
- **WHEN** a client calls the endpoint
- **THEN** the response status is `503` with the `dependency-unavailable` problem

### Requirement: Each content request is traced without sensitive data
Each content use case SHALL create one span named `content.get <resource>` as a child of the HTTP server span, with attributes `content.resource`, `api.version` and the item count. On failure the span status MUST be `ERROR` with `error.type` set to the error code or class; exception messages, stacks, content text, URLs and request headers MUST NOT be recorded on the span.

#### Scenario: Successful request
- **GIVEN** the running API with tracing enabled
- **WHEN** a client sends `GET /projects`
- **THEN** a span `content.get projects` with `content.item_count` 5 is recorded under the HTTP span

#### Scenario: Failed request
- **GIVEN** a repository call that fails with `ECONNREFUSED`
- **WHEN** a client sends `GET /career`
- **THEN** the span `content.get career` has status `ERROR`, `error.type` `ECONNREFUSED` and no exception event

