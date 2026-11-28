# EOB-204 Test plan: security hotfix (dependency upgrade)

- Story: EOB-204 (feature EOB-194). Change: `openspec/changes/eob-204-security-hotfix`.
- Executed under: EOB-240 (verification, after EOB-238 is merged into `story/EOB-204-security-hotfix`) and EOB-261 (production smoke).
- Status: PLAN (not executed). Results go to `docs/qa/eob-204-validation.md`.
- Sources: spec `dependency-security` (6 scenarios), design D1-D4 and Verification 1-9, SEC-001 / SR-IMG-0 (`docs/security/threat-model.md`), ADR 0012, ADR 0009 prerequisite SR-IMG-0.

## 0. Scope and ground rules

- No UI, API, schema or infra change. Everything below proves "nothing changed except versions" plus the CI gate.
- No staging exists (`.delivery-system`: `staging=none`, ADR 0012). Story validation happens in an "ephemeral environment" before the story PR merges. For this single-app story (no API, no DB, no compose stack yet) that environment is: the linux/arm64 image built from the story branch and run as a container, on a native arm64 runner (see section 8 for what exists and what does not).
- Production checks are read-only (GET/HEAD on public URLs). No data is mutated.
- QA does not fix product code. A failing criterion is a Linear defect linked to EOB-204, and the story is not marked validated.
- Sandbox baseline for before/after: the currently deployed image tag `c45646e` (next 16.2.6). Build it from commit `c45646e` or pull `ghcr.io/eobryandev/portfolio-web:c45646e`.

### Known facts that shape the checks

- Only `/hero-me.png` goes through `/_next/image` today. `ProjectShowcase` renders `next/image` only when `project.imageUrl` is set, and no project in `PROJECT_ITEMS` sets it (all show "Sem Imagem"). So the optimizer is exercised by the Hero image only. A second image under `public/` (for example `/next.svg`) is used for the negative and SVG checks, not as a "project image".
- `next.config.ts` has no `images` config, so default `remotePatterns` is empty (remote URLs are rejected) and defaults `qualities: [75]`, default `deviceSizes`/`imageSizes` apply.
- `package.json` scripts: `lint` = `biome check .`, `test` = `vitest run`, `build` = `next build`. Design text says "Biome" for lint; `eslint-config-next` is installed but `pnpm lint` does not run ESLint (the `eslint.config.mjs` is run only if invoked directly). Test both (see C-LINT-2).
- 7 component specs, 16 `it/test` cases exist (CareerTimeline, Footer, Header, Hero, PersonaWords, ProjectShowcase, TechStack).

## 1. Traceability matrix

| Req / scenario | Acceptance criterion | Checks | Where |
|---|---|---|---|
| R1 S1 Audit of the deployed version is clean | Locked next >= 16.4.1, sharp >= 0.35.5, postcss >= 8.5.18; no open high/critical | A-1..A-6 | EOB-240 (lockfile), EOB-261 (deployed tag) |
| R2 S1 Audit failure blocks the image push | `audit` job exists, read-only, no secrets, `build-push` needs it | W-1..W-5 | EOB-240 |
| R3 S1 Visitor sees the same site | All sections/animations/images same; lint/tests/build pass; no console errors | L-1..L-4, V-1..V-6 | EOB-240, EOB-261 |
| R4 S1 Optimizer answers for an existing image | Image has `@img/sharp-linux-arm64`; `/_next/image` OK | D-1..D-4, R-1..R-6 | EOB-240, EOB-261 |
| R5 S1 Smoke passes and SEC-001 closed | Smoke passes; Cybersec confirms deployed versions, records SEC-001 closed | P-1..P-9, S-1..S-5 | EOB-261 |
| R6 S1 Hotfix is promoted alone | PR chain, gates, only the hotfix image, healthy, rollback by tag revert | G-1..G-6, RB-1..RB-3 | EOB-260 evidence reviewed by QA, EOB-261 |
| Design Verification 1-9 | see above | mapped inline | |
| SEC-001 closure criteria (section 11 item 5) | Next and sharp patched before any production promotion | S-1..S-5 | EOB-261 |

Every check below has an ID, a command or method, an expected result and pass/fail criteria.

## 2. Audit (R1 S1)

Run on the story branch after EOB-238 is merged, from a clean checkout (`git clean -fdx -e .env*` not needed; use a fresh worktree).

| ID | Command | Expected | Pass/Fail |
|---|---|---|---|
| A-1 | `pnpm install --frozen-lockfile` | Exit 0, no lockfile change (`git diff --exit-code pnpm-lock.yaml package.json`) | FAIL if install modifies the lockfile or errors |
| A-2 | `pnpm audit --prod --audit-level=high; echo "exit=$?"` | `exit=0`. This is the spec command and the CI gate | FAIL on any non-zero exit |
| A-3 | `pnpm audit --prod --json > audit-prod.json`; `jq '.metadata.vulnerabilities' audit-prod.json` | All severities 0 (design goal: zero, not only no high/critical). Baseline was 39 (5 critical, 16 high, 16 moderate, 2 low) | FAIL if critical or high > 0 (blocks). moderate/low > 0 is a NON-BLOCKING finding reported to PO/Cybersec, because the spec only requires no high/critical; but it contradicts design Goal 1, so raise it to the developer |
| A-4 | `pnpm list --depth Infinity --json next sharp postcss` (or `pnpm why next sharp postcss`) | next = 16.4.6; sharp = 0.35.6 (>= 0.35.5); EVERY postcss entry >= 8.5.18 (expected 8.5.23 under next, 8.5.34 under tailwind) | FAIL if any postcss copy < 8.5.18, any sharp < 0.35.5, next < 16.4.1 |
| A-5 | `node -e "const p=require('./package.json');console.log(p.dependencies.next,p.devDependencies['eslint-config-next'])"` | `16.4.6 16.4.6` exact pins, equal to each other | FAIL if not equal or not exact |
| A-6 | Transitives from design D1: `pnpm why nanoid source-map-js browserslist baseline-browser-mapping @babel/core` | nanoid >= 3.3.18, source-map-js >= 1.2.2, browserslist >= 4.28.7, baseline-browser-mapping >= 2.11.0, @babel/core >= 7.29.6 | FAIL if below (A-3 would also catch it); also confirm only named packages moved: `git diff pnpm-lock.yaml` must not change `lucide-react` resolution, `react`, `react-dom` (19.2.4), `gsap`, `@gsap/react` |
| A-7 | `pnpm audit --json > audit-full.json` (all deps) | Report only, attach. Dev advisories are not gated (SR-CI-2) | Informational |
| A-8 | `git diff c45646e..HEAD --stat` | Changes limited to `package.json`, `pnpm-lock.yaml`, `.github/workflows/docker-deploy.yml`, optional `pnpm-workspace.yaml` (overrides, only if recorded in the PR), openspec/docs. No change under `src/`, `public/`, `next.config.ts`, `Dockerfile` | FAIL on unexpected product-code change (design D2: stop and escalate). Dockerfile change is allowed only if user chose D-HF-1 option B (Node 24); then add checks R-1..R-6 on that base |

Also check the audit tool itself: `pnpm audit` depends on the registry advisory endpoint. If the registry returns an error (not a clean result), record "audit unavailable", rerun; an errored audit is never a PASS.

## 3. Static checks, unit tests, build (R3 S1, design Verification 2-4)

| ID | Command | Expected | Pass/Fail |
|---|---|---|---|
| L-1 | `pnpm lint` (Biome) | Exit 0 | FAIL otherwise |
| L-2 | `pnpm exec eslint .` (uses `eslint-config-next` 16.4.6) | Exit 0 or the same warnings as baseline `c45646e` (run baseline once and diff). Needed because the package under upgrade is the ESLint config and `pnpm lint` does not exercise it | FAIL on new errors vs baseline. If baseline has no ESLint run at all, record result as informational and note the gap |
| L-3 | `pnpm exec tsc --noEmit` | Exit 0 | FAIL otherwise |
| L-4 | `pnpm test` (Vitest) | Exit 0; 7 spec files, same number of tests (16) as baseline, no skipped, no snapshot/spec file modified in the story diff (`git diff c45646e..HEAD -- 'src/**/*.spec.tsx'` is empty) | FAIL if any test fails, is skipped, or specs were edited to pass |
| L-5 | `pnpm build 2>&1 \| tee build.log` | Exit 0; `.next/standalone/server.js` exists; log has no new warnings about config, deprecations or `experimental.*` versus baseline; no "agentUpgrade"/upgrade advisory prompt on 16.4.6 | FAIL on error. New warnings: list in report, FAIL only if they concern config keys in `next.config.ts` |
| L-6 | `diff <(grep -iE 'warn|deprecat' build.log) <(same from baseline build)` | Empty or explained | Informational |

## 4. Visual and behavioral parity (R3 S1, design Verification 7)

Method: Playwright (project default), same spec run against two targets with identical settings, then compare.

- Baseline target: container from tag `c45646e` on port 3001. Candidate target: container from the story branch on port 3002. Both are the production (standalone) build, not `next dev`.
- Browser: Chromium (pinned Playwright version recorded in the report), `reducedMotion: 'no-preference'`, `deviceScaleFactor: 1`, `colorScheme` default, fonts: `next/font/google` (Geist) is downloaded at build time and bundled, so no network at runtime. Assert `document.fonts.status === 'loaded'` before capture.
- Viewports: desktop 1280x800 and 1920x1080; mobile 390x844 (Playwright iPhone-class emulation, touch) and 360x800 (ui-notes section 5 breakpoints 360, 768, 1280, 1920); add 768x1024 tablet.
- Pages: `/` only (single page). Also `/non-existent-path` for the 404 page (parity of the default Next 404).
- Sections (each captured as an element screenshot after scrolling it into view and waiting for the animation to settle, 1500 ms plus `networkidle`): Header (layout), Hero (`section` in Hero.tsx), PersonaWords (pinned: capture at scroll progress 0, 25, 50, 75, 100 percent of its ScrollTrigger range), TechStack (`#tech-stack`, also expanded state of each category card by click), CareerTimeline (`#timeline`, each card reveal), ProjectShowcase (`#projects`, hover state on one card), Footer (`#contact`).
- Animations: GSAP/ScrollTrigger reveal and pin. Because screenshots of animated frames are unstable, parity of animation is verified two ways: (a) scripted scroll in steps of 200 px to the bottom and back with a screenshot at fixed `scrollY` values after 1 s settle; (b) read `window.scrollY` against `ScrollTrigger.getAll()` start/end (expose via `page.evaluate` using the bundled global is not possible; instead assert pinned element has `position: fixed` or a `pin-spacer` parent at the expected `scrollY`, and the spacer height equals baseline within 1 px).
- Comparison: Playwright `toHaveScreenshot` against baseline images generated from target 1 in the same run, `maxDiffPixelRatio: 0.001` (0.1 percent), `threshold: 0.1`, `animations: 'disabled'` for static sections, `caret: 'hide'`. Particle canvas (`ParticleBackground`) and the Hero binary-pattern are random or time-based: mask `canvas` and the pattern element with `mask:` and verify separately that the canvas exists and is non-blank (pixel sample not all background).
- Non-pixel parity checks per viewport: document height equal to baseline within 2 px; set of `a[href]` and `img[src]` identical; computed `<title>`, meta description, `lang`, favicon URL identical; text content of each section identical (`innerText` diff empty).

| ID | Check | Expected | Pass/Fail |
|---|---|---|---|
| V-1 | Section screenshots, 5 viewports | Diff <= 0.1 percent per image (masked regions excluded) | FAIL if any exceeds; attach diff images. A diff in a masked-by-necessity region is judged by a human reviewer, not auto-passed |
| V-2 | Scroll-step screenshots / pin-spacer metrics | Same pin positions and spacer heights (+/- 1 px) | FAIL on shift |
| V-3 | Interactions: Header nav anchors scroll to `#tech-stack`, `#timeline`, `#projects`, `#contact`; TechStack card expand; project card hover; external links open with expected `href`/`target` | Same behavior as baseline | FAIL on any difference |
| V-4 | Console and network: collect `page.on('console')` (error and warning), `pageerror`, `requestfailed`, and response status of every request during load and the full scroll | Zero console errors, zero `pageerror`, zero 4xx/5xx, zero failed requests. Warnings listed and compared to baseline (new warnings are findings, not auto-FAIL; hydration warnings ARE a FAIL) | FAIL on any console error, pageerror or non-2xx/3xx |
| V-5 | Reduced motion: repeat load with `reducedMotion: 'reduce'` | No errors; layout same as baseline | FAIL on error or diff |
| V-6 | JS disabled (`javaScriptEnabled: false`): `/` returns server-rendered content with Hero heading and section headings | Same text as baseline | FAIL on empty body |
| V-7 | Response headers of `/` (candidate vs baseline): `content-type`, `cache-control`, `x-powered-by`, `link` | Diff reported. A header change is a finding. Next patch releases may change cache/`x-nextjs-*` headers: judged, not auto-FAIL. Record `x-powered-by` (SR-WEB-1 is F1, not this story) | Informational unless behavior differs |
| V-8 | Bundle sanity: `.next/static` total size and `du -sh .next/standalone` vs baseline | Within +/- 10 percent (explain larger) | Informational; FAIL only if > 25 percent growth without explanation |

Tolerance rationale: 0.1 percent pixel ratio absorbs sub-pixel antialiasing but not a missing element or moved section. Anything else is reviewed manually with the diff image.

## 5. arm64 image and sharp binary (R4 S1, design Verification 5)

Build on a native arm64 host or runner (`ubuntu-24.04-arm`). QEMU emulation on x86 is NOT accepted as evidence for the sharp binary check because pnpm would resolve the optional dependency from the emulated platform and the build is very slow. If only x86 is available, this section is "cannot verify locally" and must be executed on the throwaway-branch CI run (section 7, option W-4), which uses the same runner as production.

| ID | Command | Expected | Pass/Fail |
|---|---|---|---|
| D-1 | `docker buildx build --platform linux/arm64 --target runner -t portfolio-web:eob204 --load -f Dockerfile .` | Exit 0 using `--frozen-lockfile` from the Dockerfile; no `ERR_PNPM_OUTDATED_LOCKFILE` | FAIL otherwise |
| D-2 | `docker image inspect portfolio-web:eob204 --format '{{.Architecture}}/{{.Os}} {{.Size}}'` | `arm64/linux`. Size <= 300 MB (NFR-C7) and not more than baseline + 10 MB (design: +/- a few MB). Compare against `docker image inspect` of `c45646e` | FAIL if > 300 MB or architecture is not arm64; > baseline + 10 MB is a finding |
| D-3 | `docker run --rm --platform linux/arm64 --entrypoint sh portfolio-web:eob204 -c "find /app/node_modules -path '*@img/sharp-linux-arm64*' -name '*.node'"` | At least one `sharp-linux-arm64.node` (plus the libvips package `@img/sharp-libvips-linux-arm64` present: `find /app/node_modules -path '*@img/sharp-libvips-linux-arm64*' -name 'libvips*'`) | FAIL if empty. Expected path is under `/app/node_modules/.pnpm/@img+sharp-linux-arm64@*/` per design D3; the exact path is recorded, not asserted |
| D-4 | `docker run --rm --entrypoint sh portfolio-web:eob204 -c "find /app/node_modules -maxdepth 4 -name 'sharp*' -o -name '@img*'"` and verify NO `@img/sharp-linux-x64`, `sharp-darwin-*`, `sharp-win32-*`, `sharp-linuxmusl-*` | Only arm64 glibc variant | FAIL if wrong-platform binaries are the only ones; extra variants are a finding (size) |
| D-5 | Load test of the native module inside the image: `docker run --rm --entrypoint node portfolio-web:eob204 -e "const s=require(require.resolve('sharp',{paths:[require('fs').readdirSync('/app/node_modules/.pnpm').filter(d=>d.startsWith('sharp@')).map(d=>'/app/node_modules/.pnpm/'+d+'/node_modules')[0]]}));console.log(s.versions.sharp, s.versions.vips)"` (simplify if the tracer exposes `/app/node_modules/sharp`) | Prints sharp 0.35.6 and a libvips version (1.3.5 expected per design). No `Could not load the "sharp" module` error | FAIL on load error or sharp < 0.35.5 |
| D-6 | Runs as non-root: `docker run --rm --entrypoint id portfolio-web:eob204` | uid 1001 (nextjs), unchanged | FAIL if root |
| D-7 | Dockerfile unchanged vs baseline (A-8) or, if Node base was bumped (D-HF-1 B), `node -v` in image matches | per decision | FAIL if undecided change appears |

## 6. Container smoke and image optimizer (R4 S1, design Verification 6)

Start: `docker run -d --name eob204 -p 3002:3000 --read-only --tmpfs /tmp --tmpfs /app/.next/cache:uid=1001 portfolio-web:eob204` (the read-only flags mimic pod hardening aimed at F9; if the optimizer cache write fails under read-only, record it as informational and rerun without `--read-only`, since the current production pod has no `securityContext`, SEC-008).

Wait for readiness: poll `curl -fsS -o /dev/null http://localhost:3002/` up to 30 s.

| ID | Command | Expected | Pass/Fail |
|---|---|---|---|
| R-1 | `curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' http://localhost:3002/` | `200 text/html; charset=utf-8` | FAIL otherwise |
| R-2 | `curl -sS http://localhost:3002/ \| grep -o '/_next/image?[^"]*hero-me[^"]*' \| head -3` (get the real URLs Hero emits; usually `url=%2Fhero-me.png&w=<n>&q=75`) | At least one `/_next/image` URL for `hero-me.png` | FAIL if Hero no longer uses the optimizer (behavior change) |
| R-3 | For each URL from R-2 (srcset widths) and for the spec example `http://localhost:3002/_next/image?url=%2Fhero-me.png&w=1080&q=75` with `-H 'Accept: image/webp,image/avif,*/*'`: `curl -sS -D - -o /tmp/o.bin URL` | `HTTP 200`; `content-type: image/webp` (or `image/avif`); `content-length` > 0; `file /tmp/o.bin` reports WebP/AVIF; size smaller than `public/hero-me.png`; `cache-control` present. Second request returns `x-nextjs-cache: HIT` | FAIL on non-200, `image/png` passthrough (means sharp did not run, optimizer fell back), or empty body |
| R-4 | Same request without an `Accept` header | 200, returns original-format optimized or png, no error | FAIL on 5xx |
| R-5 | Container log: `docker logs eob204 2>&1` | No `sharp`, `Error`, `ELIFECYCLE`, `Could not load`, `Unhandled` lines | FAIL on any |
| R-6 | `docker exec eob204 sh -c 'ls /app/.next/cache/images'` after R-3 | Cache entries written (optimizer actually processed) | Informational |
| R-7 | `docker stats --no-stream eob204` after R-1..R-4 | RSS within NFR-C3 pod limit (compare with `kubectl` resource limits in infra repo; record) | Informational |

Negative checks (the image optimizer must reject sources that are not allowed; `next.config.ts` has no `images` block, so remote sources are denied by default). These do not prove SR-IMG-1..6 (F7 scope), only that the upgrade did not open anything:

| ID | Request | Expected | Pass/Fail |
|---|---|---|---|
| N-1 | `/_next/image?url=https%3A%2F%2Fexample.com%2Fa.png&w=640&q=75` | `400` (`"url" parameter is not allowed`) | FAIL if 200 or any outbound fetch (check `docker logs` and, if possible, no egress DNS attempt) |
| N-2 | `/_next/image?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F&w=640&q=75` (IMDS SSRF, threat T-W2) | `400`, never `200` or `5xx` | FAIL otherwise |
| N-3 | `/_next/image?url=%2F%2Fexample.com%2Fa.png&w=640&q=75` (protocol-relative) | `400` | FAIL otherwise |
| N-4 | `/_next/image?url=%2Fhero-me.png&w=640&q=1` and `&q=100` (quality not in `qualities: [75]`) | `400` | FAIL if 200 (or document: behavior differs from baseline; run same on baseline and compare) |
| N-5 | `/_next/image?url=%2Fhero-me.png&w=99999&q=75` and `w=1` | `400` (width not in allowed sizes) | FAIL if 200 |
| N-6 | `/_next/image?url=%2Fnonexistent.png&w=640&q=75` | `404` (not 500) | FAIL on 5xx |
| N-7 | `/_next/image` with no params; `url=` repeated twice; `url=%2Fhero-me.png%3Fx%3D1` (query on local source, restricted since 16.0) | `400` each | FAIL on 200 or 5xx |
| N-8 | `/_next/image?url=%2F..%2F..%2Fetc%2Fpasswd&w=640&q=75` and `url=%2Fhero-me.png%2F..%2F..%2Fpackage.json` | `400` or `404`; never file contents | FAIL on 200 |
| N-9 | `/_next/image?url=%2Fnext.svg&w=640&q=75` | `400` (SVG not optimized unless `dangerouslyAllowSVG`) or 200 with original svg and `content-disposition`/CSP sandbox. Compare with baseline | Informational; FAIL if behavior is more permissive than baseline |

Run the entire N-1..N-9 set against baseline `c45646e` too and diff status codes: the candidate must be equal or stricter. Any request that returned 400 on baseline and 200 on candidate is a FAIL.

Not in scope here (do not claim): exploitation of the specific GHSAs (GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw). QA does not run exploit payloads against the optimizer; closure rests on the fixed version and audit evidence (S-1..S-5).

## 7. CI audit gate (R2 S1)

Requirement: when production deps have a high or critical advisory, `audit` fails and `build-push` does not run.

| ID | Method | Expected | Pass/Fail |
|---|---|---|---|
| W-1 | Workflow review of `.github/workflows/docker-deploy.yml` (static, `git diff c45646e..HEAD -- .github`) | Job `audit` exists; `build-push` has `needs: audit` (and `bump-gitops` still `needs: build-push`); `audit` has `permissions: contents: read` only, no `secrets.*` references, no `packages: write`; runs `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm audit --prod --audit-level=high`, `pnpm lint`, `pnpm test`; pnpm pinned to 10.27.0; the audit step has NO `continue-on-error: true` and no `\|\| true`; workflow-level `permissions` of `packages: write` is narrowed or at least not inherited by `audit` (job-level `permissions` set) | FAIL on any deviation |
| W-2 | Lint the workflow: `actionlint .github/workflows/docker-deploy.yml` (or `docker run rhysd/actionlint`) | No errors | FAIL on error; if actionlint is unavailable, record |
| W-3 | Trigger scope: `on.push.paths` includes `package.json`, `pnpm-lock.yaml`, so a dependency change triggers the workflow. Confirm the `audit` job runs for every execution that can push an image (no `if:` that skips it; `needs` is not satisfied by a skipped job unless `if: always()`) | `build-push` cannot run when `audit` is skipped, failed or cancelled | FAIL if `build-push` has `if: always()`/`!cancelled()` |
| W-4 | Dry run on a throwaway branch (the proof of the "failure blocks push" scenario). In a fork or a throwaway repo copy (NOT `EoBryanDev/portfolio-eobryandev-2.0` main, and never with `INFRA_PAT`/GHCR push enabled): create branch `qa/eob-204-audit-gate-proof` from the story branch, temporarily add the workflow trigger `on: push: branches: [qa/eob-204-audit-gate-proof]` and downgrade one dependency to a known vulnerable version (for example set `next` back to 16.2.6 and regenerate the lockfile) in a commit; push; observe the run | Run shows `audit` red at the "pnpm audit" step; `build-push` and `bump-gitops` show "skipped" (not started). Log of `pnpm audit` lists advisories. No image appears in GHCR for that SHA (`docker manifest inspect ghcr.io/eobryandev/portfolio-web:<sha>` fails) | FAIL if `build-push` starts or an image is pushed. After proof: delete the branch, confirm no package version was created. Control run on the real story state: `audit` green and `build-push` starts (only on the real merge to `main`) |
| W-4b | Cheaper equivalent if a throwaway fork is not allowed: run the job's steps locally against the vulnerable lockfile with `act -j audit` (arm64 runner image), or simulate with `git stash`/checkout of the lockfile at `c45646e` and run `pnpm audit --prod --audit-level=high; echo $?` | Exit non-zero (baseline has 5 critical, 16 high), proving the command used by the gate fails on the vulnerable state | Partial evidence only: proves the command, not the `needs` wiring (W-1 and W-3 cover wiring). Declare which was used |
| W-5 | Control: the same job on the fixed lockfile | `audit` green; lint and tests green | FAIL if the gate is red on the fixed state (would block the hotfix itself) |
| W-6 | Gate semantic caveat: `pnpm audit` also fails (non-zero) when the registry is unreachable. Confirm the step does not swallow that | Registry error fails the job (fail closed) | Informational |

Cannot be proven without a push to GitHub: the actual runtime behavior of `needs` (W-4). Workflow review (W-1..W-3) plus local audit exit code (W-4b) is the fallback evidence; I will state which level was achieved.

## 8. Ephemeral-environment validation per ADR 0012 (before the story PR merges)

ADR 0012 defines the ephemeral environment as a CI job on each story PR (`pull_request`, compose of web/API/Postgres, Playwright, artifacts). Facts for this story:

- The repo today has NO PR workflow (only `docker-deploy.yml` on push to `main`). The compose stack, API and DB do not exist yet (F1/F2). Creating the PR pipeline is F1 scope (SR-CI-7) and is not part of EOB-204.
- Therefore for EOB-204 the "ephemeral environment" is the single web container from the story-branch image (sections 5 and 6) on a native arm64 host, plus the Playwright run of section 4 against it, with reports/traces/screenshots attached to the EOB-204 Linear card (or to the validation report as files) before the story PR (EOB-240 task PR into the story, then story -> feature PR) is merged.
- Preferred host: a GitHub-hosted `ubuntu-24.04-arm` runner via a throwaway workflow on a throwaway branch (the same one as W-4, a separate commit that is never merged), so the arm64 build and sharp check run on production's CPU architecture. A local x86 machine cannot validate D-1..D-5 (see section 5).
- ADR 0012 items not applicable to this story and recorded as N/A with reason: compose with Postgres/API/migrator, contract tests, FR-8/FR-12 fallback, CSP/header report-only, SR-IMG-6 optimizer hardening tests, Lighthouse run (F4+/F9), kustomize/IaC validation (no manifest change). Lighthouse is optional here: if run, compare performance/accessibility score to baseline within 5 points.

| ID | Check | Expected | Pass/Fail |
|---|---|---|---|
| E-1 | Ephemeral run exists for the exact story-branch head SHA that will be merged (record SHA in report) | Sections 4, 5, 6 evidence all tied to that SHA | FAIL if evidence is for a different SHA |
| E-2 | Artifacts (Playwright report, traces, screenshots, `audit-prod.json`, build log, `docker inspect`) attached or linked in Linear | Present and viewable | FAIL if missing |
| E-3 | Report states each ADR 0012 item as run or N/A with reason | Complete | Informational |
| E-4 | Ephemeral validation completed BEFORE the story PR merge; DoD wording "QA validated in the ephemeral environment" | Report dated before merge | FAIL if validation postdates merge |

## 9. Release chain checks (R6 S1; EOB-260 evidence, QA verifies)

QA records approvals? No: QA does not record approvals. QA checks that the evidence exists; the user's merges and the DevOps/Cybersec gates are theirs.

| ID | Check | Expected |
|---|---|---|
| G-1 | PR chain: task -> story -> feature -> main only (`gh pr list`/`gh pr view`), no direct push to `main` | Chain intact; merged by the user |
| G-2 | Hotfix goes alone: `git log main..feature/EOB-194-*` contains only EOB-204 commits (no F1 or other epic work) before the feature PR merges | Only EOB-204 commits |
| G-3 | Cybersec gate recorded on the PR (security impact) | Present (not recorded by QA) |
| G-4 | `main` workflow run on the merge commit: `audit` green, then `build-push`, then `bump-gitops`; `build-push` start time is after `audit` finish | Order proven by run log |
| G-5 | Promoted image tag: the infra commit `chore: portfolio image <sha>` changes only `k8s/apps/apps/portfolio/kustomization.yaml` and the `<sha>` equals the `main` merge short SHA. `git -C <gitops_repo> show --stat` | Single file, single tag change; no other image or flag changed in the same commit |
| G-6 | Production gate approved by the user before `gitops-promote prod` | Present (not recorded by QA) |

## 10. Production smoke test (R5 S1; task EOB-261)

Target: `https://eobryandev.synit.top` (behind Cloudflare). Read-only GET/HEAD only. Run right after Argo reports Synced/Healthy for the new tag, then a 30-minute watch (ADR 0012). Run from outside the cluster; no mutating requests, no load beyond a handful of requests per check (also keeps Cloudflare rate limits and the single replica safe).

| ID | Command | Expected | Pass/Fail |
|---|---|---|---|
| P-1 | Deployed tag is the intended one: `kubectl -n apps get deploy portfolio-web -o jsonpath='{.spec.template.spec.containers[0].image}'` (read-only; needs kube access) and `argocd app get <portfolio-app>` | image `ghcr.io/eobryandev/portfolio-web:<sha of the hotfix merge>`, Synced, Healthy, 1/1 ready, no restarts: `kubectl -n apps get pods -l app=portfolio-web` shows RESTARTS 0 | FAIL on wrong tag, restart, CrashLoop. If no kube access, record the Argo UI/CLI output provided by DevOps |
| P-2 | `curl -sS -o /dev/null -w '%{http_code} %{time_total}s %{content_type}\n' https://eobryandev.synit.top/` | `200`, `text/html`, time_total under 2 s | FAIL on non-200; slow is a finding |
| P-3 | `curl -sSI https://eobryandev.synit.top/` | `200`, TLS valid (`curl` no `-k`), `server: cloudflare`/`cf-ray` present | FAIL on TLS error |
| P-4 | `/_next/image` real URL from the live HTML: `curl -sS https://eobryandev.synit.top/ \| grep -o '/_next/image?[^"]*hero-me[^"]*'` then `curl -sS -D - -o /dev/null "https://eobryandev.synit.top<url>" -H 'Accept: image/webp,*/*'` and the spec URL `/_next/image?url=%2Fhero-me.png&w=1080&q=75` | `200`, `image/webp` or `image/avif`, body > 0 | FAIL on 5xx/400 or `image/png` (sharp not working in production) |
| P-5 | Negative checks N-1, N-2, N-3, N-6 against production (they are plain GETs that must be rejected) | Same status codes as in the container run (400/400/400/404) | FAIL if any returns 200 or 5xx |
| P-6 | Anchors and static assets: `/_next/static/` CSS and JS URLs referenced in the HTML all return 200 (`curl` a loop over `grep -o '/_next/static/[^"]*'`); `/non-existent-path` returns 404 | All 200 / 404 as expected | FAIL on any 4xx/5xx asset |
| P-7 | Visual/functional pass in a browser (Playwright `--project=chromium` and mobile emulation, headless, GET only): every section visible (Hero, PersonaWords, TechStack, Career, Projects, Footer), scroll animations run, no `console.error`/`pageerror`, no failed requests; reuse the parity spec's checks V-3 and V-4 and compare screenshots against the ephemeral-run images (tolerance 0.1 percent, regions masked as in section 4) | Same as ephemeral | FAIL on difference or console error |
| P-8 | Health endpoints: this app exposes no `/healthz`/`/readyz` (those come with the API/web changes, ADR 0012 references `/readyz` for later). Probe state is taken from Kubernetes readiness: `kubectl -n apps get pod -l app=portfolio-web -o jsonpath='{.items[0].status.containerStatuses[0].ready}'` is `true` and probe definition is unchanged vs `c45646e`. Report "no dedicated health endpoint" as informational | Ready true | FAIL if not ready |
| P-9 | Telemetry presence (observability-standards): in the observability stack (Grafana/Prometheus/Loki in the cluster, read-only queries): (a) logs from the new pod are arriving (Loki query for `{namespace="apps", pod=~"portfolio-web.*"}` returns lines after the deploy timestamp); (b) pod metrics (CPU/memory, restarts) present for the new pod in Prometheus; (c) Traefik request metrics show 2xx for host `eobryandev.synit.top` after the deploy, 5xx rate not above the 30-minute pre-deploy baseline; (d) no firing NFR alert for the portfolio during the 30-minute watch | Present and clean | FAIL if no telemetry from the new pod (blind deploy) or the 5xx rate rises. If the app emits no application-level telemetry yet (none is configured in this repo today), state: application telemetry N/A for this story (no OTel in code; added in F2), and verify only platform telemetry (a)-(d) |
| P-10 | 30-minute watch: repeat P-2 and P-4 every 5 minutes (7 samples) | All 200; no restarts | FAIL on any 5xx; one transient 5xx during the first rollout minute is reported and judged by QA with DevOps, not auto-passed |

Timing note: Cloudflare may cache `/_next/static` and `/_next/image` responses. A cached old image response is not proof of the new optimizer. For P-4 request with a unique allowed width variant or add a cache-busting query on a fresh allowed width, check `cf-cache-status` and prefer a MISS/DYNAMIC response; HIT is acceptable only if `age` is less than the time since deploy. Only the allowed sizes are valid inputs (arbitrary `w` is rejected), so use another `w` from the Hero srcset.

### Rollback triggers (recommendation only; the rollback itself is a gated decision for the orchestrator and user)

Recommend rollback (revert the `chore: portfolio image <sha>` commit in `EoBryanDev/oci-infra` so `newTag` returns to `c45646e`) if, within the 30-minute watch:

1. `/` returns non-2xx on 2 consecutive samples, or any page section is missing or blank (P-7).
2. P-4 fails (`/_next/image` 5xx, or `image/png` passthrough) after cache is excluded, meaning sharp is broken in production.
3. The pod does not become Ready, or restarts more than once (CrashLoopBackOff, OOMKilled).
4. 5xx rate on the host exceeds the pre-deploy baseline by more than the NFR alert threshold, or an NFR alert fires and is tied to the new pod.
5. Console errors or hydration errors that did not exist in the ephemeral run.

Warn when recommending: rollback restores the 5 critical advisories including unauthenticated RCE in `/_next/image` (design). The preferred response to a functional regression that does not touch availability (cosmetic diff, one animation) is a forward fix; QA escalates a DECISION to the orchestrator with the evidence and the options (forward fix, rollback, temporary mitigation such as blocking `/_next/image` at the edge, which is an infra decision). QA does not roll back and does not accept a known defect to ship.

RB checks (evidence that rollback is possible, no execution in production):

| ID | Check | Expected |
|---|---|---|
| RB-1 | `git -C <gitops_repo> log -3 -- k8s/apps/apps/portfolio/kustomization.yaml` | Shows previous `newTag: c45646e` commit that can be reverted |
| RB-2 | Previous image still exists in GHCR: `docker manifest inspect ghcr.io/eobryandev/portfolio-web:c45646e` | Manifest present, arm64 |
| RB-3 | Rollback dry run (optional, in a scratch clone of the infra repo, not pushed): `git revert --no-commit <bump sha>` then `git diff` | Only the `newTag` line changes |

## 11. SEC-001 closure evidence package (for Cybersec)

QA supplies evidence; Cybersec verifies and records closure in `docs/security/threat-model.md`. QA does not record the closure.

| ID | Evidence | Source |
|---|---|---|
| S-1 | `pnpm audit --prod --audit-level=high` exit 0 and full `--json` run on the exact deployed commit, dated, with the pnpm version | A-2, A-3 re-run in EOB-261 on a fresh checkout of the deployed SHA (`git checkout <tag sha>`), not the story branch |
| S-2 | Lockfile versions: next 16.4.6, eslint-config-next 16.4.6, sharp 0.35.6, every postcss >= 8.5.18 | A-4, A-5 on the deployed SHA |
| S-3 | Deployed image tag equals the audited SHA, and image content shows the same versions: `docker run --rm --entrypoint node ghcr.io/eobryandev/portfolio-web:<sha> -e "console.log(require('/app/node_modules/next/package.json').version)"` (adjust path) prints 16.4.6; plus D-3/D-5 sharp output from the pulled production image | P-1, D-3, D-5 on the registry image (arm64 pull on an arm64 host) |
| S-4 | Optimizer works and rejects non-allowed sources in production | P-4, P-5 |
| S-5 | Gate evidence: the `main` run with `audit` green before `build-push` (G-4), plus the W-4/W-4b proof that the gate fails on a vulnerable lockfile | G-4, W-4/W-4b |
| S-6 | List of open items Cybersec should know: (a) moderate/low advisories if any (A-3), (b) dev-only advisories count (A-7), (c) Node 20 EOL base image (D-HF-1, pre-existing, not a SEC-001 item), (d) `/_next/image` remains unauthenticated and public by design, hardening is SR-IMG-1..6 in F7, (e) SEC-003 origin bypass still open | reports |

SEC-001 acceptance (section 11 item 5 of the threat model): Next and sharp at patched versions before any other production promotion in the epic. QA confirms by S-2/S-3 and by G-2 (hotfix alone).

## 12. Defect handling

- Severity guide: any failure in A-2, A-4, D-3, D-5, R-3, N-1/N-2/N-3, W-1, P-4 is a blocker (security or core function). V-1/V-3/V-4 failures are blockers when functional, major when cosmetic.
- Each defect: Linear issue linked to EOB-204 with the check ID, command, actual output and artifact link. Do not mark the story validated with any open blocker.
- Flaky screenshot diffs: rerun twice; if they flip, mask the region and document. Quarantining a test is a DECISION for the orchestrator.

## 13. What cannot be verified locally (declared gaps)

1. arm64 build and sharp binary: not valid on an x86 host (QEMU). Requires an arm64 machine or the GitHub `ubuntu-24.04-arm` runner. If neither is available before the story PR merges, D-1..D-5 and R-* move to a throwaway-branch CI run; otherwise they remain UNVERIFIED and block the validation.
2. Real behavior of `needs: audit` blocking the push: only observable in GitHub Actions (W-4). Local fallback gives partial evidence (W-1..W-3, W-4b).
3. Production-only environment facts (Traefik routing, Cloudflare caching/headers, real Argo sync, Loki/Prometheus telemetry): first observable at production (P-*). They are covered by the smoke test, flags are not used in this story, and rollback is by tag revert.
4. The `pnpm audit` result depends on the advisory database at the time of the run. Dated evidence only; a new advisory published later can turn a PASS into a FAIL without any change (design risk). Record the run timestamp.
5. Next 16.4.6 `experimental.agentUpgrade` behavior depends on whether an agent environment is detected; not testable deterministically. Observe `pnpm build` output only.
6. No project image uses `next/image` (all projects lack `imageUrl`); optimizer coverage is limited to `/hero-me.png`. The project-image path cannot be tested until F7.
7. Exploit-level verification of the original RCE GHSAs is out of scope (not run by QA); closure relies on versions and audit.
8. Access needed that QA may lack: kube read access for P-1/P-8, Grafana/Loki/Prometheus read access for P-9, GHCR pull rights and push rights to a throwaway branch for W-4. Missing access is reported as "blocked", not as PASS.
9. D-HF-1 (Node 20 EOL base image) is an open user decision; if option B is chosen, rerun sections 5 and 6 on the new base and extend A-8.

## 14. Execution order and exit criteria

Order (EOB-240): A-1..A-8 -> L-1..L-6 -> D-1..D-7 -> R/N -> V -> W -> E -> report `docs/qa/eob-204-validation.md` with PASS/FAIL per scenario and acceptance criterion -> link in Linear -> commit under EOB-240 in its own worktree (`start-task EOB-240`). Playwright specs go in the repo's E2E location (propose `e2e/eob-204-parity.spec.ts`), committed with `test(EOB-240): ...`.
Then (EOB-261, after EOB-260 promotion): P-1..P-10, RB-1..RB-3, S-1..S-6.

Exit criteria for the story validation: every check marked BLOCKER passes; every spec scenario (6) and every acceptance criterion has at least one PASS and no FAIL; declared gaps in section 13 are resolved or explicitly escalated as a DECISION. Production exit: P-1..P-10 pass, 30-minute watch clean, evidence handed to Cybersec for SEC-001.
