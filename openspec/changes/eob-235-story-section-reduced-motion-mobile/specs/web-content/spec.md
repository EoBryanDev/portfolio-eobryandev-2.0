## ADDED Requirements

### Requirement: The story section honours reduced motion
With `prefers-reduced-motion: reduce` the story section MUST render all passages as a static ordered list in `order`, with no pin, no scrub and no `data-motion` attribute, and every passage MUST be readable without scrolling inside a pinned container.

#### Scenario: Reduced motion shows a static list
- **GIVEN** the flag is on, the API serves three passages and the browser emulates `prefers-reduced-motion: reduce`
- **WHEN** a visitor loads `/`
- **THEN** `#story` has three `li` in order, no `.pin-spacer` wraps it and each passage has opacity 1

### Requirement: The story section works on mobile
At viewport widths up to 639 px the pinned section MUST use the small-viewport height, show a horizontal progress bar at the top and keep at most one previous passage in the trail, without horizontal page overflow.

#### Scenario: 390 px viewport
- **GIVEN** the flag is on and the viewport is 390x844
- **WHEN** the page is scrolled through the section
- **THEN** the progress bar spans the section width, `document.documentElement.scrollWidth` does not exceed 390 and the counter advances from 01 to the last passage

### Requirement: The story section is accessible
The section MUST expose a heading, an ordered list in DOM order, hide the counter and progress bar from assistive technology, contain no focusable element and never trap focus or scroll.

#### Scenario: Axe scan
- **GIVEN** the flag is on
- **WHEN** axe (WCAG 2 A and AA) scans `#story` with and without reduced motion
- **THEN** it reports zero violations
