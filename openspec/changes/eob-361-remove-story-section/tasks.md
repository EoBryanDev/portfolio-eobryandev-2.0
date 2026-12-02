Existing cards EOB-283/284 (done) are superseded. `NEW-n` are cards the orchestrator creates.

## 1. Web and shared types (frontend)

- [x] NEW-1 Remove `StorySection`, `StorySectionGate` and specs, the story path/parser in `apps/web/src/lib/content`, the `storySection` flag and its spec, the gate in `page.tsx` and `page.spec.tsx`, `tests/e2e/specs/story.spec.ts`, story cases in `content-fallback.spec.ts`, `tests/e2e/compose.ephemeral.yaml` (`FEATURE_STORY_SECTION`), and the StoryPassages parts of `packages/api-types` (types, parsers, schema keys, fixtures, drift/parsers specs)

## 2. API and database (backend, dba)

- [x] NEW-2 Remove `apps/api/src/content/story-passages/**`, the module import in `app.module.ts`, seeds (production/development/ci), seed types/validate/seeders and their specs, `seed-fixtures.ts`, `read-only-matrix.spec.ts` and `app.integration.spec.ts` cases; `database.types.ts` entry
- [x] NEW-3 (dba) Migration `0007-drop-story-passages` per D-361-2, registered in `migrations/index.ts`, `expected-migration.ts`, integration test (up with empty table, abort with rows, down recreates)

## 3. Docs, specs, design (scribe/designer)

- [x] NEW-4 Remove story passages from `docs/api/openapi.yaml`, `docs/data/*`, `docs/design/ui-notes.md`, `docs/architecture/overview.md`, `docs/scope/*`, ADR mentions, and write the MODIFIED spec deltas for `content-api` (collection list, no-passages scenario), `web-delivery` (flag wording) and `web-content` (flag wording, line 76) in this change
- [x] NEW-5 (designer) Delete `story-*` frames from `docs/designs/mockup.pen` through the pencil MCP

## 4. Verification

- [x] NEW-6 (qa) Ephemeral run green in the story PR (CI); `GET /` identical to baseline; `/api/v1/story-passages` 404; production smoke after promotion
- NEW-7 (devops, infra gate, after production) tracked as a separate card (oci-infra repo): remove `FEATURE_STORY_SECTION` from `portfolio-flags`.
