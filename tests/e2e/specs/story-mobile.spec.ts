import { expect, test } from '@playwright/test';

// EOB-293: story section on mobile (390x844) against the `ci` seed
// (3 `dev-passage-N` placeholders). Spec: D-235-2.
test.describe('story mobile (ephemeral)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });
  test.use({ viewport: { width: 390, height: 844 } });

  test('section fills the viewport height (min-h-svh)', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const story = page.locator('#story');
    await expect(story).toHaveAttribute('data-motion', 'on');
    const h = await story.evaluate((el) => el.getBoundingClientRect().height);
    // 1px border-top tolerance
    expect(h).toBeGreaterThanOrEqual(844 - 1);
    expect(h).toBeLessThanOrEqual(844 + 2);
  });

  test('progress bar is horizontal, spans the width and scales on X', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const story = page.locator('#story');
    await expect(story).toHaveAttribute('data-motion', 'on');
    const bar = page.locator('#story .story-progress');
    // scaleX(0) at the top gives a 0-width box, which Playwright calls hidden.
    await expect(bar).toBeAttached();
    expect(await bar.evaluate((el) => getComputedStyle(el).display)).toBe(
      'block',
    );
    const box = await bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    // unscaled layout size: w-full x h-0.5 (scaleX only shrinks the width)
    const layout = await bar.evaluate((el) => ({
      w: (el as HTMLElement).offsetWidth,
      h: (el as HTMLElement).offsetHeight,
    }));
    expect(layout.w).toBeGreaterThanOrEqual(388);
    expect(layout.h).toBeLessThanOrEqual(4);
    expect(box.h).toBeLessThanOrEqual(4);
    const top = await story.evaluate(
      (el) => el.getBoundingClientRect().top + window.scrollY,
    );
    const total = 3 * 0.8 * 844;
    await page.evaluate((y) => window.scrollTo(0, y), top + total * 0.5);
    await expect
      .poll(async () =>
        bar.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.width / (el as HTMLElement).offsetWidth;
        }),
      )
      .toBeGreaterThan(0.3);
    const mid = await bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.width / (el as HTMLElement).offsetWidth;
    });
    expect(mid).toBeLessThan(0.8);
    await page.evaluate((y) => window.scrollTo(0, y), top + total);
    await expect
      .poll(async () =>
        bar.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.width / (el as HTMLElement).offsetWidth;
        }),
      )
      .toBeGreaterThan(0.97);
  });

  test('no horizontal overflow', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    expect(m.sw).toBeLessThanOrEqual(m.cw);
  });

  test('pin and scrub: counter advances with scroll', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const story = page.locator('#story');
    await expect(story).toHaveAttribute('data-motion', 'on');
    await expect(page.locator('.pin-spacer:has(#story)')).toHaveCount(1);
    const top = await story.evaluate(
      (el) => el.getBoundingClientRect().top + window.scrollY,
    );
    const total = 3 * 0.8 * 844;
    const counter = page.locator('#story .story-counter-current');
    await page.evaluate((y) => window.scrollTo(0, y), top + 5);
    await expect(counter).toHaveText('01');
    await page.evaluate((y) => window.scrollTo(0, y), top + total * 0.95);
    await expect(counter).toHaveText('03', { timeout: 5000 });
  });
});
