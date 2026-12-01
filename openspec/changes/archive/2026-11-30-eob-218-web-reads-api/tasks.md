Web, design and QA part of stories EOB-218, EOB-230, EOB-231, EOB-232, EOB-233, EOB-234 in one change (owner rule: one gate, one parallel Cybersec review). Existing Linear TASKs keep their IDs; tasks of EOB-230..234 are re-parented to EOB-218 by the orchestrator with a comment. `NEW-n` are placeholders for cards the orchestrator creates. Design: D-218-1..10. Start G1 only after PR #20 (eob-230) is merged into `feat/EOB-195-platform-monorepo-api` and this branch is rebased.

File ownership per worktree (no two parallel tasks touch the same file): hotspots `apps/web/src/app/page.tsx`, `apps/web/next.config.ts`, `apps/web/package.json`, `pnpm-lock.yaml`, `apps/web/src/lib/content/**` belong to G1 (EOB-251/256) and G3 (EOB-262) only; `tests/e2e/compose.ephemeral.yaml` and `.github/workflows/ephemeral.yml` to G3 only.

## 1. G0 - Leaf packages (parallel, new files only)

- [x] EOB-244 `packages/api-types` (`@portfolio/api-types`, private, TS source): v1 types for Hero, TechStack, Career, Projects, StoryPassages and nested schemas; hand-written parsers throwing `ContentSchemaError` (schema + path, no values); `Image` with a `url` outside `ASSETS_BASE_URL` parsed as `null` (test); `SCHEMA_KEYS` table; fixtures (production and `ci` seed shapes); Vitest drift test against `docs/api/openapi.yaml` (Ajv + `yaml`, same pinned versions as `apps/api`), fixture acceptance and mutation rejection; `turbo` `test`/`typecheck`/`lint` wired; `pnpm-lock.yaml` change limited to the new importer (backend)
- [x] EOB-245 `apps/web/src/components/section-state/**`: `SectionUnavailable` (glass card, `CloudOff`, pt-BR copy, `role="status"`), `InlineUnavailable` (Hero fields), `RetryButton` (`router.refresh()` in a transition, `<a href="/">` without JS, `min-h-11`, focus ring), skeletons `HeroSkeleton`, `TechStackSkeleton`, `CareerSkeleton`, `ProjectsSkeleton` with final dimensions, `aria-busy`, pulse off under reduced motion; component tests (copy, roles, focus, reduced motion) (frontend)

## 2. G1 - Shared foundation (alone, after G0 is merged)

- [x] EOB-251 `apps/web/src/lib/content/**`: `client.ts` (`server-only`, `TContentPath` literal union, `X-API-Version: 1`, `traceparent` only, `AbortSignal.timeout(API_TIMEOUT_MS)`, `redirect: 'error'`, 256 KB response body cap, no retry, ETag memo with `If-None-Match`/`304`, `ContentFetchError` kinds), `cached.ts` (Next 16 data cache, `CONTENT_REVALIDATE_SECONDS`, throws on failure; API confirmed in `node_modules/next/dist/docs/`), `load-section.ts` (flag off -> built-in without I/O; flag on -> cached fetch, fallback outside the cache, span `content.fetch`, counter `portfolio_web_section_fallback_total{section}`, log `content.fallback`), `TSectionResult<T>`; `apps/web/package.json` adds `@portfolio/api-types` (workspace) and `@opentelemetry/api` (pinned as in `apps/api`); `page.tsx` gets `await connection()` only (no section change); unit tests: request shape and header allowlist, redirect rejected, oversized body rejected, timeout, 5xx/503 with `Retry-After`, schema error, 304 with and without memo, stale-on-error (previous value served after a throw), flag off makes no fetch, `API_BASE_URL` missing; build test: `.next/static` contains no `API_BASE_URL`/`portfolio-api` (frontend)
- [x] EOB-256 Hardened image optimizer in `next.config.ts` per D-218-7 (SR-IMG-1..4) from `ASSETS_BASE_URL` (build fails if missing or not `https://`), `ASSETS_BASE_URL` build arg in `web-image.yml` and the web Dockerfile; `transpilePackages: ['@portfolio/api-types']`; config unit test asserting `remotePatterns` deep-equals the single SR-IMG-1 entry; owns `next.config.ts`, `web-image.yml` and `apps/web/Dockerfile` only, so it runs in parallel with EOB-251; if story EOB-211 merges the `images` block first, only `transpilePackages` remains here (frontend)

## 3. G2 - One section per worktree (parallel, after G1 is merged)

Each task owns `apps/web/src/components/<Component>.tsx` + its spec, `apps/web/src/content/built-in/<section>.ts` and `apps/web/src/content/sections/<section>.tsx`, and leaves `page.tsx` untouched.

- [x] EOB-276 Hero: built-in `hero.ts` (location, role, education label, local portrait) `satisfies IHeroV1`; `Hero` takes `content: TSectionResult<IHeroV1>`, same JSX/classes/GSAP; inline unavailable per field (status dot `bg-neutral-500` without ping, role keeps block height); `HeroSection` wrapper; component tests for ok, each field missing, unavailable (frontend)
- [x] EOB-277 `apps/web/src/components/HeroPortrait.tsx`: `next/image` from `IImageV1` (`priority`, sizes, `alt`), hides on `null`/`onError` keeping layout and grayscale/translate classes; tests (frontend)
- [x] EOB-279 Tech Stack: built-in `tech-stack.ts`; `TechStack` props-driven, `TechIconKey` -> Lucide map, `SkillLevel` label map, expand/reveal animations unchanged; `SectionUnavailable` under the heading; `TechStackSection` wrapper; tests incl. order and empty `skills` (frontend)
- [x] EOB-280 Career timeline: built-in `career.ts`; `CareerTimeline` props-driven (type icon map, `period`, highlights), alternating layout unchanged; unavailable card keeps the line; `CareerSection` wrapper; tests incl. `endDate: null` (frontend)
- [x] EOB-281 Projects: built-in `projects.ts`; `ProjectShowcase` props-driven; `apps/web/src/components/ProjectImage.tsx` (bucket image in the 16:9 `aspect-video` box replacing `h-48 sm:h-56`, the one intentional visual change, owner decision 2026-11-29, gradient + `ImageOff` + "Sem imagem" on `null`/`onError`, fade-in off under reduced motion); links only if `https://` with `rel="noopener noreferrer"`, `githubUrl: null` hides the link; `ProjectsSection` wrapper; tests (frontend)
- [x] EOB-283 `apps/web/src/components/StorySection.tsx`: `<section aria-labelledby>` + hidden `<h2>`, `<ol>` of passages, one `gsap.timeline` + one ScrollTrigger per the motion spec, counter `aria-hidden`, progress via `scaleY`/`scaleX`, `ScrollTrigger.refresh()` on mount; tests (order, DOM always contains all passages) (frontend)
- [x] EOB-284 `apps/web/src/content/sections/story.tsx` `StorySectionGate`: renders nothing unless `storySection` and `contentApi` flags are on and passages >= 1; error -> nothing; tests for the four gating cases (frontend)

## 4. G3 - Wiring (last code task, alone, after all G2 tasks are merged)

- [x] EOB-262 `page.tsx`: Header-independent layout kept; `HeroSection`, `PersonaWords`, `StorySectionGate`, `TechStackSection`, `CareerSection`, `ProjectsSection`, each API section in its own `<Suspense>` with its skeleton, parallel by construction; `Hero` renders `HeroPortrait`; `compose.ephemeral.yaml`: `web` gets `FEATURE_CONTENT_API=true`, `FEATURE_STORY_SECTION=true`, `API_BASE_URL=http://api:3001`, `API_TIMEOUT_MS=1500`, `depends_on: api healthy`; `web-baseline` stays flag off; `SEED_PROFILE` parameterized; `ephemeral.yml` adds the production-seed parity phase (D-218-9); page-level test: one section failing leaves the others rendered; `openspec validate --strict` (frontend, qa)

## 5. G4 - QA and design reviews (parallel, after G3 is merged; each QA task owns its own spec file under `tests/e2e/specs/`)

- [x] EOB-273 `content-fallback.spec.ts` FR-12 in the ephemeral stack: API stopped (fresh web) -> `200` <= 2.0 s, static parts render, Hero inline and section cards show the pt-BR copy, no story section; one path forced to 503 (fault-injection proxy or stopped DB) -> only that section falls back; stale-on-error with `CONTENT_REVALIDATE_SECONDS` > 0 on a dedicated web instance; retry recovers (qa)
- [x] EOB-286 `hero.spec.ts`: `ci` seed values, portrait via `/_next/image` avif/webp, missing portrait keeps layout (qa)
- [x] EOB-288 `tech-stack.spec.ts`: `ci` seed order and levels, expand interaction, unavailable state (qa)
- [x] EOB-289 `career.spec.ts`: `ci` seed order, `endDate: null` label, unavailable state (qa)
- [x] EOB-290 `projects.spec.ts`: `ci` project with image, broken image -> "Sem imagem" same box, `https`-only links, SR-IMG-6 optimizer checks (qa)
- [x] EOB-291 `story.spec.ts`: `ci` passages in order, single pin/scrub, coexistence with PersonaWords (no gap, Tech Stack follows), flag off -> absent (qa)
- [x] EOB-343 Visual parity: `visual.spec.ts` runs in the production-seed phase, flag-on `web` vs flag-off `web-baseline` at 360/768/1280/1920, all sections; only the project media area (16:9 box) is masked in addition to the existing masks; production has no project images yet, so the page is otherwise unchanged (qa)
- [x] EOB-246 Design review of fallback and skeleton states on the ephemeral stack, findings as Linear comments (designer)
- [x] EOB-278 Design review of the Hero states (designer)
- [x] EOB-282 Design review of the project image states, including the new 16:9 media box with and without an image at the four viewports (designer)
- [x] EOB-285 Motion design review of the story section with the `ci` passages, checking pin spacing against the taller 16:9 project cards further down the page (designer)

## 6. Infra (oci-infra, infra gate; tracked in Linear, not part of this checklist)

- EOB-344 [infra] Web to API path (platform): confirm `API_BASE_URL=http://portfolio-api.apps.svc.cluster.local` (Service 80 -> 3001) and that `portfolio-api-allow-ingress` admits `app: portfolio-web`; if the web restrict policy (`portfolio-api/optional/web-and-migrator-netpol.yaml`, EOB-334 note) is enabled, it must allow egress to `app: portfolio-api` TCP 3001, CoreDNS 53, the OTel collector and the bucket over TCP 443 (optimizer) as `ipBlock 0.0.0.0/0` except `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10` and the cluster CIDRs (a NetworkPolicy cannot select by host name; `remotePatterns` is the host-level control), so IMDS and private ranges stay blocked (SR-NET-3, SR-NET-4); apply EOB-334; `emptyDir` `sizeLimit: 256Mi` for `.next/cache/images` and `ephemeral-storage` limit (SR-IMG-5); flag flip mechanics (pod rollout on ConfigMap change). Applied before step 4 of the dark launch.

## 7. Release (tracked in Linear, after the story and feature PRs; not part of this checklist)

Order: (1) web digest promoted with `FEATURE_CONTENT_API=false`, production smoke = identical site, no web calls on the API; (2) API digest with DB live and checked, EOB-215 portrait in the bucket; (3) EOB-344 applied; (4) EOB-345 [infra] `FEATURE_CONTENT_API: "true"` in `portfolio-flags` + web rollout (production gate); (5) production smokes; rollback = flag `"false"` + rollout.

- EOB-287 Hero production smoke (after step 4)
- EOB-273, EOB-288, EOB-289, EOB-290, EOB-291 production smoke parts (after step 4)
- EOB-346 [TASK] improvement: web OTel SDK bootstrap so `content.fetch` spans and the fallback counter reach Tempo/Prometheus (devops, label `improvement`)
