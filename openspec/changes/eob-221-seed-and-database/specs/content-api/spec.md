## MODIFIED Requirements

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
