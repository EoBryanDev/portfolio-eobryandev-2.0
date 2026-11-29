# Scope - Dynamic portfolio via API

Epic: [EPIC] Portfolio Profissional (Linear P-EOB-5). Status: revised for scope gate (user decisions applied).

## 1. Problem
The portfolio is a static Next.js landing page. All content (location, role, education, tech stack, career, projects, images) is hardcoded in components, so any content change needs a code change and a redeploy. There is no backend, no database, and no managed place for images.

## 2. Goals
- G1. Content shown on the site is loaded from an API backed by a database, not hardcoded.
- G2. Add a new pinned scroll-storytelling section whose passages come from the API.
- G3. Static images are served from the owner's object storage; the database stores their URL.
- G4. Visitors see the same look and behavior as today (same design, pt-BR copy), now data-driven.
- G5. Content is loaded from seed data (no manual database edits needed to reproduce a full site).

## 3. Non-goals
- No admin area, no CRUD UI, no authentication for editing.
- No write endpoints exposed publicly (read-only public surface).
- No redesign of existing sections; no change to the visual theme.
- No i18n: copy stays pt-BR only.
- No change to footer/social links or header behavior (not part of this request; see open questions).
- No analytics, comments, blog, or contact form.

## 4. Users
- Visitor (recruiter, client, peer): reads the portfolio; wants a fast, complete, correct page.
- Owner (site owner): wants content to live in data rather than code. In this epic the owner updates content only through seed data, not through a UI.

## 5. Constraints (already decided, not reopened)
- Repo becomes a Turborepo monorepo: apps/web (existing Next.js) + apps/api (new NestJS).
- Backend is NestJS with Postgres; database `eobryandev-portifolio` and its role are already reserved in the cluster.
- Images live in a NEW public OCI Object Storage bucket created via Terraform in the infra repo (apply requires the infra gate).
- Git and delivery conventions follow the delivery system.
- UI copy stays pt-BR.

## 6. Functional requirements and acceptance criteria

### FR-1 Hero data from API
The Hero shows location, role/function and an education summary from the API. The education summary and the career timeline entries of type education come from one single data source (see FR-5). Name, portrait and layout remain as today.
- Given the API has location, role and education, When a visitor opens the home page, Then the Hero displays those three values as returned by the API.
- Given the API values are changed in the data, When the page is reloaded, Then the Hero shows the new values with no code change.
- Given the API is unreachable, When the page is opened, Then the page still loads and the Hero shows a discreet unavailability message instead of a crash (see FR-12).

### FR-2 Pinned story section (new)
A new section sits right after the existing GSAP pinned section (PersonaWords) and before Tech Stack. It is pinned while the visitor scrolls through ONE single linear scrubbed scroll that reveals each text passage in sequence. No snapping.
- Given the home page is rendered, When the sections are listed in page order, Then the new pinned section appears immediately after PersonaWords and before Tech Stack.
- Given the section reaches the top of the viewport, When the visitor scrolls, Then the section stays pinned until all passages have been shown.
- Given the section is pinned, When the visitor scrolls forward, Then passages appear one after another in the order set by the API, driven by scroll position (scrubbed).
- Given the visitor scrolls back, When the scroll moves up, Then the animation reverses smoothly.
- Given the visitor stops mid-scroll, When no input occurs, Then the scroll does not snap to a passage boundary.
- Given the API returns N passages, When the section renders, Then the scroll length adapts to N and the section has exactly one scroll trigger sequence.
- Given the API returns zero passages, When the page renders, Then the section is not rendered and does not leave an empty pinned gap.

### FR-2a Reduced motion and mobile
- Given the visitor prefers reduced motion, When the story section renders, Then passages are shown as a static list in order, with no pin or scrub.
- Given a mobile viewport, When the visitor scrolls the story section, Then the same pinned scrubbed behavior as desktop applies.

### FR-3 Story passage content from API
Passage texts (and their order) come from the API.
- Given the API has passages with an order value, When the section renders, Then texts appear in ascending order.
- Given a passage text is edited in the data, When the page is reloaded, Then the new text is shown.

### FR-4 Tech stack from API
The tech stack section (categories, skills, level) comes from the API, keeping today's grouping and expand/collapse behavior.
- Given the API returns categories with skills, When the visitor opens the section, Then each category and its skills render with name and level.
- Given a category is clicked, When it is collapsed, Then it expands (and vice versa), as today.

### FR-5 Career (trajetoria) from API
The professional career/timeline comes from the API, keeping today's vertical timeline presentation with work and education entries mixed, as today. Education entries are the same data that feeds the Hero education summary (no duplicated data).
- Given the API returns career entries, When the visitor opens the section, Then entries appear in the defined order with title, organization, period and description.
- Given an entry is added in the data, When the page reloads, Then it appears without code changes.
- Given an education entry is changed in the data, When the page reloads, Then both the Hero education summary and the career timeline show the change.

### FR-6 Projects from API
The project showcase comes from the API, keeping title, description, tags, GitHub/live links and featured flag.
- Given the API returns projects, When the visitor opens the section, Then each project is rendered with its fields.
- Given a project has no GitHub or live URL, When rendered, Then the missing link is not shown.
- Given a project is flagged featured, When rendered, Then it gets the featured treatment as today.

### FR-7 Images from object storage
Static images (hero portrait, project images) load from the public bucket; the DB stores each image URL.
- Given a record has an image URL, When the page renders, Then the image is fetched from the bucket URL stored in the database.
- Given a record has no image URL, When rendered, Then the page shows no broken image (omits it or uses the existing fallback).
- Given the image URL is invalid, When the browser fails to load it, Then layout does not break.

### FR-8 Read-only public API
The public API only exposes read operations for the content above.
- Given any public client, When it sends POST/PUT/PATCH/DELETE to content endpoints, Then the request is rejected (not available).
- Given a public client, When it requests content endpoints with GET, Then it receives the content as JSON.

### FR-9 Seeded data
The database is populated from seed data that reproduces today's content plus the new passages.
- Given an empty database, When the seed runs, Then all FR-1 to FR-7 content exists and the site renders equivalent to today (plus the new section).
- Given the seed runs twice, When it finishes, Then no duplicate records exist (idempotent).

### FR-10 Monorepo and unchanged experience
- Given the monorepo is in place, When web and api are built and tested, Then both succeed from the repo root.
- Given the migration is done, When a visitor compares the site with the previous static version, Then existing sections look and behave the same (except the new section and data-driven values).

### FR-12 Graceful fallback when data is unavailable
- Given the API is unreachable or returns an error, When the page is opened, Then the page loads and static parts (header, footer, PersonaWords, layout) still render.
- Given the data of one section is unavailable, When that section renders, Then it shows a discreet unavailability message and the other sections are unaffected.
- Given the API recovers, When the page is reloaded, Then the sections show their data normally.

### FR-11 Image bucket provisioning
- Given the Terraform change is approved and applied (infra gate), When an image object is uploaded, Then it is publicly readable via its URL.
- Given images are in the bucket, When the seed runs, Then DB records reference those URLs.

## 7. Candidate FEATURE list (for granularity check, not created in Linear yet)
1. [FEATURE] Monorepo foundation (Turborepo, apps/web + apps/api)
2. [FEATURE] API and database foundation (NestJS, Postgres, read-only endpoints, seed)
3. [FEATURE] Image bucket in OCI via Terraform (infra repo)
4. [FEATURE] Hero data from API
5. [FEATURE] Tech stack from API
6. [FEATURE] Career timeline from API
7. [FEATURE] Projects from API (with bucket images)
8. [FEATURE] Pinned scroll story section (new, texts from API)
9. [FEATURE] Deploy and environment wiring (API deploy, web-to-API config)

## 8. Assumptions
- A1. Only the owner's content is stored: a single profile, no multi-user model.
- A2. Content volume is small (tens of records); no pagination needed.
- A4. The existing content in components is the seed source of truth.
- A5. Hero portrait and project images (today in /public or external) will be uploaded to the bucket by the owner or via a one-off step.
- A6. Content changes after launch happen through seed/migration updates and a redeploy of the data, acceptable until an admin exists.
- A7. (decided) The new section goes right after PersonaWords, before Tech Stack.
- A8. Reduced-motion visitors get a static ordered list instead of the pinned scrub.
- A9. Mobile uses the same pinned scrub as desktop.
- A10. Footer social links and the hero name/marquee stay static for now (not from the API).
- A11. PersonaWords content stays static.
- A12. Acceptance of the epic is in production.

## 9. Risks
- R1. API/DB downtime makes the site empty; a data-driven landing page is less resilient than a static one. (Mitigation: FR-12 graceful fallback; mechanism by Architect.)
- R2. Slower first paint than static HTML; hurts the visual impression and SEO.
- R3. Scrubbed pinned section behaves badly on mobile or with reduced-motion users.
- R4. Infra apply is gated; the images feature is blocked until the infra gate is approved.
- R5. Monorepo migration disrupts existing tests, CI and Docker build.
- R6. Public bucket exposes everything uploaded to it; only intended public assets may go there.
- R7. Existing GSAP section and the new one could conflict visually or in scroll behavior.

## 10. Open questions (functional)
- OQ-2 (open, blocks seeding). What are the passage texts of the new story section and how many? The user must supply them before the seed is finalized. Until then, placeholder texts may be used in development only.

### Closed
- OQ-1: placement is right after PersonaWords, before Tech Stack (user decision; A7).
- OQ-3: API down means graceful fallback: page loads, each affected section shows a discreet unavailability message; mechanism left to the Architect (FR-12).
- OQ-4/5: one data source feeds both the Hero education summary and the career timeline; work and education stay mixed as today (FR-1, FR-5).
- OQ-6 to OQ-10: resolved by defaults recorded as assumptions A8 to A12 (reduced-motion static list, mobile same scrub, footer and name static, PersonaWords static, acceptance in production).
