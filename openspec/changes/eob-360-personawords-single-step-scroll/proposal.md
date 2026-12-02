## Why

The owner asked for pin and scroll on PersonaWords with one fade in and out per word, moving on to the next word after one scroll. Today the section is pinned for `words * 100%` of the viewport with `scrub: 1` and a 2.5-unit timeline per word, so the visitor must scroll the wheel many times to get through a single word and can stop half-way through a fade. The pinned story section (EOB-361) was a misreading of this request and is being removed.

## What Changes

- `PersonaWords.tsx`: each word is one step. A single scroll gesture (wheel tick, swipe, key press) plays the current word out and the next word in, once, then rests on the next word. After the last word one more scroll releases the pin; scrolling up goes back one word.
- Implementation (D-360-1, Observer approach; the label snap was tried and superseded after QA measured 1 to 2 words per wheel gesture and no touch advance): ScrollTrigger pins the section for a fixed 100px (no scrub) and a GSAP `Observer` handles wheel, touch swipe (threshold 40px) and keys (ArrowDown/ArrowUp/PageDown/PageUp/Space, Shift+Space back). One gesture runs one timed out-then-in tween (~0.6s) and input is ignored while it runs, so a fling never skips a word. At the first/last word a gesture in the exiting direction hands native scroll back. The Observer is enabled only while the section is pinned in range, so nothing is intercepted elsewhere on the page and there is no focus trap.
- Under `prefers-reduced-motion` the words render as a static list without pin or animation.
- Unchanged: `ParticleBackground`, the theme-color final dot, the words and their emoji, the section's visual design.
