# UI notes - Dynamic portfolio via API

Source for the UI section of each story's `design.md`. Reuses the existing design system (docs/designs/DESIGN.md, src/app/globals.css). No new palette, typography or UI library. Status: DRAFT, the pencil mockups are pending (see bottom).

## 1. Tokens reused
- Background `#121212` (`bg-background`), text `#FFFFFF`, accent `#318CE7` (`text-primary`), glass card `bg-white/3 border-white/10 backdrop-blur-md rounded-2xl`, spacing base 8pt, Lucide icons stroke 1.5.
- Secondary text: `text-neutral-400` (#A3A3A3, about 7.6:1 on #121212, passes AA). Do NOT use `neutral-500` (about 4.2:1) or `neutral-600` (about 2.4:1) for meaningful text; use them only for decorative marks.

## 2. Pinned story section (removed 2026-12-02)
The pinned story section (StorySection), its motion spec, reduced-motion list and accessibility notes were removed with the product decision of EOB-361. PersonaWords stays the only pinned scroll section; later numbering is unchanged.

## 3. Loading and graceful fallback (FR-1, FR-12)
Principle: a fallback is local to its section; never a full-page error. Static parts always render. Use SSR/streaming with Suspense so first paint is not blocked (R2).

### Loading (skeleton)
Skeleton blocks use `bg-white/5 rounded-md` with a slow pulse (`animate-pulse`, 1.5s; disabled under reduced motion) and keep the exact dimensions of the final content so there is no layout shift (CLS 0). Container: `aria-busy="true"`.
- Hero: location line skeleton `h-5 w-48` next to the green status dot (dot stays; if unavailable, dot turns `bg-neutral-500` no ping); role skeleton two lines `h-10 md:h-14 w-[8em]`; education skeleton `h-4 w-64` next to the MapPin icon.
- Tech Stack: three category cards (glass) with a `h-6 w-32` title and `h-4 w-48` subtitle, collapsed.
- Career: timeline line stays; 3 card skeletons alternating left/right (`h-40`), dots rendered as hollow accent rings.
- Projects: 4 cards, media area at the final aspect ratio, title `h-7 w-3/4`, 3 text lines, 3 tag pills.

### Unavailable state ("temporariamente indisponivel")
- Section-level (Tech Stack, Career, Projects): in place of the grid, one centered glass card, max-w-md, p-8: Lucide `CloudOff` 24px `text-neutral-400`, heading `text-base font-semibold text-white` "Conteudo temporariamente indisponivel", body `text-sm text-neutral-400` "Nao foi possivel carregar esta secao agora. Tente novamente em instantes.", and a text button "Tentar novamente" `text-primary text-sm font-semibold` with visible focus ring `focus-visible:ring-2 ring-primary` that re-fetches that section only (progressive enhancement: a plain reload link if no JS). Section heading/intro stay. `role="status"` (polite), not `alert`.
- Hero inline: each field replaced by `text-sm text-neutral-400` "Indisponivel no momento" (italic not needed) preserving the row and icon at `opacity 0.6`; name, portrait, marquee unaffected. One shared retry is not shown in the Hero (discreet); the other sections' retry suffices. Role field fallback keeps the title block height with a single line "Informacao indisponivel".
- Recovery: successful retry cross-fades (opacity 200ms) into data, then `ScrollTrigger.refresh()`.

## 4. Project images from the bucket (FR-7)
- Ratio: media area fixed 16:9 (`aspect-video`) replacing today's `h-48 sm:h-56`; `object-cover`, `sizes="(max-width: 768px) 100vw, 50vw"`. Recommend uploads of 1600x900 webp/avif (DESIGN.md section 5); lazy-loaded (`priority` only for the Hero portrait).
- Loading: container keeps the gradient `from-white/5 to-transparent`, plus a blurred placeholder (`placeholder="blur"` with a tiny base64 `blurDataURL` stored with the record, or an accent-tinted `bg-white/5` pulse if absent); fade-in 300ms (opacity 0 to 1, `scale 1.02 to 1`) on `onLoad`, none under reduced motion.
- Missing URL or load error (`onError`): swap to the existing fallback, i.e. the gradient box with a centered Lucide `ImageOff` (24px, `text-white/40`) and the label "Sem imagem" at `text-neutral-400` (today's `text-white/20` fails AA: raise it). Layout is identical (same 16:9 box) so nothing shifts.
- `alt`: project title when the image is informative; `alt=""` for the fallback. Next `images.remotePatterns` must allow the bucket host (note for Frontend/Architect).
- Hero portrait: same rules; if missing/error, hide the image (layout stays, grayscale and translate classes unchanged) with no broken-image icon; `alt` stays "Mauricio Bryan".

## 5. Breakpoints and general a11y
- Tailwind defaults: base < 640 (mobile), sm 640, md 768, lg 1024, xl 1280. Verify at 360, 768, 1280, 1920.
- Touch targets >= 44x44px (retry button: `min-h-11 px-4`). Visible focus ring on all interactive elements.
- Skeleton and fallback never change section heights abruptly; use `min-height` equal to the loaded estimate.
- Existing animations (reveal, expand) keep behaving; under reduced motion disable pin/scrub, pulse and fade-ins.

## 6. Mockups
Saved in the open pencil document eobryandev.pen (local pencil app document, outside the repo). New frames only, prefix `dynamic-portfolio/`: fallback-states, project-image-states. The story-* frames were deleted on 2026-12-02 (EOB-361).
