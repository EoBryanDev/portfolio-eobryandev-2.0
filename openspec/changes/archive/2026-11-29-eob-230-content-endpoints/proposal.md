## Why

Stories EOB-230 (career, FR-5), EOB-231 (tech stack, FR-4), EOB-232 (projects, FR-6/FR-7), EOB-233 (story passages, FR-2/FR-3) and EOB-234 (Hero, FR-1/FR-7) all need the same thing on the API side: read-only content endpoints that serve the seeded content exactly as `docs/api/openapi.yaml` describes. EOB-221 delivered the tables, the production seed (= the live site today), `KYSELY_RO`, `ITransactionRunner.readSnapshot` and `/readyz`; no content route exists yet. The owner asked for one plan and one gate for the backend part of all five stories (agility), so this single change covers the five endpoints. The web components, design reviews and QA E2E tasks of those stories are not part of this change; they keep their own story changes.

Acceptance criteria (Linear EOB-230..234 API part, FR-1..7, NFR-P1/P2, NFR-A2, NFR-M1/M2, SR-API-5/6/7/8, schema.md section 10A):
1. `GET /hero`, `/career`, `/tech-stack`, `/projects`, `/story-passages` return `200` with bodies valid against the contract (`additionalProperties: false`), sorted by `order`, with `null` for absent optional values.
2. `/hero` derives `education` from the primary `EDUCATION` career entry in the same snapshot as the profile; no primary entry means `education: null`; no profile means `404`.
3. Every content `200` carries `Cache-Control: public, max-age=60`, a strong `ETag`, `X-API-Version`, `Vary: X-API-Version`; a matching `If-None-Match` returns `304` without a body.
4. With the database down, slow or the pool exhausted, a content route returns `503` problem+json `dependency-unavailable` with `Retry-After`, within the 1.5 s web budget, and never leaks host, SQL, driver codes or stack.
5. Each request produces a use-case span under the HTTP span, with no content or connection data in attributes.
6. Integration tests on Postgres 17 with the production seed prove 1-5 (NFR-M2); the ephemeral environment runs the same contract checks.

## What Changes

- `apps/api/src/content/shared/`: content response helper (strong ETag, `If-None-Match`, `304`, cache headers), `withContentSpan` (OTel), image mapper, shared DTO types.
- `apps/api/src/database/database-errors.ts`: classification of "database unavailable" errors; `ProblemFilter` maps them to `503` + `Retry-After: 5` and logs them redacted; all problem responses carry `Cache-Control: no-store`; Express automatic weak ETags are disabled (`configure-app.ts`).
- One Nest module per resource under `apps/api/src/content/<resource>/` with ADR 0005 naming (entity, repository port, `kysely-*` adapter, use case with the v1 mapper, controller, DTO, module).
- `AppModule` imports the five content modules (one wiring task, last); route-coverage contract test; ephemeral contract checks extended to the content paths.
- No migration, no schema change, no contract change, no new library, no infra change.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `content-api`: adds the five content endpoints, the conditional caching rules, the database-unavailable behavior and the use-case spans.

## Impact

- Code: `apps/api/src/content/**`, `apps/api/src/http/problem.filter.ts`, `apps/api/src/configure-app.ts`, `apps/api/src/app.module.ts`, `apps/api/src/database/database-errors.ts`, `apps/api/src/testing/content-app.ts`, `tests/e2e/api/api.spec.ts`.
- Contract: implements `docs/api/openapi.yaml` 1.0.0 unchanged.
- Web: none (`FEATURE_CONTENT_API` stays off until EOB-218 / the web tasks).
- Linear: backend TASKs EOB-223, EOB-224, EOB-225, EOB-226, EOB-229 are tracked in this change (re-parent EOB-224/225/226/229 to EOB-230 with a comment, as done for EOB-221); two new TASKs EOB-339 (foundation) and EOB-340 (wiring).
- Always Free: no new resource; same pod, same pool (max 5).
