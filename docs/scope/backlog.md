# Backlog - Dynamic portfolio via API

Epic: [EPIC] Portfolio Profissional (Linear P-EOB-5, team EOB). Scope: docs/scope/dynamic-portfolio-api.md. Architecture: docs/architecture/overview.md section 2.
Model: EPIC = the project; FEATURE = a module; STORY = a deliverable of value to the client (Given/When/Then); TASK = the development work to finish the story (labels backend, frontend, dba, devops, qa, platform, security, designer, hotfix). One STORY = one OpenSpec change = one story PR; each TASK = one item in that change's tasks.md and one task branch. All levels created together.
Status: re-breakdown created, waiting for the Linear breakdown gate. Production-only environment (ADR 0012): every story is validated by QA in the ephemeral CI environment before merge and by a production smoke test after promotion. Always Free applies to every infra task. Infra tasks target repo EoBryanDev/oci-infra and need the infra gate (plus the production deploy gate where noted).

Counts: 1 epic, 7 active features (+3 canceled), 14 stories, 82 tasks.

## Tree

Legend: (label) role; [infra] = oci-infra + infra gate; "<-" = blockedBy relations in Linear.

### [FEATURE] Security hotfix SEC-001 EOB-194 (outside the epic, no project, labels Feature + hotfix, urgent)
- [STORY] EOB-204 The site no longer exposes known critical vulnerabilities (runs FIRST, alone, own PR + production gate)
  - EOB-238 Upgrade next, eslint-config-next, sharp, postcss (frontend, hotfix)
  - EOB-240 Verify upgrade: audit, build, visual parity, sharp binary (qa, hotfix) <- 238
  - EOB-260 Hotfix PR, production gate, gitops-promote prod (devops, hotfix) <- 240
  - EOB-261 Production smoke and Cybersec closure of SEC-001 (qa, hotfix) <- 260

### EPIC P-EOB-5

#### [FEATURE] Reliable and secure site platform EOB-195
- [STORY] EOB-210 Visitor sees the same site after the platform migration (FR-10)
  - EOB-239 Move app to apps/web in Turborepo/pnpm workspace (frontend) <- 261 (hotfix in production)
    - EOB-239 also promotes docs/rules/versioning.proposed.md to docs/rules/versioning.md (delivery branch convention)
  - EOB-241 Remove unused @splinetool/react-spline (frontend) <- 239
  - EOB-242 Web Dockerfile + .dockerignore (devops) <- 239
  - EOB-212 CI pipeline, path filters, SCA/SAST/secret scan (devops) <- 239
  - EOB-213 Ephemeral validation workflow + delivery config (qa) <- 239, 242
  - EOB-216 Web health endpoints, flags, security headers (frontend) <- 239
  - EOB-243 E2E and visual regression of the migrated site (qa) <- 213, 216
  - EOB-219 web-deploy workflow (devops) <- 212, 242
  - EOB-222 Web manifests, flags ConfigMap, in-flight limit [infra] (platform) <- 216, 242
  - EOB-237 Production smoke test suite (qa) <- 222, 219
- [STORY] EOB-218 The site stays up and shows a friendly message when content is unavailable (FR-12)
  - EOB-244 packages/api-types (backend) <- 239
  - EOB-245 SectionUnavailable + skeletons (frontend) <- 239
  - EOB-246 Design review of fallback states (designer)
  - EOB-251 Server-only content client, cache, stale-on-error (frontend) <- 244, 216
  - EOB-262 Wire home page: parallel fetches, Suspense, flag (frontend) <- 251, 245
  - EOB-273 QA FR-12 with API stopped + production smoke (qa) <- 262, 213
- [STORY] EOB-214 Nobody can change site content through the public API (FR-8)
  - EOB-247 NestJS skeleton: 405 guard, versioning, problem filter, liveness, OTel (backend) <- 239
  - EOB-252 API Dockerfile runtime target (devops) <- 247
  - EOB-253 405/versioning/problem integration tests (qa) <- 247
  - EOB-263 Add API to ephemeral compose + contract checks (qa) <- 252, 213
  - EOB-264 api-deploy workflow (devops) <- 252, 219
  - EOB-208 Argo AppProject + Application, PSA labels [infra] (platform)
  - EOB-228 API Deployment, Service, NetworkPolicies [infra] (platform) <- 208, 222
  - EOB-274 QA production smoke + SR-NET-4 (qa) <- 228, 264
- [STORY] EOB-221 The full site content can be reproduced from seed data (FR-9, G5) (needs ADR 0005 decision)
  - EOB-217 DB layer, migration 0001, /readyz (backend) <- 247
  - EOB-248 DBA review of migration/DDL (dba) <- 217
  - EOB-254 Seed runner, validators, advisory lock, idempotency (backend) <- 217, 247
  - EOB-265 Migrator Dockerfile target + ephemeral compose with Postgres (devops) <- 254, 252
  - EOB-266 CI tests: idempotency, rollback, read-only role (qa) <- 254, 217
  - EOB-206 Read-only DB role, REVOKE PUBLIC, secret [infra] (dba, platform)
  - EOB-227 Migrator PreSync Job, secrets, API secret wiring [infra] (platform) <- 206, 228, 265
  - EOB-275 QA production check of migrator and readiness (qa) <- 227
- [STORY] EOB-211 Site images are served from the owner's own storage (FR-7, FR-11, G3)
  - EOB-205 Scope backup policy to pg-backups, SEC-002 [infra] (platform, security)
  - EOB-249 Terraform bucket portfolio-assets + lifecycle + IAM [infra] (platform) <- 205
  - EOB-255 Cybersec review of the bucket plan (security) <- 249
  - EOB-256 Hardened image optimizer config (frontend) <- 216, 249
  - EOB-267 QA anonymous access, no listing, SR-IMG-6 (qa) <- 256, 249
- [STORY] EOB-207 The site stays available under abusive traffic and cannot be reached around Cloudflare (SEC-003; needs ADR 0011 decision)
  - EOB-250 Terraform: origin 80/443 limited to Cloudflare ranges [infra] (platform, security)
  - EOB-209 Cloudflare rate limit on /_next/image, SSL/HSTS/TLS check (platform, security)
  - EOB-220 Dashboards and alerts [infra] (devops) <- 247
  - EOB-257 Monthly terraform plan drift workflow [infra] (devops) <- 250
  - EOB-258 Post-apply checks: hostnames up, direct origin down (qa) <- 250
  - EOB-259 Cybersec gate evidence SEC-003/SEC-013 (security) <- 250, 209

#### [FEATURE] Career timeline EOB-200
- [STORY] EOB-230 Visitor follows the career timeline loaded from data (FR-5)
  - EOB-270 Migration + seed career entries (dba) <- 254
  - EOB-223 GET /career (backend) <- 217, 270
  - EOB-280 Career timeline component (frontend) <- 223, 270, 262
  - EOB-289 QA career E2E, fallback, production smoke (qa) <- 280, 237

#### [FEATURE] Hero EOB-198
- [STORY] EOB-234 Visitor sees the current location, role and education in the Hero (FR-1, FR-7)
  - EOB-268 Migration + seed profiles (dba) <- 254
  - EOB-229 GET /hero with derived education (backend) <- 223, 217, 268
  - EOB-276 Hero component with inline unavailable states (frontend) <- 229, 268, 262
  - EOB-277 Portrait via optimizer with fallback (frontend) <- 256, 268
  - EOB-278 Design review (designer)
  - EOB-286 QA Hero E2E (qa) <- 276, 277
  - EOB-287 QA Hero production smoke (qa) <- 276, 277, 237

#### [FEATURE] Tech stack EOB-199
- [STORY] EOB-231 Visitor explores the tech stack loaded from data (FR-4)
  - EOB-269 Migration + seed tech categories and skills (dba) <- 254
  - EOB-224 GET /tech-stack (backend) <- 217, 269
  - EOB-279 Tech Stack component (frontend) <- 224, 269, 262
  - EOB-288 QA tech stack E2E, fallback, production smoke (qa) <- 279, 237

#### [FEATURE] Projects EOB-201
- [STORY] EOB-232 Visitor browses the projects with images loaded from data (FR-6, FR-7)
  - EOB-271 Migration + seed projects (dba) <- 254
  - EOB-225 GET /projects (backend) <- 217, 271
  - EOB-215 Upload portrait + project images to the bucket, manifest (devops; owner supplies files) <- 249
  - EOB-281 Project showcase component with 16:9 image box and fallback (frontend) <- 225, 271, 262, 256
  - EOB-282 Design review (designer)
  - EOB-290 QA projects E2E, broken image, production smoke (qa) <- 281, 215, 237

#### [FEATURE] Pinned story section EOB-202
- [STORY] EOB-233 Visitor scrolls through the pinned story section (FR-2, FR-3)
  - EOB-272 Migration + seed story passages (dba) <- 254
  - EOB-226 GET /story-passages (backend) <- 217, 272
  - EOB-283 StorySection: one timeline, one ScrollTrigger (frontend) <- 226, 272, 262
  - EOB-284 Gating: zero passages, error, flag off (frontend) <- 226, 262
  - EOB-285 Motion design review (designer)
  - EOB-291 QA ordering, pin/scrub, coexistence, smoke (qa) <- 283, 284, 237
- [STORY] EOB-235 Story section reduced motion, mobile and accessibility (FR-2a)
  - EOB-292 Reduced-motion static list (frontend) <- 283
  - EOB-293 Mobile layout (frontend) <- 283
  - EOB-294 Accessibility (frontend) <- 283
  - EOB-295 Design review (designer) <- 292, 293
  - EOB-296 QA reduced motion, viewports, axe, smoke (qa) <- 294, 295 (and 292, 293 transitively), 237
- [STORY] EOB-236 Final passage texts seeded and story section enabled in production (blocked by the user's texts, OQ-2)
  - EOB-297 Final texts in the production seed (backend) <- 272
  - EOB-298 FEATURE_STORY_SECTION on in portfolio-flags [infra] (platform) <- 284, 222
  - EOB-299 QA production verification and alert watch (qa) <- 297, 298

## Execution order and parallelism

Waves (a wave starts when its dependencies are merged or applied). Tasks inside a story share one story branch; tasks that do not depend on each other run in parallel on separate task worktrees.

| Wave | Work | Parallel notes |
|---|---|---|
| 0 | Hotfix story EOB-204: 238 -> 240 -> 260 -> 261 | Alone in production. In parallel (infra repo, no code overlap): 205, 206, 208, 209; 250 after the ADR 0011 decision |
| 1 | EOB-210: 239 first; then 241, 242, 212, 216 in parallel | 249 after 205 (infra) |
| 2 | 213, 243, 219, 222, 237 (EOB-210); 244, 245, 246 (EOB-218); 247 (EOB-214) | ADR 0005 must be decided before 217 |
| 3 | 251, 262, 273 (EOB-218); 252, 253, 263, 264, 228 (EOB-214); 217, 248, 254 (EOB-221); 255, 256, 267 (EOB-211); 220 | 220 and 228 are infra gated |
| 4 | 265, 266, 227, 275 (EOB-221); production promotion of the platform stories | Platform reaches production before content stories |
| 5 | Content: dba tasks 268-272 in parallel; then API tasks 223 -> 229 (hero reads career), 224, 225, 226; then components 280, 279, 281, 283, 284, 276, 277 | Migrations are numbered in merge order: rebase before merge |
| 6 | QA/smoke tasks 286-291, designer reviews 278, 282, 285; EOB-235 tasks 292-296 | 215 (owner image upload) whenever the owner provides files |
| 7 | EOB-236 (297, 298, 299) after the user supplies the passage texts | Only this story is blocked by OQ-2 |

Order to production (feature PR into main, Cybersec gate, production gate, gitops-promote prod, smoke test): hotfix; platform stories (EOB-210, 218, 214, 221, 211; EOB-207 before epic acceptance); Career; Hero; then Tech stack, Projects and Story section in any order.

## Blockers and decisions pending (user)
- ADR 0005 (data access / migration tool; recommended Kysely, stack default Drizzle): blocks task EOB-217 and everything after it.
- ADR 0011 (origin lockdown): blocks task EOB-250 (story EOB-207); required before the epic production acceptance.
- OQ-2 passage texts: block only story EOB-236.
- Owner image files: block only task EOB-215 and real images in production.

## Reuse and cancellations (nothing deleted)
- Features canceled with a comment: EOB-196, EOB-197, EOB-203 (replaced by EOB-195).
- Former technical stories converted to tasks (renamed, re-parented, Story label replaced by a role label): EOB-205, 206, 208, 209, 212, 213, 215, 216, 217, 219, 220, 222, 223, 224, 225, 226, 227, 228, 229, 237.
- Stories reused and rewritten as client-value stories: EOB-204, 207, 210, 211, 214, 218, 221, 230, 231, 232, 233, 234, 235, 236. Features reused and renamed: EOB-194, 195, 198, 199, 200, 201, 202.
- Note: Linear mirrors new issues to the GitHub repo EoBryanDev/dev4-palpita-ai (titles there still show the earlier names).
