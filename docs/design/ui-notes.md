# UI notes - Dynamic portfolio via API

Source for the UI section of each story's `design.md`. Reuses the existing design system (docs/designs/DESIGN.md, src/app/globals.css). No new palette, typography or UI library. Status: DRAFT, the pencil mockups are pending (see bottom).

## 1. Tokens reused
- Background `#121212` (`bg-background`), text `#FFFFFF`, accent `#318CE7` (`text-primary`), glass card `bg-white/3 border-white/10 backdrop-blur-md rounded-2xl`, spacing base 8pt, Lucide icons stroke 1.5.
- Secondary text: `text-neutral-400` (#A3A3A3, about 7.6:1 on #121212, passes AA). Do NOT use `neutral-500` (about 4.2:1) or `neutral-600` (about 2.4:1) for meaningful text; use them only for decorative marks.

## 2. New pinned story section ("StorySection")
Placement: directly after PersonaWords, before Tech Stack. Visually distinct from PersonaWords so the two pins do not read as one: no particles, left-aligned reading column, smaller type, passage counter.

Layout (desktop >= 1024px): full-viewport (100svh) stage, content column max-w-3xl centered, passage in `text-3xl lg:text-5xl font-bold leading-tight tracking-tight`, current passage at full white, previous passages stay stacked above at `opacity 0.25` (reading trail, max 2 visible), a thin 2px accent progress line on the left (`bg-primary`, height scrubbed 0-100%), counter `03 / 07` in `text-sm text-neutral-400 font-mono`.
Tablet (640-1023px): same, `text-2xl md:text-4xl`, padding px-8.
Mobile (< 640px): same pinned scrub (FR-2a), `text-2xl`, px-6, progress line moves to a top 2px horizontal bar below the header, trail limited to 1 previous passage. Use `100svh` (not `vh`) to avoid address-bar jumps; `ScrollTrigger.config({ ignoreMobileResize: true })`.

### Motion spec (one linear scrub)
- ONE `gsap.timeline` with ONE ScrollTrigger: `trigger: section, start: 'top top', end: '+=' + N * 80 + '%', pin: true, scrub: 1, snap: none, invalidateOnRefresh: true`. `ease: 'none'` on the master timeline (linear mapping scroll to progress). No snapping (FR-2).
- Each passage owns an equal timeline slice of 1 unit: in 0.25 (opacity 0 to 1, y 24 to 0, `power2.out`), hold 0.5, out 0.25 (opacity 1 to 0.25 trail, y 0 to -24, `power2.in`). The last passage does not fade out; it holds until unpin.
- Entering: before pin, section is static, first passage hidden, counter `01 / N`, line at 0. Pin begins at top. Exiting: after last passage holds, unpin and the section scrolls away normally into Tech Stack (the last passage stays visible, no empty gap).
- Reverse is automatic via scrub. N = passages from the API; scroll length = N * 80% viewport; N = 0 renders nothing (no pin spacer); N = 1 still pins for 80%.
- Never animate layout properties; only opacity and transform. Update the progress line with `scaleY` / `scaleX`.
- Coexistence with PersonaWords (R7): both use their own ScrollTrigger; create StorySection triggers after PersonaWords so pin spacers are measured in order; `ScrollTrigger.refresh()` after data arrives (API content changes height). Pin spacer padding must not add gap between the two sections.

### Reduced motion (`prefers-reduced-motion: reduce`)
No pin, no scrub, no counter, no progress line. Passages rendered as a static ordered list (`<ol>`), each in a block with py-8, border-t `border-white/10`, same typography (text-2xl md:text-4xl), fully opaque. Section height is natural. Use `gsap.matchMedia()` to branch and render the list server-side so it also works without JS.

### Accessibility
- All passages are in the DOM at all times as an `<ol>` inside `<section aria-labelledby>` with a visually hidden `<h2>` ("Minha historia"); passages visually hidden by opacity stay readable by screen readers (do not use `display:none`/`aria-hidden`), so SR users get the full text without scrolling.
- Visual counter is `aria-hidden`. Contrast: white on #121212 (about 18:1); trail at opacity 0.25 is decorative (the text is duplicated as current).
- No keyboard trap: pin is scroll-driven, keyboard scroll (Space, PageDown, arrows) works. Focus is not moved.
- Text at 200% zoom and 320px width must not clip; use `min-h-svh` and allow the column to wrap.

## 3. Loading and graceful fallback (FR-1, FR-12)
Principle: a fallback is local to its section; never a full-page error. Static parts always render. Use SSR/streaming with Suspense so first paint is not blocked (R2).

### Loading (skeleton)
Skeleton blocks use `bg-white/5 rounded-md` with a slow pulse (`animate-pulse`, 1.5s; disabled under reduced motion) and keep the exact dimensions of the final content so there is no layout shift (CLS 0). Container: `aria-busy="true"`.
- Hero: location line skeleton `h-5 w-48` next to the green status dot (dot stays; if unavailable, dot turns `bg-neutral-500` no ping); role skeleton two lines `h-10 md:h-14 w-[8em]`; education skeleton `h-4 w-64` next to the MapPin icon.
- Tech Stack: three category cards (glass) with a `h-6 w-32` title and `h-4 w-48` subtitle, collapsed.
- Career: timeline line stays; 3 card skeletons alternating left/right (`h-40`), dots rendered as hollow accent rings.
- Projects: 4 cards, media area at the final aspect ratio, title `h-7 w-3/4`, 3 text lines, 3 tag pills.
- Story: nothing rendered until data resolves (no pin spacer is created while loading; the section mounts when N >= 1).

### Unavailable state ("temporariamente indisponivel")
- Section-level (Tech Stack, Career, Projects): in place of the grid, one centered glass card, max-w-md, p-8: Lucide `CloudOff` 24px `text-neutral-400`, heading `text-base font-semibold text-white` "Conteudo temporariamente indisponivel", body `text-sm text-neutral-400` "Nao foi possivel carregar esta secao agora. Tente novamente em instantes.", and a text button "Tentar novamente" `text-primary text-sm font-semibold` with visible focus ring `focus-visible:ring-2 ring-primary` that re-fetches that section only (progressive enhancement: a plain reload link if no JS). Section heading/intro stay. `role="status"` (polite), not `alert`.
- Hero inline: each field replaced by `text-sm text-neutral-400` "Indisponivel no momento" (italic not needed) preserving the row and icon at `opacity 0.6`; name, portrait, marquee unaffected. One shared retry is not shown in the Hero (discreet); the other sections' retry suffices. Role field fallback keeps the title block height with a single line "Informacao indisponivel".
- Story section: on error render nothing (same as zero passages; no gap).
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
Saved in the open pencil document eobryandev.pen (local pencil app document, outside the repo). New frames only, prefix `dynamic-portfolio/`: story-desktop-states, story-mobile-states, story-reduced-motion, fallback-states, project-image-states. Passage copy is placeholder (OQ-2 open).
