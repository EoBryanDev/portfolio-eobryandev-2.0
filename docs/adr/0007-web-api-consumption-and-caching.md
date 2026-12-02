# 0007 - How apps/web consumes the API, caching and fallback

- Status: accepted (user decision 2026-11-28: server-side fetch, revalidate 300 s, keep last good data on error)
- Date: 2026-11-28

## Context
Every section today is a `'use client'` component with hardcoded constants; GSAP animations need client components. Goals: same look (G4), fast first paint and SEO (R2), per-section graceful fallback when the API is down (FR-12, R1). Next.js 16 App Router, standalone output, 1 replica, behind Cloudflare. AGENTS.md warns that Next 16 APIs differ from older versions, so implementers confirm the exact caching API (`fetch` `next.revalidate`, `'use cache'`/`cacheLife`, `connection()`) in `node_modules/next/dist/docs/` on the patched Next version (SEC-001 hotfix).

## Decision
`app/page.tsx` (Server Component) calls a server-only content client (`import 'server-only'`, base `API_BASE_URL`, cluster-internal) once per section, in parallel, and passes plain serializable props to the existing client components (GSAP logic unchanged).
- **Request:** fixed paths only (SR-WEB-4), header `X-API-Version: 1` sent explicitly (ADR 0010), `traceparent` propagated, no other incoming header forwarded.
- **Cache:** each section response is cached in the Next data cache for `CONTENT_REVALIDATE_SECONDS` (300).
- **Stale-on-error:** the cached fetch function THROWS on non-2xx, timeout (`API_TIMEOUT_MS` = 1500, no retry) or a schema mismatch. It never returns a fallback value, so the last good data keeps being served while revalidation fails. The fallback is chosen outside the cached scope; otherwise the fallback itself would be cached for 5 minutes.
- **Fallback:** a section with an error and no cached value renders a discreet pt-BR unavailability message (Designer copy); the other sections are unaffected. Header, footer and PersonaWords never depend on the API. (The story section and its zero-passages rule were removed 2026-12-02, EOB-361.)
- **Build:** the home route is not prerendered at build time (CI has no API, and a baked fallback would be served until the first revalidation). It renders on first request, then serves from cache.
- No HTML caching at Cloudflare in this epic (predictable freshness, no cache-poisoning surface, T-W8). No Server Actions and no rewrites (SR-WEB-3).

## Alternatives rejected
- Dynamic SSR on every request: every view reaches the shared DB (a DoS lever against pg-main, worse while SEC-003 is open); no stale data during outages.
- Client-side fetch: forces a public API with CORS and rate limiting; content missing from the HTML (SEO, R2); layout shift.

## Consequences
- Content changes appear within 5 minutes (NFR-F1). The acceptance criteria "when the page is reloaded" are verified after that window. QA ephemeral environments run with `CONTENT_REVALIDATE_SECONDS=0`.
- The cache is per pod and lost on restart (NFR-A4).
- Telemetry: `portfolio_web_section_fallback_total{section}` and a `content.fetch` span per section.
- Always Free: about 5 API calls per 5 minutes and no extra component; DB and CPU load are independent of traffic.
