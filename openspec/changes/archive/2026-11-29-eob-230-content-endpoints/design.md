## Context

Stories EOB-230..234, API part only. Inputs: `docs/api/openapi.yaml` 1.0.0 (paths `/hero`, `/career`, `/tech-stack`, `/projects`, `/story-passages`; components `ETag`, `CacheControl`, `XApiVersion`, `Vary`, `NotModified`, `NotFound`, `InternalError`, `ServiceUnavailable` + `RetryAfter`), ADR 0005 (Kysely naming table, rules), ADR 0007 (web caches 300 s, 1.5 s timeout, no retry, stale-on-error), ADR 0010 (header versioning, version -> mapper in the use case), docs/data/schema.md sections 3, "Hero education", 10A (rules 1-6), docs/security/threat-model.md SR-API-5..8, SR-SEC-4, docs/architecture/nfr.md NFR-P1/P2, NFR-A2, NFR-M1/M2, docs/rules/coding.md, EOB-221 handoff (`openspec/changes/archive/2026-11-29-eob-221-seed-and-database/design.md`).

Facts read from `apps/api/src` (branch base `b01fea0`):
- `configureApp` chain: request id -> access log -> base headers -> 405 guard -> version middleware (sets `X-API-Version`, `Vary`) -> Nest header versioning -> `ProblemFilter` (fixed map 400/404/405/500/503, logs `exception.stack` unredacted for 5xx).
- Express' default `etag` setting (`weak`) is still on: today every `res.send` gets a weak ETag and Express may answer `304` on its own. The contract wants a strong validator on content and nothing implicit.
- `DatabaseModule.forReadOnly()` exports `KYSELY_RO`, `TRANSACTION_RUNNER` (`readSnapshot`: REPEATABLE READ, READ ONLY, `SET LOCAL` timeouts, one retry on 40001) and `DatabaseHealth`; pool `max 5`, `connectionTimeoutMillis 1000`, lazy connect.
- `src/testing/contract.ts` (ajv over `openapi.yaml`, `expectValid`), `src/testing/postgres.ts` (`createTestDatabase`, both roles), `test/seed-fixtures.ts`, production seed data in `src/database/seed/data/production/*` (1 profile with portrait, 3 career entries with `edu-eng` primary, 3 categories / 19 skills, 5 projects without images, 0 passages).
- `node-pg` parses `date` columns into a JS `Date` at local midnight, so formatting `YYYY-MM` in JS is time-zone dependent.

## Goals / Non-Goals

Goals: the five endpoints byte-compatible with the contract, consistent reads (10A), conditional caching, safe 503, spans, tests on the real seed.

Non-goals: web components and flags (EOB-276/277/279/280/281/283/284), `packages/api-types` (EOB-244), new versions of the API, schema or seed changes, Cloudflare or K8s changes.

## Decisions (Architect, technical)

### D-230-1 Module layout (ADR 0005 naming)
One Nest module per resource; no module imports another content module.

```
src/content/
  shared/
    content-response.ts        sendContent(req, res, dto): ETag, If-None-Match, 304, headers, body
    content-span.ts            withContentSpan(resource, version, fn)
    image.mapper.ts            toImageV1(url, alt, width, height): IImageV1Dto | null
    content.dto.ts             IImageV1Dto, TApiVersion ('1')
  hero/        profile.entity.ts, hero-snapshot.entity.ts, hero.repository.ts (IHeroRepository.getHeroSnapshot),
               kysely-hero.repository.ts, get-hero.usecase.ts, hero.dto.ts, hero.controller.ts, hero.module.ts
  career/      career-entry.entity.ts, career-entry.repository.ts, kysely-career-entry.repository.ts,
               get-career.usecase.ts, career.dto.ts, career.controller.ts, career.module.ts
  tech-stack/  tech-category.entity.ts (TechCategory with TechSkill[]), tech-category.repository.ts,
               kysely-tech-category.repository.ts, get-tech-stack.usecase.ts, tech-stack.dto.ts,
               tech-stack.controller.ts, tech-stack.module.ts
  projects/    project.entity.ts, project.repository.ts, kysely-project.repository.ts, get-projects.usecase.ts,
               projects.dto.ts, projects.controller.ts, projects.module.ts
  story-passages/ story-passage.entity.ts, story-passage.repository.ts, kysely-story-passage.repository.ts,
               get-story-passages.usecase.ts, story-passages.dto.ts, story-passages.controller.ts, story-passages.module.ts
```

- Entities: classes with `readonly` fields, no DB types, no DTO knowledge. Adapters map row -> entity with an explicit column list (no `selectAll`, SR-API-7).
- Repository ports are interfaces `I<Name>Repository` bound to a Symbol token in the module (`HERO_REPOSITORY`, ...), adapter injected with `@Inject(KYSELY_RO)` (and `TRANSACTION_RUNNER` for Hero).
- Use case `execute(version: TApiVersion): Promise<I<X>V1Dto>`: calls the repository inside `withContentSpan`, selects the mapper from a `Record<TApiVersion, mapper>` (ADR 0010; only `'1'` today). Mappers are pure functions in the use-case file or `<x>.mapper.ts`, allowlisting the contract fields.
- Controller: `@Controller()` + `@Version('1')` + `@Get('<path>')`, `@Req()`/`@Res()` and `sendContent(req, res, await useCase.execute('1'))`. `@Res()` is used so Nest never overrides the `304` status; exceptions still reach `ProblemFilter`.
- Each `<X>Module` declares controller, use case and adapter and imports nothing: EOB-339 makes the read-only `DynamicModule` `global: true`, so its exports are injectable everywhere while `AppModule` stays its only importer. A content module must never call `DatabaseModule.forReadOnly()` itself (that would create a second pool).
- Hand-written DTO interfaces mirror the contract schemas (`IHeroV1Dto`, `IEducationSummaryV1Dto`, `ICareerV1Dto`, `ICareerEntryV1Dto`, `ITechStackV1Dto`, `ITechCategoryV1Dto`, `ITechSkillV1Dto`, `IProjectsV1Dto`, `IProjectV1Dto`, `IStoryPassagesV1Dto`, `IStoryPassageV1Dto`, `IImageV1Dto`); EOB-244 may later replace them with generated types without changing behavior.

### D-230-2 Queries and transactions (schema.md 10A)
| Endpoint | Statements | Transaction | Query rules |
|---|---|---|---|
| `/hero` | profile `main` + primary education row | `readSnapshot` (rule 1, one coarse method `getHeroSnapshot()`) | profile by PK `slug = 'main'` (constant `HERO_PROFILE_SLUG`); education `WHERE is_primary` (partial unique index, 0..1 row); `endYear` = `extract(year from end_date)::int` |
| `/career` | 1 | autocommit | `ORDER BY sort_order`; dates as `to_char(start_date, 'YYYY-MM')` / `to_char(end_date, 'YYYY-MM')` in SQL, never formatted from a JS `Date` |
| `/tech-stack` | 1 (`LEFT JOIN`) | autocommit | categories `LEFT JOIN "tech-skills"` `ORDER BY c.sort_order, s.sort_order`, grouped in the adapter; a category without skills keeps `skills: []` |
| `/projects` | 1 | autocommit | `ORDER BY sort_order` |
| `/story-passages` | 1 | autocommit | `ORDER BY sort_order`; empty array is valid |

- Kysely query builder only; `to_char`/`extract` via `eb.fn` / `sql` templates with literal format strings and `sql.ref('<literal column>')` only (SR-API-6: no `sql.raw`, no non-literal `sql.lit`/`sql.id`/`sql.ref`). No request input reaches any query.
- The API does not "repair" data (10A Consistency): no re-sorting, no trimming, no `''` handling; the DB and seed validator guarantee it. A row that cannot map to the contract (e.g. unknown enum) is a 500, caught by the integration test against the seed.
- Hero label (schema.md "Hero education"): `` `${fieldOfStudy}, ${institution} ${endYear}` `` and `` `${fieldOfStudy}, ${institution}` `` when `endYear` is null. Built by the `EducationSummary` entity getter, never stored.
- Hero `portrait` = `toImageV1(image_url, image_alt, image_width, image_height)` (all four or `null`, DB CHECK all-or-none). Same mapper for project `image`.
- Hero without profile row `main` -> `NotFoundException` -> `404` `not-found` problem (the only content 404 in the contract).

### D-230-3 Conditional caching (contract `ETag`, `CacheControl`, `NotModified`)
`sendContent(req, res, dto)` in `content/shared/content-response.ts`:
1. `body = JSON.stringify(dto)`; `etag = '"' + base64url(sha256(version + '\n' + body)) + '"'` (strong, 43 chars, version from the already-resolved `X-API-Version` response header so a future v2 body never shares a validator with v1).
2. Always sets `ETag`, `Cache-Control: public, max-age=60`; `X-API-Version`, `Vary` and `X-Request-Id` are already set by the middleware chain.
3. `If-None-Match` (RFC 9110 13.1.2, weak comparison): split on `,`, trim, strip `W/`; `*` or an equal tag -> `304` with no body and no `Content-Type` (`res.status(304).end()`). Header longer than 2048 characters or with more than 32 entries is treated as not matching (no CPU amplification; never 4xx).
4. Otherwise `200`, `Content-Type: application/json; charset=utf-8`, `res.send(body)`. `HEAD` is routed by Express to the `GET` handler; Node drops the body, headers (including `ETag`, `Content-Length`) are identical to `GET`.
- `configureApp` sets `instance.set('etag', false)`: no implicit weak ETag on health or problem responses, no Express-side `304`. Health keeps `no-store` and gets no ETag.
- `If-Modified-Since` is ignored (no `Last-Modified` is sent).
- Problem responses (from `ProblemFilter`) carry `Cache-Control: no-store` so a 503/500/404 is never cached by an intermediary.
- Payload: largest production response (career, projects) is far under NFR-P2 50 KB; asserted in each integration test.

### D-230-4 Database unavailable -> 503 (SR-API-5)
- `src/database/database-errors.ts` exports `isDatabaseUnavailable(error: unknown): boolean`, true for: SQLSTATE class `08` (connection exception), class `53` (insufficient resources, incl. `53300`), `57P01`/`57P02`/`57P03` (shutdown / cannot connect now), `57014` (statement timeout or cancel); Node codes `ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `EAI_AGAIN`, `EHOSTUNREACH`, `EPIPE`; pg-pool `timeout exceeded when trying to connect` and `Connection terminated` (message prefix match, the only message reads, never echoed). The knowledge of `pg` stays in `database/`.
- `ProblemFilter`: if `isDatabaseUnavailable(exception)` -> status `503`, header `Retry-After: 5`, problem `dependency-unavailable` (fixed text "Content is temporarily unavailable."); logged at `warn` as `{ requestId, message: 'Database unavailable', error: summarizeDatabaseError(e) }` (name, code, redacted message). All other 5xx are logged with `redactSecrets(stack)` instead of the raw stack (fixes an SR-SEC-4 gap: a raw `pg` error stack can contain the host). Any non-HTTP error stays `500` generic.
- Latency bound with the DB down: pool `connectionTimeoutMillis 1000` (unchanged) < web timeout 1500 ms (NFR-P5); statement path bounded by `statement_timeout 5s` which exceeds the web budget, accepted: the web times out at 1.5 s and serves stale (ADR 0007); the API still answers 503 afterwards.
- No retry inside the API (10A rule 3 / ADR 0007 "no retry"); `readSnapshot` keeps its single 40001 retry only.

### D-230-5 Observability
- Auto-instrumentation already gives `http` -> `express`/`nestjs-core` -> `pg` spans. Each use case adds one child span via `withContentSpan(resource, version, fn)` (`trace.getTracer('portfolio-api')`): name `content.get <resource>` (low cardinality: `hero`, `career`, `tech-stack`, `projects`, `story-passages`), attributes `content.resource`, `api.version`, `content.item_count` (entries/categories/projects/passages; hero: `content.hero.has_education`, `content.hero.has_portrait`), `db.snapshot` (true only for hero).
- On error: span status `ERROR`, attribute `error.type` = SQLSTATE/Node code or the error class name; `recordException` is NOT called (its message/stack may contain the host, SR-SEC-4). No content text, slugs, URLs or request headers in attributes.
- Unit tests stub the tracer with `vi.spyOn(trace, 'getTracer')` (no new test library).
- Metrics: the existing `http_server_request_duration_seconds` per route covers NFR-P1 and NFR-A2; no new metric.

### D-230-6 Tests
- Unit (per resource, `*.spec.ts`, no DB): mapper allowlist and `null` rules, use case with a fake repository (`execute('1')` output valid against the contract schema via `expectValid`), Hero label with and without `endYear`, Hero `education: null`, Hero 404, span name/attributes/error status. Use cases at 100 % coverage (NFR-M1).
- Contract (per resource, `<x>.contract.spec.ts`, style of `api-contract.spec.ts`): Nest testing module with the resource module and a fake repository, production `configureApp` chain, real HTTP; asserts `200` body against the schema, headers (`ETag` strong format `^"[A-Za-z0-9_-]{43}"$`, `Cache-Control`, `X-API-Version: 1`, `Vary`), `304` on matching `If-None-Match` (exact, `W/`-prefixed, list, `*`), `200` on non-matching, `HEAD` same headers and no body, `400` on `X-API-Version: 2`, repository throwing a `pg`-like `ECONNREFUSED`/`57P03`/pool-timeout error -> `503` with `Retry-After: 5`, `no-store`, body valid against `ServiceUnavailable` and containing none of the error message, host, port, SQLSTATE or `stack`.
- Integration (per resource, `<x>.integration.spec.ts`, CI `postgres:17`): `startContentApp({ modules, seed: 'production' | 'ci' })` from `src/testing/content-app.ts` (EOB-339) creates a test DB, migrates and seeds as owner, starts the app as the read-only role. Asserts the response equals the mapping of `src/database/seed/data/production/*` (counts 1/3/3+19/5/0, order, `null`s, `period`, `YYYY-MM` dates under `TZ=America/Sao_Paulo` and `TZ=UTC`), payload <= 50 KB, ETag stable across two requests and changed after a seed change; `ci` profile for non-empty passages and image mapping; DB stopped (`startContentApp` with an unreachable URL) -> `503` within 1.5 s.
- Hero only (10A rule 6a): seed variants A/B run alternately in a loop while `/hero` is requested in a loop; every response has location and education of the same variant.
- Route coverage (EOB-340): every non-health path of `openapi.yaml` is served by `AppModule` (200, schema-valid) on the seeded DB; `AppModule` still does not import migrator/seed (existing test).
- Ephemeral (EOB-340): `tests/e2e/api/api.spec.ts` adds the five paths: 200 + schema, cache headers, 304, HEAD, 400 version, and the existing 405 matrix already covers them.

## Parallel execution plan

| Group | Tasks | Files (owned) | Runs |
|---|---|---|---|
| G0 | EOB-339 | `configure-app.ts`, `http/problem.filter.ts` (+spec), `database/database-errors.ts` (+spec), `database/database.module.ts` (`global: true`), `content/shared/**`, `testing/content-app.ts` | first, alone; merged into the story branch before G1 starts |
| G1 | EOB-223, EOB-224, EOB-225, EOB-226, EOB-229 | only `content/<resource>/**` of that task | in parallel, one worktree each, no shared file |
| G2 | EOB-340 | `app.module.ts`, `app.spec.ts`, route-coverage spec, `tests/e2e/api/api.spec.ts` | last, after all G1 merged |

G1 tasks must not touch `app.module.ts`, `configure-app.ts`, `src/testing/*`, `content/shared/*` or `api-contract.spec.ts`; a needed shared change is raised to the Architect and goes into G2.

## Risks / Trade-offs
- `statement_timeout 5s` exceeds the web call budget (1.5 s): the web times out first and serves stale; accepted (ADR 0007), tables are tiny.
- `@Res()` controllers bypass Nest response interceptors; there are none in this app, and the helper is the single place that writes content responses.
- Hand-written DTOs can drift from `openapi.yaml`; contract tests with `additionalProperties: false` on every endpoint catch it.
- `DatabaseModule.forReadOnly()` global: any module can inject `KYSELY_RO`; acceptable (read-only role, the only runtime pool).

## Decisions for the owner
None. No new library, no contract change, no technology departure. The change is planned under the EOB-230 story and merges into `feat/EOB-195-platform-monorepo-api` as instructed by the orchestrator.
