## Why

Story EOB-218 (FR-12: the site stays up and shows a friendly message when content is unavailable) plus the web part of stories EOB-230 (career, FR-5), EOB-231 (tech stack, FR-4), EOB-232 (projects, FR-6/FR-7), EOB-233 (story section, FR-2/FR-3) and EOB-234 (Hero, FR-1/FR-7). The content API (change eob-230, PR #20) serves `/hero`, `/career`, `/tech-stack`, `/projects` and `/story-passages`, but `apps/web` still renders hard-coded constants inside each `'use client'` component. The owner asked for one change, one gate and one parallel Cybersec review for all web, design and QA tasks left out of eob-230 (agility). Existing Linear TASKs keep their IDs; tasks re-parented from EOB-230..234 keep them too (the orchestrator adds a comment). `NEW-n` are placeholders the orchestrator creates.

Acceptance criteria (Linear EOB-218 and the web/QA parts of EOB-230..234; FR-1..7, FR-12; NFR-P3..P6, NFR-A3, NFR-A4, NFR-F1, NFR-F3; ADR 0007, 0009, 0010; SR-IMG-1..6, SR-WEB-1..4):
1. `FEATURE_CONTENT_API` off: the site is exactly today's site and the web never calls the API (dark launch).
2. Flag on: every API-backed section is rendered server-side from the API, with types aligned to `docs/api/openapi.yaml`.
3. One section failing (timeout 1.5 s, non-2xx, schema mismatch) shows "Conteúdo temporariamente indisponível" (Hero: inline "Indisponível no momento") and the rest of the page renders with `200`; with the API fully down `GET /` answers within 2.0 s.
4. Last good content is served during an outage (stale-on-error, revalidate 300 s, ETag conditional requests).
5. Images come from the bucket through the hardened optimizer; missing or broken images keep the layout.
6. The story section renders only with passages and `FEATURE_STORY_SECTION`; production has zero passages, so it stays hidden.
7. With the production seed the flag-on site is visually identical to the flag-off baseline at 360/768/1280/1920.

## What Changes

- New workspace package `packages/api-types`: v1 response types and runtime parsers for the five content schemas, with a drift test against `openapi.yaml` (Ajv/yaml already in the repo).
- `apps/web/src/lib/content/`: server-only content client (fixed paths, `X-API-Version: 1`, `traceparent`, timeout, no retry, parse, ETag memo), cached section fetch with stale-on-error and `loadSection()` that returns `ok | unavailable` outside the cache scope; built-in content for flag off.
- `apps/web/src/components/section-state/`: `SectionUnavailable`, Hero inline unavailable field, section skeletons, `RetryButton` (`router.refresh()`).
- Hero, TechStack, CareerTimeline, ProjectShowcase become props-driven (GSAP logic unchanged; constants move to built-in content files); new `HeroPortrait`, `ProjectImage`, `StorySection` and its gate.
- `app/page.tsx`: dynamic render (no build-time prerender), one Suspense boundary per section, parallel fetches.
- `next.config.ts`: `images` block per SR-IMG-1..4 from `ASSETS_BASE_URL` (task EOB-256, unless story EOB-211 lands it first).
- Ephemeral stack: `web` depends on `api` with the flag on; `web-baseline` stays flag off; a production-seed phase runs the visual parity suite. New Playwright specs per section and for FR-12.
- No API contract change, no schema change. One new runtime dependency on an existing monorepo library: `@opentelemetry/api` in `apps/web` (no-op without an SDK).

## Capabilities

### New Capabilities
- `web-content`: how the web consumes the content API (flag, server-only client, caching, fallback, images, story gating, parity, type alignment).

### Modified Capabilities
None. `hero-3d`, `tech-stack`, `career-timeline`, `project-showcase` keep their visual requirements; only the data source changes.

## Impact

- Contract: consumer only; `openapi.yaml` unchanged.
- Security: SR-WEB-2/3/4, SR-IMG-1..6 and T-W2/T-W7 apply; Cybersec reviews the content client, `next.config.ts` `images` and the retry control in the parallel review.
- Observability: `content.fetch` span per section and `portfolio_web_section_fallback_total{section}` via `@opentelemetry/api`; the web OTel SDK bootstrap is not in scope (improvement card EOB-346).
- Infra (oci-infra, infra gate, outside this change's checklist): web to API path and env (EOB-344), then the flag flip (Release).
- Depends on: PR #20 (eob-230) merged into `feat/EOB-195-platform-monorepo-api` before G2 starts; EOB-215 portrait upload before the flag is turned on in production.
