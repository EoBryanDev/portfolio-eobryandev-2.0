# hero-3d Specification

## Purpose
Describes the hero section as built and live. The capability name `hero-3d` is historical: the owner decided on 2026-12-02 that no 3D scene is needed, so the original Three.js/Spline requirement was dropped.

## Requirements
### Requirement: Hero renders a portrait over an interactive particle background
The system SHALL display the owner's portrait (or a static fallback when the image is null) over a canvas particle background that reacts to the pointer.

#### Scenario: Hero loads
- **WHEN** the user lands on the homepage
- **THEN** the hero shows the portrait, the headline and the particle background, and no 3D scene is requested

#### Scenario: Portrait image missing
- **WHEN** the content has no portrait image
- **THEN** a static placeholder is shown and the layout does not shift

### Requirement: Hero animations using GSAP
The system SHALL animate hero content (including the marquee) with GSAP.

#### Scenario: Page load animations
- **WHEN** the hero section becomes visible
- **THEN** the elements animate smoothly into their positions
