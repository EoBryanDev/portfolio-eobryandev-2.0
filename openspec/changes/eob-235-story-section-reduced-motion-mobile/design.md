## Decisions
- D-235-1 Reduced motion: `gsap.matchMedia('(prefers-reduced-motion: no-preference)')` already gates pin/scrub; the server renders the static `<ol>` so no-JS and reduced-motion get the same list. Test: `page.emulateMedia({reducedMotion:'reduce'})` -> no `data-motion`, no `.pin-spacer`, all passages visible and in order.
- D-235-2 Mobile: at <=639px the progress bar is horizontal (`scaleX`, top), the trail holds 1 passage and the section is `min-h-svh`. Test at 390x844: bar spans the width, section height equals the viewport, no horizontal overflow.
- D-235-3 Accessibility: `<ol>` in DOM order, hidden `h2`, counter and progress `aria-hidden`, no focusable element inside, no scroll trap. Test: axe (wcag2a/aa) has no violations in `#story` in both motion modes; Tab passes through the section without stopping inside.
- D-235-4 Designer reviews screenshots of both states (EOB-295); findings become cards, not rounds.
