import { expect, type Page, test } from '@playwright/test';

/**
 * EOB-302 visual regression: `web` (PR image, baseURL) vs `web-baseline` (production image, BASELINE_URL).
 *
 * Tolerance is NOT guessed. For every viewport a CONTROL run captures the baseline against itself
 * (two independent browser contexts). The worst per-section pixel ratio observed in the control
 * becomes the noise floor; the candidate tolerance is
 *   maxDiffPixelRatio = max(controlWorst * CONTROL_FACTOR, MIN_TOLERANCE)
 * (CONTROL_FACTOR=2, MIN_TOLERANCE=0.0005 = 0.05% of pixels; override with VISUAL_MIN_TOLERANCE).
 * A candidate section above tolerance fails and its baseline/actual/diff PNGs are attached to the
 * Playwright HTML report (tests/e2e/playwright-report), which CI uploads as an artifact.
 *
 * Masked (hidden via CSS, identical in both runs): particle canvas, binary pattern and the infinite
 * hero marquee (time based) and the hero portrait image (different source asset, see HERO_PORTRAIT_MASK). GSAP ignores prefers-reduced-motion, so animation is settled by scrolling
 * each section to its bottom and waiting, not by reduced motion.
 *
 * Mobile (360): EOB-204 saw ~1px sub-pixel shifts and an unstable baseline-vs-baseline control.
 * Mobile is therefore only strict when its own control is stable (control ratio <= MOBILE_CONTROL_MAX);
 * otherwise it is skipped at runtime with the measured value and reported NOT VERIFIED.
 */
const BASELINE_URL = process.env.BASELINE_URL ?? 'http://localhost:3001';
const CONTROL_FACTOR = 2;
const MIN_TOLERANCE = Number(process.env.VISUAL_MIN_TOLERANCE ?? '0.0005');
const MOBILE_CONTROL_MAX = 0.005;

const VIEWPORTS = [
  { name: '360', width: 360, height: 800, mobile: true },
  { name: '768', width: 768, height: 1024, mobile: false },
  { name: '1280', width: 1280, height: 800, mobile: false },
  { name: '1920', width: 1920, height: 1080, mobile: false },
];
const SECTIONS: Record<string, string> = {
  hero: 'main section:nth-of-type(1)',
  persona: 'main section:nth-of-type(2)',
  tech: '#tech-stack',
  timeline: '#timeline',
  projects: '#projects',
  contact: '#contact',
};
// EOB-343: only the project media area is neutralized in the projects section; production has no
// project images yet, so everything else must stay pixel-identical (flag-on web vs flag-off
// web-baseline). The owner approved the media box becoming 16:9 (`aspect-video`, ProjectImage)
// instead of the old fixed `h-48 sm:h-56` box, so the two pages differ in height by design. The
// media box is the first child of `.project-card` on BOTH pages (verified against
// origin/main ProjectShowcase.tsx); it gets the same fixed height and its content is hidden
// (image vs "Sem Imagem"/icon fallback), so card layout, text and spacing are still compared.
const PROJECT_MEDIA_MASK =
  '#projects .project-card>div:first-child{height:200px !important;aspect-ratio:auto !important}#projects .project-card>div:first-child>*{visibility:hidden !important}';
// Hero portrait: baseline serves the static /hero-me.png (2268px PNG, optimizer without `sizes`); the
// flag-on web serves the bucket asset (1600px WebP re-encoded by prepare-image, D-221-6) with `sizes`,
// so the optimizer picks another width and lossy encode. The pixels legitimately differ (same box,
// same aspect); hidden, not removed, so the layout is still compared.
const HERO_PORTRAIT_MASK =
  'img[alt="Mauricio Bryan"]{visibility:hidden !important}';
const MASK_CSS = `canvas,#binary-pattern,div.mix-blend-difference{visibility:hidden !important}${PROJECT_MEDIA_MASK}${HERO_PORTRAIT_MASK}`;

type Shots = Record<string, Buffer>;

async function capture(
  browser: import('@playwright/test').Browser,
  url: string,
  vp: (typeof VIEWPORTS)[number],
): Promise<Shots> {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    deviceScaleFactor: 1,
  });
  try {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const total = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    for (let y = 0; y <= total; y += 200) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(1500);
    await page.addStyleTag({ content: MASK_CSS });
    const out: Shots = {};
    for (const [name, sel] of Object.entries(SECTIONS)) {
      const el = page.locator(sel).first();
      if (!(await el.count())) continue;
      // land at the section bottom so scrubbed reveals are complete, nudge, let tweens settle
      await page.evaluate((q) => {
        const e = document.querySelector(q);
        if (!e) return;
        const r = e.getBoundingClientRect();
        window.scrollTo(
          0,
          Math.max(0, window.scrollY + r.bottom - window.innerHeight + 1),
        );
      }, sel);
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.scrollBy(0, 1));
      await page.waitForTimeout(1200);
      out[name] = await el.screenshot({ animations: 'disabled' });
    }
    return out;
  } finally {
    await ctx.close();
  }
}

/** Pixel diff in the browser (no extra dependency). Returns ratio of differing pixels and a diff PNG. */
async function diff(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(
    async ([x, y]) => {
      const load = (s: string) =>
        new Promise<HTMLImageElement>((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = rej;
          i.src = `data:image/png;base64,${s}`;
        });
      const [ia, ib] = await Promise.all([load(x), load(y)]);
      if (ia.width !== ib.width || ia.height !== ib.height) {
        return {
          ratio: 1,
          png: '',
          size: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}`,
        };
      }
      const w = ia.width;
      const h = ia.height;
      const px = (i: HTMLImageElement) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d') as CanvasRenderingContext2D;
        g.drawImage(i, 0, 0);
        return g.getImageData(0, 0, w, h);
      };
      const da = px(ia);
      const db = px(ib);
      const o = new ImageData(w, h);
      let n = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d =
          Math.abs(da.data[i] - db.data[i]) +
          Math.abs(da.data[i + 1] - db.data[i + 1]) +
          Math.abs(da.data[i + 2] - db.data[i + 2]);
        if (d > 24) {
          n++;
          o.data.set([255, 0, 0, 255], i);
        } else o.data.set([da.data[i], da.data[i + 1], da.data[i + 2], 60], i);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      (c.getContext('2d') as CanvasRenderingContext2D).putImageData(o, 0, 0);
      return {
        ratio: n / (w * h),
        png: c.toDataURL('image/png').split(',')[1],
        size: `${w}x${h}`,
      };
    },
    [a.toString('base64'), b.toString('base64')],
  );
}

for (const vp of VIEWPORTS) {
  test.describe
    .serial(`visual ${vp.name}px`, () => {
      test.describe.configure({ timeout: 180_000 });
      let tolerance = MIN_TOLERANCE;
      let controlWorst = 0;
      let unstable = false;
      let baseShots: Shots = {};
      let candShots: Shots = {};

      test(`control: baseline vs baseline @${vp.name} @parity`, async ({
        browser,
        page,
      }, testInfo) => {
        test.skip(
          testInfo.project.name !== 'ephemeral',
          'ephemeral only (needs web-baseline)',
        );
        const [a, b] = [
          await capture(browser, BASELINE_URL, vp),
          await capture(browser, BASELINE_URL, vp),
        ];
        baseShots = a;
        // candidate captured once per viewport; section tests below only diff
        candShots = await capture(
          browser,
          (testInfo.project.use.baseURL as string) ?? 'http://localhost:3000',
          vp,
        );
        const rows: string[] = [];
        for (const name of Object.keys(a)) {
          if (!b[name]) continue;
          const r = await diff(page, a[name], b[name]);
          rows.push(`${name}=${r.ratio.toFixed(6)}`);
          controlWorst = Math.max(controlWorst, r.ratio);
          if (r.ratio > 0 && r.png) {
            await testInfo.attach(`control-diff-${name}`, {
              body: Buffer.from(r.png, 'base64'),
              contentType: 'image/png',
            });
          }
        }
        unstable = vp.mobile && controlWorst > MOBILE_CONTROL_MAX;
        tolerance = Math.max(controlWorst * CONTROL_FACTOR, MIN_TOLERANCE);
        await testInfo.attach('control-summary', {
          body: `viewport=${vp.name} controlWorst=${controlWorst} tolerance=${tolerance} unstable=${unstable}\n${rows.join('\n')}`,
          contentType: 'text/plain',
        });
        expect(Object.keys(a).length, 'sections captured').toBeGreaterThan(0);
        if (!vp.mobile) {
          // desktop/tablet were pixel-identical in EOB-204; a noisy control means the harness is broken
          expect(
            controlWorst,
            `control must be stable on desktop/tablet: ${rows.join(' ')}`,
          ).toBeLessThanOrEqual(0.01);
        }
      });

      for (const name of Object.keys(SECTIONS)) {
        test(`${name} @${vp.name}: web vs web-baseline @parity`, async ({
          browser,
          page,
        }, testInfo) => {
          test.skip(
            testInfo.project.name !== 'ephemeral',
            'ephemeral only (needs web-baseline)',
          );
          test.skip(
            unstable,
            `NOT VERIFIED: mobile control unstable (worst ${controlWorst}); sub-pixel noise per EOB-204, needs human review`,
          );
          const cand = candShots;
          const base = baseShots[name];
          expect(base, 'baseline capture from control').toBeTruthy();
          expect(cand[name], `section ${name} present in web`).toBeTruthy();
          const r = await diff(page, base, cand[name]);
          await testInfo.attach('baseline', {
            body: base,
            contentType: 'image/png',
          });
          await testInfo.attach('candidate', {
            body: cand[name],
            contentType: 'image/png',
          });
          if (r.png)
            await testInfo.attach('diff', {
              body: Buffer.from(r.png, 'base64'),
              contentType: 'image/png',
            });
          expect(
            r.ratio,
            `diff ratio ${r.ratio} (${r.size}) vs tolerance ${tolerance} (control ${controlWorst})`,
          ).toBeLessThanOrEqual(tolerance);
        });
      }
    });
}
