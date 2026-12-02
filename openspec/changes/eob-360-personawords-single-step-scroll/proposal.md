## Why

The owner asked for pin and scroll on PersonaWords with one fade in and out per word, moving on to the next word after one scroll. Today the section is pinned for `words * 100%` of the viewport with `scrub: 1` and a 2.5-unit timeline per word, so the visitor must scroll the wheel many times to get through a single word and can stop half-way through a fade. The pinned story section (EOB-361) was a misreading of this request and is being removed.

## What Changes

- `PersonaWords.tsx`: each word is one step. A single scroll gesture (wheel tick, swipe, key press) plays the current word out and the next word in, once, then rests on the next word. After the last word one more scroll releases the pin; scrolling up goes back one word.
- Implementation (D-360-1): keep native scrolling and the existing pin, but add ScrollTrigger `snap` to the word boundaries (`snapTo: 'labels'`, `directional: true`, short `duration`, `delay` small, `ease: power2.inOut`) and shorten the pin to `words * 60%` of the viewport. One gesture therefore always lands on the neighbouring word; nothing rests mid-fade. No scroll hijacking, so keyboard, touch and assistive technology keep working.
- Under `prefers-reduced-motion` the words render as a static list without pin or animation.
- Unchanged: `ParticleBackground`, the theme-color final dot, the words and their emoji, the section's visual design.
