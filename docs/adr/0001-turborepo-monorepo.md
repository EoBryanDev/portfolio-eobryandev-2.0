# 0001 - Turborepo monorepo with apps/web and apps/api

- Status: accepted (user constraint, epic "Dynamic portfolio via API", P-EOB-5)
- Date: 2026-11-28

## Context
The portfolio is a single Next.js 16 app at the repo root (standalone output, pnpm, Biome, Vitest). The epic adds a NestJS API that the web consumes. Both must build and test from the repo root (FR-10).

## Decision
Convert the repo into a pnpm + Turborepo monorepo:

```
apps/web      existing Next.js app (moved from the root: src/, public/, next.config.ts, vitest config)
apps/api      new NestJS service
packages/     shared code only when it earns its place (first candidate: api-types, the TS types of docs/api/openapi.yaml)
turbo.json    pipelines: build, lint, test, typecheck (cache outputs per app)
```

- pnpm workspaces (`pnpm-workspace.yaml` gains `packages: [apps/*, packages/*]`); one lockfile at the root.
- Root scripts delegate to turbo: `pnpm build|lint|test` run for all apps; `--filter` for one.
- Biome config stays at the root and applies to all apps (docs/rules/linting.md).
- Next standalone in a monorepo: set `outputFileTracingRoot` to the repo root; the standalone server lives at `.next/standalone/apps/web/server.js`.
- Docker builds use `turbo prune <app> --docker` so each image only contains its app's workspace slice.

## Consequences
- The existing Dockerfile and `docker-deploy.yml` (paths `src/**`, `public/**`) break and must move to per-app Dockerfiles and path filters (see docs/architecture/overview.md section 7).
- Existing component tests move with the web app; coverage targets in docs/rules/testing.md apply per app.
- How `packages/api-types` is produced (hand-written vs generated from OpenAPI) is decided in the monorepo story; a generator is a new library and must be escalated.

## Alternatives rejected
- Two repos (web, api): more CI/GitOps wiring, contract drift; rejected by the user.
- Nx: heavier than needed; Turborepo chosen by the user.
