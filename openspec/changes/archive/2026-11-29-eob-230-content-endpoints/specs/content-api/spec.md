## ADDED Requirements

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
