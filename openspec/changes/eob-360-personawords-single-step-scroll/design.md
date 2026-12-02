## Decisions

- D-360-1 (recommended) ScrollTrigger snap to labels on the existing pinned timeline. Alternative considered: GSAP `Observer` intercepting wheel/touch/keys and driving a timed timeline per step (exact one-gesture-one-word, but it hijacks scroll, needs its own keyboard and touch handling, and risks trapping focus). Rejected for accessibility and complexity; revisit only if QA finds that snap lets two words advance on a strong fling (`directional` plus `snap.inertia: false` mitigates this).
- D-360-2 The timeline keeps one label per word at the point where that word is fully visible; each word's in and out tweens are 1 unit with a short hold, so a snap always ends on a readable word.
- D-360-3 Pin length `words * 60%` instead of `words * 100%` to cut the dead scrolling; tuned in QA on mobile and desktop.
- D-360-4 Reduced motion: `gsap.matchMedia` branch, static `<ul>` server-rendered, no pin.
- D-360-5 Design review against the existing PersonaWords frames; no new mockup needed.
