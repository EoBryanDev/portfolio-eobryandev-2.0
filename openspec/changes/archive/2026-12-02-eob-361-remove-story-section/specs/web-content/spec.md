## MODIFIED Requirements

### Requirement: The flag decides between built-in content and the API
The home page SHALL read `FEATURE_CONTENT_API` at runtime through `getFlags()`. With the flag off it MUST render the built-in content (the constants transcribed today, typed as the v1 API shapes) and MUST NOT send any request to the API. With the flag on every API-backed section (Hero facts, Tech Stack, Career, Projects) MUST be rendered from the API. Header, Footer and PersonaWords MUST never depend on the API.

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
Content SHALL be fetched only on the server by a module that imports `server-only`. The client MUST build URLs only from `API_BASE_URL` plus the four fixed paths `/hero`, `/career`, `/tech-stack`, `/projects`, MUST send `X-API-Version: 1` and `Accept: application/json`, MUST forward no incoming header except `traceparent`, MUST abort each call after `API_TIMEOUT_MS` (default 1500 ms) without retry, and MUST reject a body that is not valid against the matching `docs/api/openapi.yaml` schema. `API_BASE_URL` MUST NOT appear in any client bundle.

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

#### Scenario: Retry
- **GIVEN** a section shows the unavailable card and the API has recovered
- **WHEN** the visitor activates "Tentar novamente"
- **THEN** the page re-renders on the server and the section shows its content without a full browser navigation

## REMOVED Requirements

### Requirement: The story section renders only with passages and its flag
**Reason**: The story section was removed from the product (owner decision 2026-12-02).
**Migration**: None; the home page renders the same sections without it.
