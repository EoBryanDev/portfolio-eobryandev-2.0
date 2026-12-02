## MODIFIED Requirements

### Requirement: The API rejects every non-read method on every path
The API SHALL accept only `GET`, `HEAD` and `OPTIONS`. Any other method on any path, including unknown paths, `/` and the health endpoints, MUST be answered with `405`, header `Allow: GET, HEAD, OPTIONS` and an `application/problem+json` body of type `https://eobryandev.synit.top/problems/method-not-allowed`, before routing and without reading the request body. Method-override headers and parameters MUST have no effect.

#### Scenario: Write methods are rejected on every path
- **GIVEN** the running API
- **WHEN** a client sends `POST`, `PUT`, `PATCH`, `DELETE`, `TRACE` or `PROPFIND` to `/healthz`, `/readyz`, `/hero`, `/tech-stack`, `/career`, `/projects`, `/` or an unknown path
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

### Requirement: Collections are served whole, sorted and mapped to the contract
`GET /career`, `GET /tech-stack` and `GET /projects` SHALL return every row of their collection ordered by `order` ascending (tech-stack skills ordered by `order` within their category), with bodies valid against `Career`, `TechStack` and `Projects` respectively. Responses MUST contain only contract fields (explicit mapping, no column passthrough), absent optional values MUST be `null`, career dates MUST be `YYYY-MM` independent of the server time zone, and an empty collection MUST be a `200` with an empty array.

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

#### Scenario: Payload size
- **GIVEN** the production seed
- **WHEN** each content endpoint is requested
- **THEN** each body is at most 50 KB
