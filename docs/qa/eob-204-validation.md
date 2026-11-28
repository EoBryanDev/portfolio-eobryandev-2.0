# EOB-204 Validation report (task EOB-240)

- Date: 2026-11-28 (before the story PR merge). Host: x86_64 Linux, Node 24.12.0, pnpm 10.27.0, Docker 29.10.1, Chromium 149 (Chrome for Testing, Playwright lib 1.65.1 in a scratch dir, not a repo dependency).
- Candidate: story branch head `591443d` (EOB-238 merged). Baseline: tag `c45646e` (next 16.2.6) built in a scratch worktree (removed afterwards).
- Plan: `docs/qa/eob-204-test-plan.md`. Evidence (small): `docs/qa/evidence/`. Parity script: `docs/qa/scripts/eob-204-parity.mjs.txt` (rename to .mjs to run; kept as .txt so Biome/CI lint ignores it). Screenshots are kept outside the repo (scratchpad `.../scratchpad/pw/out2`, `out2-ctrl`).
- Images were built from a clean `git archive` of each commit (the repo has no `.dockerignore`, a local `COPY . .` would otherwise pull host `node_modules`/`.next`).

## Verdict

VALIDATED WITH ACCEPTED RISKS. No check FAILED. User decisions recorded 2026-11-28:
1. The arm64 sharp binary (D-1..D-5) and the proof that `needs: audit` blocks the push (W-4) are verified on promotion (EOB-261 production smoke), not before the merge. Until then they are NOT VERIFIED, not PASS.
2. Mobile pixel parity (390 and 360) is NOT VERIFIED: the baseline-vs-baseline control is also unstable (the site's GSAP ignores prefers-reduced-motion, see the stabilization attempts below). It is pending the owner's acceptance by human review of the 390/360 screenshots at PR merge. Non-pixel mobile parity is equal.
The EOB-240 item is checked in tasks.md on that basis.

### Evidence EOB-261 must collect (carries the NOT VERIFIED items)
1. Main-run order: the `main` workflow run on the merge commit shows `audit` green and finished before `build-push` starts, then `bump-gitops` (G-4, W-4 equivalent; evidence that the gate precedes the push).
2. Deployed tag equals the audited SHA, and the image digest is recorded (kustomization `newTag` = merge short SHA; `docker manifest inspect` / pulled digest).
3. In the production arm64 image: sharp 0.35.6 loads (no `Could not load the "sharp" module`), `@img/sharp-linux-arm64` and `@img/sharp-libvips-linux-arm64` present, libvips version printed (D-3, D-5), next 16.4.6 (S-3), non-root uid 1001.
4. Re-check that sharp 0.35.6, its arm64 binary and the libvips package were published and resolve for linux-arm64 (they were published only hours before the lockfile was locked).
5. Production `/_next/image`: the real hero URL returns 200 `image/webp` or avif with a body (P-4, cache excluded), and N-1, N-2, N-3, N-6 (and ideally N-1..N-9) are rejected as in the container run (400, 400, 400, 404) (P-5).
6. A fresh `pnpm audit --prod --audit-level=high` (exit 0) and `--json` on the deployed SHA on the day of the gate, dated, with pnpm version (S-1); advisories can appear after this report (run 2026-11-28 21:56 UTC).
7. The remaining P-1..P-10 smoke, RB-1..RB-3 and the S-6 list for Cybersec.

## Results

### Audit (R1 S1)
| ID | Result | Evidence |
|---|---|---|
| A-1 | PASS | `pnpm install --frozen-lockfile` ok, `git status` clean (no lockfile change) |
| A-2 | PASS | `pnpm audit --prod --audit-level=high` exit 0, "No known vulnerabilities found" (2026-11-28 21:56 UTC) |
| A-3 | PASS | `audit-prod.json`: info 0, low 0, moderate 0, high 0, critical 0 (baseline 39) |
| A-4 | PASS | next 16.4.6, sharp 0.35.6, postcss 8.5.23 (under next) and 8.5.34 (under tailwind); no copy < 8.5.18 |
| A-5 | PASS | `next` and `eslint-config-next` both exactly 16.4.6 |
| A-6 | PASS | nanoid 3.3.20, source-map-js 1.2.4, browserslist 4.29.6, baseline-browser-mapping 2.11.40, @babel/core 7.29.16. Lockfile diff shows no change to lucide-react, react, react-dom, gsap, @gsap/react |
| A-7 | INFO | all deps: low 6, moderate 26, high 25, critical 0. Dev-only, not gated (SR-CI-2). Not attached in full; counts only |
| A-8 | PASS | diff c45646e..HEAD: package.json, pnpm-lock.yaml, docker-deploy.yml, openspec only. Nothing under src/, public/, next.config.ts, Dockerfile. No spec file edited |

### Static, tests, build
| ID | Result | Evidence |
|---|---|---|
| L-1 | PASS | `pnpm lint` (Biome) exit 0 |
| L-2 | PASS | `pnpm exec eslint .` exit 0, 1 warning (`PersonaWords.spec.tsx` unused `_callback`), identical on baseline |
| L-3 | PASS | `tsc --noEmit` exit 0 |
| L-4 | PASS | Vitest 7 files, 16 tests passed, none skipped; same as baseline |
| L-5 | PASS | `pnpm build` exit 0, `.next/standalone/server.js` present, no new warnings |
| L-6 | PASS | warn/deprecation lines identical to baseline (empty diff) |

### Container (x64 image, NOT the production arch)
| ID | Result | Evidence |
|---|---|---|
| D-1..D-5 (arm64) | NOT VERIFIED | host is x86_64; QEMU not accepted by the plan. Must run on `ubuntu-24.04-arm` (throwaway CI run or arm host) |
| D-x64 analogue | INFO | x64 image build ok (frozen lockfile). `@img/sharp-linux-x64@0.35.6` + libvips 1.3.5 present; `require` of sharp inside the image prints sharp 0.35.6 / vips 8.18.8 (libvips package version is 1.3.5, lib is 8.18.8; the plan's "1.3.5" is the package version). This does NOT prove arm64 |
| D-2 size | FINDING | amd64 image 380.7 MB vs baseline 373.4 MB (+7.3 MB, within +10). Both exceed NFR-C7 300 MB; pre-existing, arm64 size not measured |
| D-4 | FINDING | image contains linux-x64 AND linuxmusl-x64 sharp variants (pnpm installs all matching optionals); extra musl variant is a size finding, pre-existing pattern |
| D-6 | PASS | `id` = uid 1001 nextjs |
| D-7 | PASS | Dockerfile unchanged (A-8); node v20.20.2 base (D-HF-1 still open, pre-existing) |
| R-1 | PASS | `/` 200 `text/html; charset=utf-8` (run with `--read-only`, tmpfs for /tmp and cache) |
| R-2 | PASS | Hero emits `/_next/image?url=%2Fhero-me.png&w=1080&q=75` and `w=2048` |
| R-3 | PASS | w=1080: 200 image/webp 181 KB; w=2048: 200 image/webp 473 KB (source PNG 3.84 MB); cache-control present; 2nd request `x-nextjs-cache: HIT` |
| R-4 | PASS | no Accept header: 200 image/png (same as baseline) |
| R-5 | PASS | no sharp/ELIFECYCLE/Could not load/Unhandled in logs; only expected rejection lines from N-* |
| R-6 | INFO | 4 entries in `/app/.next/cache/images` |
| R-7 | INFO | RSS 154.7 MiB candidate vs 116.8 MiB baseline (idle-ish, after requests); not compared with pod limits (no kube) |
| N-1..N-9 | PASS | see `evidence/rn.txt`. Candidate: 400 for external, IMDS, protocol-relative, q=1, q=100, w=99999, w=1, empty, duplicate url, query on local url, svg; 404 for nonexistent, `/../../etc/passwd`, `hero-me.png/../../package.json`. No 200 where baseline gave 400; no content leaked |

Note on N: three requests returned 400 on baseline and return 404 on candidate (nonexistent file, two traversal paths; message changed from "isn't a valid image" to "url parameter is valid but internal response is invalid"). Not more permissive, matches the plan's expected 404 for N-6. Reported as a behavior change in 16.4.x for the record.

### Visual and behavioral parity
Method: Playwright (library) vs baseline container (3001) and candidate (3002); production standalone builds; 1280x800, 1920x1080, 768x1024, 390x844 and 360x800 (touch); canvas, `#binary-pattern` and the infinite hero marquee are masked (the marquee is time-based and gave 0.6 to 10 percent diffs before masking, also baseline vs baseline). A control run baseline vs second baseline container establishes the noise floor.
| ID | Result | Evidence |
|---|---|---|
| V-1 desktop 1280, 1920, tablet 768 | PASS | 6 sections + full page, all ratio 0.000000 |
| V-1 mobile 390, 360 | NOT VERIFIED | 3 of 14 images exceed 0.1 percent (390 timeline 2.5 %, 390 projects 0.34 %, 360 timeline 1.7 %); the control (baseline vs baseline) also exceeds on mobile (390 projects 0.40 %, 360 persona 0.82 %) and the diff image shows GSAP reveal cards shifted by sub-card offsets (animation phase), not a missing or moved element. Layout, text, links, images, doc height equal. Judged flaky, not a defect, but pixel parity on mobile is inconclusive. Mask/quarantine policy is a DECISION for the orchestrator |
| V-2 | PASS | pin-spacer heights and tops equal baseline at 5 scroll fractions, all 5 viewports |
| V-3 | PASS | nav anchors land at same offsets (0,0,0,603 for contact), tech card expand changes content, project hover ok, 9 external links identical with `_blank noopener noreferrer` |
| V-4 | PASS | zero console error/warning, pageerror, failed requests, 4xx/5xx on both targets, all viewports; `document.fonts.status` loaded |
| V-5 | PASS | reduced motion: no errors, doc height 10321 equal |
| V-6 | PASS | JS disabled: server-rendered body identical length (4583) and text hash of HTML equal; (no `h1` exists on either) |
| V-7 | INFO | headers equal except ETag (build hash): cache-control `s-maxage=31536000`, `x-powered-by: Next.js` unchanged |
| V-8 | PASS | `.next/standalone` 58 MB vs 53 MB (+9.4 %), `.next/static` 1012 KB vs 1.1 MB |
| V-canvas | PASS | particle canvas present and non-blank on candidate (12075 non-transparent px) |
| 404 page | PASS | `/non-existent-path` 404 on both |

### Mobile V-1 stabilization attempt (follow-up, 390 and 360)
Four stabilization strategies were tried, each with a baseline-vs-baseline control and the 0.1 percent threshold kept, no real content masked: (1) `reducedMotion: reduce` (the site's GSAP code does not honor it; timeline still 1.7 %), (2) longer settle (3 s), (3) landing each section at its bottom, nudging scroll and waiting 7 s so scrubbed reveals finish, (4) a fresh browser process per target. In every variant the control still exceeds the threshold (timeline 2.4 to 3.6 %, projects 1.0 to 1.4 %, persona 0.3 to 0.5 %), and the candidate shows the same sections at the same magnitude (e.g. 360 timeline 5.5 % candidate vs 3.6 % control). The diff images show the text of timeline cards shifted by about 1 px (scrubbed GSAP/transform sub-pixel position), in a pattern that varies run to run and not by target. Result: mobile pixel parity cannot be stabilized with Playwright alone; V-1 mobile stays NOT VERIFIED. Non-pixel parity on mobile (text, links, images, document height, pin-spacer metrics, console/network) is equal. Options for a DECISION: freeze GSAP via a test hook in the app (product change, out of QA scope), or accept a human visual review of the 390/360 screenshots. Evidence: `docs/qa/evidence/parity-mobile-stabilized*.log`; the script supports `ONLY_VP`, `REDUCED`, `STABLE`, `FRESH` env switches.

### CI gate (R2 S1)
| ID | Result | Evidence |
|---|---|---|
| W-1 | PASS | jobs audit / build-push (`needs: audit`) / bump-gitops (`needs: build-push`); audit has `permissions: contents: read`, no secrets, frozen-lockfile `--ignore-scripts`, audit, lint, test, pnpm 10.27.0; no `continue-on-error`, no `|| true`. Observation: audit runs Node 24 while the image uses Node 20 |
| W-2 | NOT VERIFIED | actionlint not installed; YAML parsed with PyYAML only (syntax ok) |
| W-3 | PASS | no `if:` anywhere in the workflow; `build-push` cannot run on skipped/failed audit. Observation: `on.push.paths` does not include `pnpm-workspace.yaml` (override changes would not trigger it) and there is no PR trigger (F1 scope, SR-CI-7) |
| W-4 | NOT VERIFIED | needs a push to GitHub; forbidden here |
| W-4b | PASS (partial) | baseline lockfile `pnpm audit --prod --audit-level=high` exit 1 (39 vulns: 5 critical, 16 high, 16 moderate, 2 low). Proves the command, not the `needs` wiring |
| W-5 | PASS | the same commands on the fixed state are green (A-2, L-1, L-4) |
| W-6 | PASS | audit against an unreachable registry exits 1 (fail closed) |

### Ephemeral environment (ADR 0012)
| ID | Result | Evidence |
|---|---|---|
| E-1 | PASS | all evidence tied to head `591443d` |
| E-2 | NOT VERIFIED | artifacts are in `docs/qa/evidence/` and local scratchpad; linking in Linear is for the orchestrator |
| E-3 | PASS | N/A items: compose/API/DB/contract tests, headers CSP, SR-IMG-6, Lighthouse, kustomize (no change in this story) |
| E-4 | PASS | validation done before the story PR merge |

## Findings / escalations
1. DECISION: arm64 verification (D-1..D-5) must run on `ubuntu-24.04-arm` or an arm host (throwaway branch CI is a push, needs user approval). RESOLVED 2026-11-28: the user decided to verify arm64 and the push gate on promotion (EOB-261); see the verdict section.
2. DECISION: mobile pixel flakiness policy (mask GSAP reveals or accept the noise floor); no playwright devDependency was added, the spec runs from a scratch dir. Adding `@playwright/test` would change package.json/lockfile and the audit surface.
3. Pre-existing, not caused by the upgrade: image 380 MB > NFR-C7 300 MB; node:20 base EOL (D-HF-1); no `.dockerignore`; `x-powered-by` exposed.
4. Behavior change: `/_next/image` returns 404 instead of 400 for nonexistent/traversal sources (still rejected).
