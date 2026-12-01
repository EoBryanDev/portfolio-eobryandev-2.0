## Why
The pinned story section (StorySection.tsx, flag `FEATURE_STORY_SECTION`) already pins, scrubs and has a reduced-motion branch, but nothing proves reduced-motion, mobile and accessibility behaviour. Acceptance of EOB-235 needs that evidence before the flag is turned on (EOB-236).

## What changes
- Tests only, plus small fixes the tests expose: Playwright specs (ephemeral project) for reduced-motion emulation, a mobile viewport (390x844) and an axe scan of `#story`.
- Spec delta in `web-content`: the reduced-motion, mobile and accessibility requirements of the story section.
- No new dependency except `@axe-core/playwright` (devDependency, pinned) if not already present.

## Out of scope
Final passage texts and enabling the flag (EOB-236). Visual redesign.

## Impact
`tests/e2e/specs/story.spec.ts`, `apps/web/src/components/StorySection.tsx` (only if a test fails), `openspec/specs/web-content/spec.md` on archive.
