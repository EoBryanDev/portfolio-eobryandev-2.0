# 0009 - Image delivery: Next.js image optimizer behind Cloudflare

- Status: accepted (user decision 2026-11-28), conditional on SEC-001 being fixed first and on SR-IMG-0..6
- Date: 2026-11-28

## Context
The DB stores absolute bucket URLs (ADR 0003). The hero portrait is LCP-critical (3.8 MB PNG today, `next/image` with `priority`). The site host is Cloudflare-proxied; OCI Object Storage URLs are not, and OCI has no native custom-domain support. The deployed `next@16.2.6` has critical RCE and SSRF advisories in the Image Optimization API (SEC-001).

## Decision
Browsers request `/_next/image?...` on `eobryandev.synit.top`. The web pod fetches from the bucket, resizes, serves AVIF/WebP with long cache headers, and Cloudflare caches the result at the edge.

Hardening (all mandatory, verified by tests SR-IMG-6):
- **SR-IMG-0** Prerequisite: the SEC-001 hotfix ships first (patched `next` at 16.4.1 or later at scan time, `sharp` at 0.35.5 or later, `postcss` at 8.5.18 or later). The `@img/sharp-linux-arm64` binary must be present in the standalone image (`sharp` is in `ignoredBuiltDependencies` today).
- **SR-IMG-1** `images.remotePatterns` has exactly one entry: `https`, hostname `objectstorage.<region>.oraclecloud.com`, `pathname: /n/<namespace>/b/<bucket>/o/<prefix>/**` (live: bucket `eobryandev`, prefix `portfolio-eobryandev-2.0/`, see ADR 0003 amendment), `search: ''`, derived from build arg `ASSETS_BASE_URL`. The build fails if the arg is missing or not `https://`. No `domains`, no wildcards.
- **SR-IMG-2** `dangerouslyAllowSVG: false`, `contentDispositionType: 'attachment'`, `contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;"`.
- **SR-IMG-3** `maximumRedirects: 0`.
- **SR-IMG-4** `qualities: [75]`, `deviceSizes` / `imageSizes` reduced to the 5-6 sizes the layout uses, `formats: ['image/avif', 'image/webp']`, `minimumCacheTTL` of 2592000 or more, `localPatterns` limited to the bundled fallback.
- **SR-IMG-5** The optimizer cache `.next/cache/images` lives on an `emptyDir` with `sizeLimit: 256Mi`, compatible with `readOnlyRootFilesystem`; the pod has an ephemeral-storage limit.
- **SR-IMG-6** Tests: a foreign host, `169.254.169.254`, or an unlisted `w`/`q` returns 400; a bucket image returns 200 with an AVIF/WebP type and a long `Cache-Control`.
- Edge protection: one Cloudflare rate-limiting rule on `/_next/image*` (SR-RL-1, within the free plan's allowance) plus a Traefik `InFlightReq` middleware (SR-RL-2). Their effectiveness depends on SEC-003 (ADR 0011).

## Alternatives rejected
- Direct bucket URLs (`unoptimized`): no resizing, no CDN, and one Object Storage request per visitor per image against the shared 50k/month Always Free request quota.
- Cloudflare asset subdomain with a Host rewrite: more DNS/rule configuration, no resizing.

## Consequences
- Fallbacks: `portrait: null` uses the bundled `/hero-me.png`; project `image: null` uses the existing "Sem Imagem" placeholder; a load error hides the image without layout shift (FR-7).
- The bucket namespace appears in `/_next/image?url=` (non-secret).
- Always Free: optimizer CPU/memory fits in the web pod limits (NFR-C3). Bucket GETs are bounded by the size/quality set (about 100 per pod restart). Cloudflare edge caching keeps image bytes off the 10 Mbps free LB (NFR-F5).

## Amendment 2026-11-29 (story EOB-221, D-221-6)
SR-IMG-1 `remotePatterns.pathname` is `/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/**` (bucket `eobryandev`, project prefix; ADR 0003 amendment). Applied by EOB-256.
