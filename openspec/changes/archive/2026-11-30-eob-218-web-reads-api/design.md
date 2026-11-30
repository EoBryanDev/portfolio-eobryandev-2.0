## Context

`apps/web` (Next.js 16.4.6, App Router, standalone, 1 replica, behind Cloudflare) renders five client components with hard-coded constants. The API (eob-230) serves the same content from the production seed, which was transcribed 1:1 from those constants, so a correct consumer renders the same site. ADR 0007 fixes the consumption model (server-side fetch, revalidate 300 s, stale-on-error, fallback outside the cache); ADR 0010 the version header; ADR 0009 and SR-IMG-* the image path. Infra already has `API_BASE_URL=http://portfolio-api.apps.svc.cluster.local` (Service port 80 -> container 3001), `API_TIMEOUT_MS=1500`, `CONTENT_REVALIDATE_SECONDS=300` and `FEATURE_CONTENT_API: "false"` in `portfolio-flags`; the API NetworkPolicy already admits `app: portfolio-web` on 3001; the web restrict policy (`portfolio-api/optional/web-and-migrator-netpol.yaml`, EOB-334 note) is not applied.

## Goals / Non-Goals

Goals: dark-launchable consumption behind `FEATURE_CONTENT_API`; per-section graceful fallback; visual parity; types aligned with the contract; tests at every level.
Non-goals: client-side fetching, Server Actions, rewrites, HTML caching at Cloudflare, the web OTel SDK, the story section's reduced-motion/mobile/a11y work (EOB-235), passage texts (EOB-236), API changes.

## Decisions (Architect)

### D-218-1 Types: hand-written `packages/api-types` with a drift test (no generator)
`@portfolio/api-types` (internal, `private`, TS source consumed through `transpilePackages`) exports `IHeroV1`, `ITechStackV1`, `ICareerV1`, `IProjectsV1`, `IStoryPassagesV1` and nested types, plus `parseHero(unknown): IHeroV1` etc. Parsers are small hand-written guards (required keys, primitive types, enums, `^https://` on URLs, `null` rules); they throw `ContentSchemaError` with the schema name and path only (no values). An `Image` whose `url` does not start with `ASSETS_BASE_URL` is mapped to `null` (Cybersec, cheap defense in depth: the component shows its no-image fallback, never an off-bucket URL). Tests (Vitest, Ajv + `yaml`, both already pinned in the monorepo): (a) drift: for every object schema reachable from the five content responses (Hero, EducationSummary, Image, TechStack, TechCategory, TechSkill, Career, CareerEntry, Projects, Project, StoryPassages, StoryPassage) and every enum, the property set and `required` list in `openapi.yaml` equal the `SCHEMA_KEYS` table exported by the package; (b) every fixture in `fixtures/` (the production and `ci` seed shapes) is Ajv-valid and accepted by its parser; (c) mutated fixtures (missing required, extra key, wrong enum, `http://` URL) are rejected by both. Rejected: `openapi-typescript` (new library, owner decision), Ajv at runtime in the web (bundle + YAML parse on the request path), importing the API DTOs (couples web to Nest code).

### D-218-2 Server-only content client
`apps/web/src/lib/content/client.ts` (`import 'server-only'`): `fetchContent<T>(path: TContentPath, parse)`; `TContentPath` is the literal union of the five paths, the URL is `new URL(path, API_BASE_URL)` (SR-WEB-4). Headers: `Accept: application/json`, `X-API-Version: 1`, `traceparent` from the active span only, `If-None-Match` from the ETag memo. `AbortSignal.timeout(API_TIMEOUT_MS)`, `redirect: 'error'`, `cache: 'no-store'` on the raw fetch (caching is done one level up), no retry. The body is read with a 256 KB cap (NFR-P2 is 50 KB per endpoint); a larger body is a `schema` error. Non-2xx, abort, network error or parse error throw `ContentFetchError { path, kind: 'status'|'timeout'|'network'|'schema', status? }`. Env is read with bracket access at call time (like `flags.ts`); missing `API_BASE_URL` with the flag on throws (fallback shown, logged once).
ETag memo: module-level `Map<TContentPath, { etag, body }>`, at most 5 entries, per pod. On `304` the stored body is returned; a `304` without a memo entry is a `status` error. This is the "ETag where sensible" part: it saves the API's body serialization and payload, not round trips.

### D-218-3 Cache and stale-on-error (ADR 0007)
`apps/web/src/lib/content/cached.ts` wraps each path in the Next 16 data cache with a 300 s lifetime (`'use cache'` + `cacheLife({ revalidate: CONTENT_REVALIDATE_SECONDS })` if the patched version supports runtime-configured values, else `unstable_cache(fn, [path, 'v1'], { revalidate })`; the implementer confirms the API in `node_modules/next/dist/docs/` and records the choice in the task commit). The cached function only returns parsed data or throws, so a failed revalidation keeps the previous entry. `loadSection(path, parse, builtIn)` in `load-section.ts` (outside the cache) returns `{ status: 'ok', data } | { status: 'unavailable' }`: flag off returns `builtIn` without any I/O; flag on calls the cached function, catches, records the fallback (span event + counter + one structured log line `content.fallback {section, kind}`) and returns `unavailable`. `CONTENT_REVALIDATE_SECONDS=0` in the ephemeral stack disables caching for tests.
`app/page.tsx` calls `await connection()` so the route is rendered per request and never prerendered at build (CI has no API); the cached section data keeps the per-request cost at a cache read (NFR-P3).

### D-218-4 Page composition and Suspense
Each API section has an async server wrapper in `apps/web/src/content/sections/<section>.tsx` (`HeroSection`, `TechStackSection`, `CareerSection`, `ProjectsSection`, `StorySectionGate`) that awaits its `loadSection` and passes plain props to the existing client component. `page.tsx` wraps each wrapper in `<Suspense fallback={<XSkeleton />}>`; all five start in parallel because sibling Suspense boundaries render concurrently. Skeletons keep the final dimensions (CLS 0). Components receive `content: TSectionResult<T>` and render either the data (same JSX and classes as today) or the unavailable state; GSAP hooks stay in the client components and run after data is present.

### D-218-5 Built-in content for flag off
Today's constants move unchanged into `apps/web/src/content/built-in/<section>.ts`, typed as the v1 API shapes (`satisfies IHeroV1`, ...). Flag off and flag on therefore go through the same component code path, which is what makes parity testable; the visual suite proves the API data equals the built-in data. UI-only mapping stays in the component (`TechIconKey` -> Lucide icon, `SkillLevel` -> label/badge, `CareerEntryType` -> icon). Hero portrait in built-in content stays the local `/hero-me.png` (no bucket dependency while dark).

### D-218-6 Retry without a client-side API
"Tentar novamente" is a client `RetryButton` that calls `router.refresh()` (re-renders the server components; the section retries through the server client) inside `startTransition`, and degrades to `<a href="/">` without JS. No public API, no CORS, no Server Action (SR-WEB-3). This refreshes the whole page tree, but only failed sections have no cache entry, so only they hit the API.

### D-218-7 Images
`next.config.ts` builds `images` from `ASSETS_BASE_URL` (build arg in `web-image.yml`, build fails if missing or not `https://`): one `remotePatterns` entry (SR-IMG-1), `dangerouslyAllowSVG: false`, `contentDispositionType: 'attachment'`, image CSP (SR-IMG-2), `maximumRedirects: 0` (SR-IMG-3), `qualities: [75]`, minimal `deviceSizes`/`imageSizes`, `formats: ['image/avif','image/webp']`, `minimumCacheTTL: 2592000`, `localPatterns` for `/hero-me.png` (SR-IMG-4). A unit test asserts `remotePatterns` deep-equals the single SR-IMG-1 entry (exact protocol, hostname, empty port, pathname, empty search). The web CSP `img-src 'self' data: blob:` stays valid because images are served from `/_next/image`. `HeroPortrait` and `ProjectImage` are client components with `onError` fallback. This is task EOB-256 (story EOB-211); if EOB-211 merges it first, EOB-256 is dropped from G1 here.

### D-218-8 Story section
`StorySectionGate` renders nothing unless `getFlags().storySection && getFlags().contentApi` and the result is `ok` with at least one passage; errors render nothing (no fallback card, design notes section 3). `StorySection` follows the motion spec (one timeline, one ScrollTrigger, created after PersonaWords, `ScrollTrigger.refresh()` on mount). Production seed has zero passages, so production is unaffected until EOB-236.

### D-218-9 Parity strategy
Owner decision 2026-11-29: the project media box changes to 16:9 (`aspect-video`), the one intentional visual change of this change. The ephemeral run gets a second phase: after the `ci`-seed E2E specs, the migrator is re-run with `SEED_PROFILE=production` (idempotent full replace), and `visual.spec.ts` compares `web` (flag on, API, `CONTENT_REVALIDATE_SECONDS=0`) with `web-baseline` (main image, flag off) at 360/768/1280/1920, with the project media area (the 16:9 box of each project card) masked; everything else must match. The `ci` phase covers API-driven values, fallback and story specs. A difference in the portrait is expected only if the bucket object is missing in the ephemeral run; the parity phase therefore masks nothing and requires the EOB-215 object (present: seeded key `profile/main.535651d8.webp`), else that test fails loudly.

### D-218-10 Telemetry
`@opentelemetry/api` (already pinned in `apps/api`) added to `apps/web`: span `content.fetch` per section (attributes `content.section`, `http.response.status_code`, `content.cache` hit|revalidated|stale, `error.type`; never body or URL host) and counter `portfolio_web_section_fallback_total{section}`. Without an SDK these are no-ops; the structured log line is the signal until EOB-346 adds the web SDK.

## Risks / Trade-offs

- Next 16 caching API details differ by patch version -> implementer confirms in local docs (D-218-3); the stale-on-error unit test (cached fn throws, previous value served) is the guard.
- Per-pod cache lost on restart (NFR-A4) -> accepted; fallbacks show until the API recovers.
- `router.refresh()` re-renders all sections -> cheap because healthy sections are cached.
- Suspense skeleton flashes on cache miss -> only the first request per 5 min per pod.
- ConfigMap `envFrom` changes do not restart pods -> the flag flip needs a rollout (checksum annotation or `kubectl rollout restart` through GitOps), listed in Release.

## Security (for the parallel Cybersec review)

SR-WEB-2 (no `dangerouslySetInnerHTML`; project links render only if `https://`, `rel="noopener noreferrer"`), SR-WEB-3 (no Server Actions, no rewrites), SR-WEB-4 (fixed paths, header allowlist), T-W7 (server-only, no `NEXT_PUBLIC_`), SR-IMG-1..6 (D-218-7), error logs carry path and kind only. Threat model unchanged.

## UI (Designer)

Source: `docs/design/ui-notes.md` sections 3 and 4. Intentional visual change (owner decision 2026-11-29): the project media area becomes `aspect-video` (16:9) instead of today's `h-48 sm:h-56`, as in ui-notes section 4. Production has no project images yet (only the portrait is uploaded), so the cards still show the gradient "Sem imagem" box; only that box's height follows the 16:9 ratio. Everything else on the page is unchanged. "Sem imagem" label raised to `text-neutral-400` only in the fallback state that production never shows today (no project has an image), so parity holds. Reviews: EOB-246 (fallback states), EOB-278 (Hero), EOB-282 (projects), EOB-285 (story motion).

## Data (DBA)

No data change. Parity depends on the production seed staying a transcription of the built-in content; any later seed edit is a content change, not a regression.

## Migration Plan (dark launch)

1. Merge the story PR, then the feature PR; web digest deployed with `FEATURE_CONTENT_API=false`: production smoke shows the identical site and the API receives no web traffic.
2. API digest with the DB (eob-221 migrator + eob-230 endpoints) live and checked; EOB-215 portrait object present in the bucket.
3. EOB-344 applied in oci-infra (infra gate): web to API path verified, `ASSETS_BASE_URL`/image cache `emptyDir`, optional web egress policy allows the API.
4. Flip `FEATURE_CONTENT_API` to `"true"` in `portfolio-flags` with a web rollout (production gate); production smokes EOB-287/288/289/290/291 and the EOB-273 production part.
5. Rollback: flag back to `"false"` plus rollout; no image rollback needed.

## Open Questions

None. Owner decisions 2026-11-29: 16:9 project media box (intentional change, excluded from parity); EOB-256 stays in this change (G1); hand-written `api-types` with drift test; `@opentelemetry/api` only in `apps/web`. Remaining Cybersec non-blocking items are carded in EOB-342.
