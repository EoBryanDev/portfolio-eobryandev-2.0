## 1. Frontend

- [x] NEW-1 `apps/web/src/components/PersonaWords.tsx`: ScrollTrigger pin (fixed length, no scrub) plus GSAP Observer stepping one word per gesture (wheel, swipe, keys), Observer enabled only inside the pinned range, `matchMedia` reduced-motion static list per D-360-4; update `PersonaWords.spec.tsx` (pin/Observer config, leave-range disable, reduced-motion render, all words present in the DOM); update `docs/designs/ANIMATION_GUIDE.md` PersonaWords section

## 2. Verification

- [x] NEW-2 (qa) Playwright: one wheel gesture advances exactly one word on desktop and mobile emulation, last gesture releases the pin, reverse works, reduced-motion shows the static list, no layout shift; visual regression unchanged outside the section; production smoke after promotion
- [x] NEW-3 (designer) Motion review of the single-step behavior against the PersonaWords frames
