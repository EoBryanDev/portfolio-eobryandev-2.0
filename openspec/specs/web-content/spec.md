# web-content Specification

## Purpose
TBD - created by archiving change eob-218-web-reads-api. Update Purpose after archive.
## Requirements
### Requirement: The flag decides between built-in content and the API
The home page SHALL read `FEATURE_CONTENT_API` at runtime through `getFlags()`. With the flag off it MUST render the built-in content (the constants transcribed today, typed as the v1 API shapes) and MUST NOT send any request to the API. With the flag on every API-backed section (Hero facts, Tech Stack, Career, Projects, Story) MUST be rendered from the API. Header, Footer and PersonaWords MUST never depend on the API.

#### Scenario: Flag off makes no API call
- **GIVEN** `FEATURE_CONTENT_API` is unset or `false` and `API_BASE_URL` points to an address that records requests
- **WHEN** a visitor loads `/`
- **THEN** the page renders the built-in content with status `200`
- **AND** the recorder has received no request

#### Scenario: Flag on reads every section from the API
- **GIVEN** `FEATURE_CONTENT_API=true` and the API serves the `ci` seed
- **WHEN** a visitor loads `/`
- **THEN** each API-backed section shows the values of the `ci` seed, not the built-in values

### Requirement: Content is fetched server-side through a fixed, server-only client
Content SHALL be fetched only on the server by a module that imports `server-only`. The client MUST build URLs only from `API_BASE_URL` plus the five fixed paths `/hero`, `/career`, `/tech-stack`, `/projects`, `/story-passages`, MUST send `X-API-Version: 1` and `Accept: application/json`, MUST forward no incoming header except `traceparent`, MUST abort each call after `API_TIMEOUT_MS` (default 1500 ms) without retry, and MUST reject a body that is not valid against the matching `docs/api/openapi.yaml` schema. `API_BASE_URL` MUST NOT appear in any client bundle.

#### Scenario: Request shape
- **GIVEN** the flag is on
- **WHEN** the page renders the Career section
- **THEN** the API receives exactly `GET /career` with `X-API-Version: 1` and no cookie, authorization or forwarded host header

#### Scenario: Slow API hits the timeout
- **GIVEN** the API answers `/projects` after 5 s
- **WHEN** a visitor loads `/` with no cached Projects content
- **THEN** the page answers `200` within 2.0 s and the Projects section shows the unavailable state

#### Scenario: Schema mismatch is an error
- **GIVEN** the API answers `/tech-stack` with a body missing `categories`
- **WHEN** the section is fetched
- **THEN** the fetch is treated as failed and the body is not rendered

#### Scenario: Internal URL not shipped to the browser
- **GIVEN** a production build
- **WHEN** the `.next/static` output is searched for the `API_BASE_URL` value and for `portfolio-api`
- **THEN** no match is found

### Requirement: Section content is cached and served stale on error
Each section response SHALL be cached on the web server for `CONTENT_REVALIDATE_SECONDS` (default 300). A failed revalidation (non-2xx, timeout, network error, schema mismatch) MUST keep serving the last good content of that section. The fallback MUST be chosen outside the cached scope so that it is never cached. The client SHOULD send `If-None-Match` with the last ETag it received for the path and reuse the stored body on `304`. The home route MUST NOT be prerendered at build time.

#### Scenario: API outage after a good render
- **GIVEN** the Career section rendered successfully once since the pod started
- **WHEN** the API is stopped and the cache window has expired
- **THEN** the page still shows the last good Career content

#### Scenario: Conditional revalidation
- **GIVEN** a cached `/hero` body with ETag `"abc"`
- **WHEN** the cache window expires and the API answers `304` to `If-None-Match: "abc"`
- **THEN** the stored body is rendered and no schema error is raised

#### Scenario: Build without an API
- **GIVEN** CI builds the web image with no API reachable
- **WHEN** `next build` runs
- **THEN** the build succeeds and no fallback HTML is baked into the output

### Requirement: A failing section shows a friendly pt-BR message and the rest of the page renders
When a section has no cached content and its fetch fails, that section SHALL render the unavailable state from the design notes: for Tech Stack, Career and Projects a glass card with the heading "Conteúdo temporariamente indisponível", the body "Não foi possível carregar esta seção agora. Tente novamente em instantes.", a "Tentar novamente" control, `role="status"`; the section heading stays. For the Hero each missing field MUST be replaced inline by "Indisponível no momento" (role: "Informação indisponível") while name, portrait slot and marquee stay. The page MUST answer `200` and every other section MUST render normally. Each fallback MUST increment `portfolio_web_section_fallback_total{section}`.

#### Scenario: One section down
- **GIVEN** the API answers `503` with `Retry-After` for `/projects` only and nothing is cached
- **WHEN** a visitor loads `/`
- **THEN** the response status is `200`
- **AND** the Projects section shows "Conteúdo temporariamente indisponível" under its heading
- **AND** Hero, Tech Stack and Career show their content

#### Scenario: API fully down
- **GIVEN** the API container is stopped and the web pod has just started
- **WHEN** a visitor loads `/`
- **THEN** the response status is `200` within 2.0 s
- **AND** Header, PersonaWords and Footer render, the Hero shows inline unavailable fields, and Tech Stack, Career and Projects show the unavailable card
- **AND** the story section is not rendered

#### Scenario: Retry
- **GIVEN** a section shows the unavailable card and the API has recovered
- **WHEN** the visitor activates "Tentar novamente"
- **THEN** the page re-renders on the server and the section shows its content without a full browser navigation

### Requirement: Images come from the bucket through the hardened optimizer
The Hero portrait and project images SHALL be rendered with `next/image` from the URL in the API response, allowed only by the single `images.remotePatterns` entry derived from `ASSETS_BASE_URL` (SR-IMG-1..4). A `null` image or a load error MUST keep the layout: the Hero hides the portrait without a broken-image icon; a project shows the existing gradient box with `ImageOff` and "Sem imagem".

#### Scenario: Portrait from the bucket
- **GIVEN** the flag is on and `/hero` returns a portrait under `ASSETS_BASE_URL`
- **WHEN** the Hero renders
- **THEN** the image request goes through `/_next/image` and answers `200` with `image/avif` or `image/webp`

#### Scenario: Image outside the allowed host
- **WHEN** `/_next/image?url=https://example.com/x.png&w=640&q=75` is requested
- **THEN** the response status is `400`

#### Scenario: Broken project image
- **GIVEN** a project image URL that answers `404`
- **WHEN** the Projects section renders
- **THEN** the card shows the "Sem imagem" box with the same dimensions

#### Scenario: Project media box is 16:9
- **GIVEN** any project card, with or without an image
- **WHEN** the Projects section renders at 360, 768, 1280 and 1920 px
- **THEN** the media area has a 16:9 aspect ratio

#### Scenario: Image outside the bucket prefix in the API body
- **GIVEN** `/projects` returns an image whose `url` does not start with `ASSETS_BASE_URL`
- **WHEN** the response is parsed
- **THEN** that image is treated as `null` and the card shows the "Sem imagem" box

### Requirement: The story section renders only with passages and its flag
The story section SHALL render only when `FEATURE_STORY_SECTION` is on, the flag `FEATURE_CONTENT_API` is on, and `/story-passages` returns at least one passage, placed after PersonaWords. Zero passages, an error or a flag off MUST render nothing (no pin spacer, no gap). Passages MUST be rendered in API order with one GSAP timeline and one ScrollTrigger as in the design notes.

#### Scenario: Production seed has no passages
- **GIVEN** both flags are on and `/story-passages` returns `{"passages":[]}`
- **WHEN** a visitor loads `/`
- **THEN** no story section element exists and Tech Stack follows PersonaWords

#### Scenario: Passages in order
- **GIVEN** both flags are on and the `ci` seed passages
- **WHEN** a visitor scrolls through the section
- **THEN** the passages appear in `order` with one pinned scrub

### Requirement: The API-backed site looks identical to today
With the flag on and the API serving the production seed, the rendered home page SHALL be visually identical to the current site (flag off) at 360, 768, 1280 and 1920 px, within the tolerance of the existing visual regression suite, except the project media area, which MUST become 16:9 (the one intentional visual change). Production has no project images yet, so that area still shows the "Sem imagem" box.

#### Scenario: Parity against the baseline
- **GIVEN** the ephemeral stack with the API seeded with the `production` profile, `web` with the flag on and `web-baseline` with the flag off
- **WHEN** the visual suite compares each section at the four viewports
- **THEN** every comparison passes with only the project media area masked

### Requirement: Web types are aligned with the OpenAPI contract
`packages/api-types` SHALL export the v1 response types and runtime parsers for the five content schemas. A test MUST fail when a schema in `docs/api/openapi.yaml` adds, removes or renames a property, or changes `required`, without the same change in the package, and every parser MUST accept the contract fixtures that Ajv accepts and reject the mutated ones.

#### Scenario: Contract drift
- **GIVEN** a property is added to `CareerEntry` in `openapi.yaml` only
- **WHEN** the `api-types` tests run
- **THEN** the drift test fails naming `CareerEntry`

### Requirement: PersonaWords advances one word per scroll gesture
PersonaWords SHALL pin while its words are shown and MUST advance exactly one word per scroll gesture, fading the current word out and the next in once, and MUST come to rest on a fully visible word. After the last word one more gesture MUST release the pin. Under `prefers-reduced-motion` the words MUST render as a static list without pin or animation. It MUST NOT depend on the API.

#### Scenario: One gesture advances one word
- **GIVEN** PersonaWords is pinned on its first word
- **WHEN** the visitor performs one wheel gesture down
- **THEN** the second word is fully visible and the first is not

#### Scenario: Last word releases the pin
- **GIVEN** the last word is shown
- **WHEN** the visitor scrolls down once more
- **THEN** the page continues to the next section

#### Scenario: Reduced motion
- **GIVEN** `prefers-reduced-motion: reduce`
- **WHEN** the home page renders
- **THEN** all words are visible as a static list and the section is not pinned

