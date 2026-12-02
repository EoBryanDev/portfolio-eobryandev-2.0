## Why

The pinned story section (feature EOB-202, stories EOB-233/235/236) was created by a misreading of the original request: the owner asked for pin and scroll on PersonaWords, not for a new section. The owner decided on 2026-12-02 to remove it from code, mockups and docs (the owner would do a static section if ever needed). It is dark today (`FEATURE_STORY_SECTION` off, `story-passages` empty in production), so removal changes nothing visible to visitors.

## What Changes

- **web**: remove `StorySection`, `StorySectionGate` (`content/sections/story.tsx`), their specs, the `/story-passages` path and parser use in `lib/content`, the `storySection` flag in `lib/flags.ts`, the gate in `app/page.tsx`, the e2e `story.spec.ts` and story cases in other specs.
- **packages/api-types**: remove the StoryPassages types, parser, schema keys, fixtures and drift cases.
- **api**: remove the `story-passages` module (controller, use case, repository, DTO, entity), the module import, seeds (production, development, ci), seed types/validators/fixtures, and the tests that cover them.
- **database**: NO migration in this change. The empty `story-passages` table stays (migration 0006 untouched) so an API image rollback keeps working: the previous image still runs `DELETE FROM "story-passages"` in its seed cleanup. The drop (migration 0007) ships in a second release, tracked as a separate card (EOB-367), after this change is live.
- **docs/specs**: remove story passages from `docs/api/openapi.yaml`, `schema.md`, `retention.md`, `ui-notes.md`, `overview.md`, `docs/scope/*`, ADR 0002/0005/0007/0010/0012 mentions (note "removed 2026-12-02"), the OpenSpec specs `content-api`, `web-content`, `web-delivery` and the mockup frames `story-*` in `mockup.pen`.
- **infra** (separate repo, own PR and infra gate, after this change is in production): remove `FEATURE_STORY_SECTION` from `portfolio-flags` in `oci-infra`.

## Impact

Visitors: none (home page renders the same). `/api/v1/story-passages` starts answering 404. Data: none touched (the empty table stays until the follow-up release). Risk is low.
