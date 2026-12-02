# 0013 - Content Security Policy for apps/web

- Status: accepted (user decision 2026-11-28: `'unsafe-inline'` for scripts only, all other directives strict)
- Date: 2026-11-28

## Context
Next.js App Router emits inline bootstrap scripts. A nonce-based CSP would force dynamic rendering of every request and defeat the cached home route (ADR 0007, NFR-P3). The site has no user input, no cookies and no authentication, so the impact of XSS is limited to defacement (threat model D3).

## Decision
HTML responses carry, via `next.config.ts` `headers()`:
```
default-src 'self';
script-src 'self' 'unsafe-inline';
style-src 'self';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self';
object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none';
```
- It starts as `Content-Security-Policy-Report-Only`, validated in the ephemeral environment (ADR 0012) and then for a short period in production, and is then enforced.
- Note 2026-11-28: `upgrade-insecure-requests` was removed from the Report-Only value because browsers ignore it there and log a console error on every page load. It is part of the enforcing policy and is added back at the enforcement step.
- Other headers (SR-HDR-2): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `poweredByHeader: false`. HSTS is set at Cloudflare (SEC-013).
- The unused dependency `@splinetool/react-spline` (not imported anywhere in `src/`) is removed, so no Spline CSP exceptions are needed.

## Consequences
- `style-src 'self'` is strict, as decided. GSAP writes styles through the CSSOM (allowed under CSP), and no component uses React `style={{}}`. However, `next/image` renders a `style` attribute (`color:transparent`) on each `<img>`, which a strict `style-src` blocks. The effect is cosmetic: broken-image alt text may show. If report-only mode shows other style violations that change rendering, allowing `style-src-attr 'unsafe-inline'` is a new DECISION and is not assumed here.
- Note 2026-12-01 (owner asked to clear the production console warnings): added `style-src-attr 'unsafe-inline'` (inline style attributes cannot execute script), `https://static.cloudflareinsights.com` in `script-src` and `https://cloudflareinsights.com` in `connect-src` (Cloudflare Web Analytics beacon injected at the edge). The unused Geist Mono preload was disabled (`preload: false`). Owner to confirm at the enforcement step.
- No inline `<script>` from content: `dangerouslySetInnerHTML` is banned for API content (SR-WEB-2).
- Revisit (nonce-based CSP) when an admin area or any user input is introduced.
