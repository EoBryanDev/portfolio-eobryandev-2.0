# Design review EOB-246 / EOB-278 / EOB-282 / EOB-285 (one pass)

Stack: ephemeral compose (web + api PR images, `ci` seed), Playwright Chromium at 360, 768, 1280, 1920 (height 900). API stopped for the fallback pass. Screenshots are kept out of git (local scratchpad). Mockups (pencil) unavailable; reviewed against `docs/design/ui-notes.md`.

## Blocking
- B1 (EOB-285, story section, all viewports): passages are stacked on top of each other at the same position. In the resting state the trail passages (opacity 0.25) sit directly behind the current passage and their text overlaps it (e.g. 1280 at 02/03 and 360 at 03/03), which reads as garbled text. The spec asks for previous passages stacked ABOVE the current one (reading trail, y offset, max 2 desktop / 1 mobile). Needs per-passage offset or only one passage visible at a time.

## Non-blocking
- N1 (EOB-246): fallback cards collapse sections to about 600px (Tech Stack 595, Career 611, Projects 619 at 768+) versus 1060 to 2468 loaded; ui-notes section 5 asks for min-height equal to the loaded estimate. No CLS since the fallback is rendered server side, but the page jumps on retry.
- N2 (EOB-246): "Ver Arquivo Completo" link stays visible next to the Projects unavailable card. Acceptable (external link), could be hidden for consistency.
- N3 (EOB-246/278): Hero fallback at 360 shows an orphan "#" above "Cargo indisponivel no momento"; the status dot turns grey as spec'd. Portrait is hidden without a broken icon, layout holds. Passed otherwise. Three `role=status` regions in Hero plus three sections: polite, may be chatty for screen readers; consider one.
- N4 (EOB-246): skeleton (`aria-busy`) states could not be captured: the web streams after the API answers or times out (1500ms) so no stable skeleton frame exists; aria-busy count is 0 after load. Not verified visually.
- N5 (EOB-282): the `ci` seed has no project image URLs, so only the "Sem imagem" state was seen: box is 16:9 at all widths (310x174, 342x192, 534x300, 534x300), identical layout, label colour rgb(163,163,163) passes AA, ImageOff icon present. The with-image state (blur, fade-in, onError swap) is NOT verified on this stack; needs a seed or fixture with an image URL.
- N6 (EOB-285): story section height is 997px at a 900px viewport (about 97px taller than 100svh), so the pin releases with the section top at -97px. Harmless, but the spec says 100svh. Pin length is 3 x 80% = 2160px (3157 spacer), no gap before Tech Stack (top 996 at release, then flows). Spacing against the taller project cards: no interaction, since projects are below the last pin and the media box is fixed 16:9 so image load causes no height change for `ScrollTrigger.refresh()`.
- N7 (EOB-278): Hero with data passed at all four viewports (portrait, location, role, education render, no overflow-x). Positive: all retry buttons are 159x44 (meets 44px target); no horizontal overflow in any state.

Totals: 1 blocking, 6 non-blocking (N1 to N6; N7 is a pass note).
