## Why

The pinned story section (feature EOB-202, stories EOB-233/235/236) was created by a misreading of the original request: the owner asked for pin and scroll on PersonaWords, not for a new section. The owner decided on 2026-12-02 to remove it from code, mockups and docs (the owner would do a static section if ever needed). It is dark today (`FEATURE_STORY_SECTION` off, `story-passages` empty in production), so removal changes nothing visible to visitors.

## What Changes

- **web**: remove `StorySection`, `StorySectionGate` (`content/sections/story.tsx`), their specs, the `/story-passages` path and parser use in `lib/content`, the `storySection` flag in `lib/flags.ts`, the gate in `app/page.tsx`, the e2e `story.spec.ts` and story cases in other specs.
- **packages/api-types**: remove the StoryPassages types, parser, schema keys, fixtures and drift cases.
- **api**: remove the `story-passages` module (controller, use case, repository, DTO, entity), the module import, seeds (production, development, ci), seed types/validators/fixtures, and the tests that cover them.
- **database**: new forward migration `0007-drop-story-passages` that drops the empty table; `down` recreates it exactly as in 0006. `0006` stays in history (applied in production). Expand/contract: the web stops calling the endpoint first (this change), the old API image never reads the table when the endpoint is not hit, and the table is empty, so the order of rollout web -> API is safe.
- **docs/specs**: remove story passages from `docs/api/openapi.yaml`, `schema.md`, `retention.md`, `ui-notes.md`, `overview.md`, `docs/scope/*`, ADR 0002/0005/0007/0010/0012 mentions (note "removed 2026-12-02"), the OpenSpec specs `content-api`, `web-content`, `web-delivery` and the mockup frames `story-*` in `mockup.pen`.
- **infra** (separate repo, own PR and infra gate, after this change is in production): remove `FEATURE_STORY_SECTION` from `portfolio-flags` in `oci-infra`.

## Impact

Visitors: none (home page renders the same). `/api/v1/story-passages` starts answering 404. Data: an empty table is dropped. Risk is low; the migration is the only irreversible-looking step but is reversible by `down` and the table has no rows.
