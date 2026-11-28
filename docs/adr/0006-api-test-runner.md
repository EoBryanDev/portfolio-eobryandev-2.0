# 0006 - Test runner for apps/api (NestJS)

- Status: accepted (user decision 2026-11-28: Vitest + unplugin-swc)
- Date: 2026-11-28

## Context
docs/rules/testing.md mandates Vitest (`*.spec.ts`, 3A pattern). Nest's CLI scaffolds Jest. Nest relies on `emitDecoratorMetadata`, which esbuild (Vitest's default transformer) does not emit, so Vitest needs an SWC transform.

## Decision
Vitest for apps/api with `unplugin-swc` and `@swc/core` (dev dependencies only, approved). Integration tests boot the Nest app with `@nestjs/testing`, listen on an ephemeral port and call it with Node's built-in `fetch` (no supertest). They run against a real Postgres 17 (CI service container) created with both roles and the production grants (SR-DB-6). Every 200 response is validated against docs/api/openapi.yaml (NFR-M2).

## Alternatives rejected
- Jest + ts-jest (Nest default): a second runner in the repo, against testing.md.
- Jest + @swc/jest: same deviation plus a new library.

## Consequences
- One runner and one coverage configuration across the monorepo; Nest docs examples are translated (`jest.fn` -> `vi.fn`).
- `@swc/core` ships a native binary: covered by the dev-dependency SCA policy (SR-CI-2); it never reaches images.
