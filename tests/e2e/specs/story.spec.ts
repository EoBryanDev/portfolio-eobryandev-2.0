import { expect, test } from '@playwright/test';

// EOB-291: story section against the `ci` seed (3 `dev-passage-N` placeholders).
// WEB_BASELINE_URL is the flag-off web (compose web-baseline, port 3001).
const BASELINE_URL = process.env.WEB_BASELINE_URL ?? 'http://localhost:3001';

test.describe('story (ephemeral)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });
  test.use({ viewport: { width: 1280, height: 800 } });

  test('passages render in API order', async ({ page }) => {
    await page.goto('/');
    const items = page.locator('#story .story-passage');
    await expect(items).toHaveCount(3);
    const texts = await items.allTextContents();
    expect(texts.map((t) => t.match(/exemplo (\d)/)?.[1])).toEqual([
      '1',
      '2',
      '3',
    ]);
    await expect(page.locator('#story .story-counter')).toContainText('/ 03');
  });

  test('one pin and one scrub: counter advances with scroll', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const story = page.locator('#story');
    await expect(story).toHaveAttribute('data-motion', 'on');
    // exactly one pin-spacer wraps the story section
    await expect(page.locator('.pin-spacer:has(#story)')).toHaveCount(1);
    const top = await story.evaluate(
      (el) => el.getBoundingClientRect().top + window.scrollY,
    );
    const total = 3 * 0.8 * 800;
    const counter = page.locator('#story .story-counter-current');
    await page.evaluate((y) => window.scrollTo(0, y), top + 5);
    await expect(counter).toHaveText('01');
    await page.evaluate((y) => window.scrollTo(0, y), top + total * 0.95);
    await expect(counter).toHaveText('03', { timeout: 5000 });
    const last = page.locator('#story .story-passage').nth(2);
    await expect
      .poll(async () =>
        Number(await last.evaluate((e) => getComputedStyle(e).opacity)),
      )
      .toBeGreaterThan(0.5);
  });

  test('sits after PersonaWords with no gap and Tech Stack follows', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const order = await page.evaluate(() => {
      const idx = (el: Element | null) =>
        el
          ? Array.from(document.querySelectorAll('section')).indexOf(
              el as HTMLElement,
            )
          : -1;
      const persona =
        document.querySelector('.persona-word')?.closest('section') ?? null;
      const story = document.querySelector('#story');
      const tech =
        Array.from(document.querySelectorAll('h2'))
          .find((h) => h.textContent?.includes('Stack Tecnológico'))
          ?.closest('section') ?? null;
      return { p: idx(persona), s: idx(story), t: idx(tech) };
    });
    expect(order.p).toBeGreaterThanOrEqual(0);
    expect(order.s).toBe(order.p + 1);
    expect(order.t).toBe(order.s + 1);
    // no gap: the story spacer starts where the PersonaWords spacer ends
    const gap = await page.evaluate(() => {
      const wrap = (el: Element | null) =>
        (el?.closest('.pin-spacer') ?? el) as HTMLElement | null;
      const p = wrap(
        document.querySelector('.persona-word')?.closest('section') ?? null,
      );
      const s = wrap(document.querySelector('#story'));
      if (!p || !s) return null;
      return s.getBoundingClientRect().top - p.getBoundingClientRect().bottom;
    });
    expect(gap).not.toBeNull();
    expect(Math.abs(gap ?? 999)).toBeLessThanOrEqual(1);
  });

  test('flag off: no story element and no pin spacer', async ({ page }) => {
    const res = await page.goto(BASELINE_URL);
    expect(res?.status()).toBe(200);
    await expect(page.locator('#story')).toHaveCount(0);
    await expect(page.locator('.pin-spacer:has(#story)')).toHaveCount(0);
    await expect(page.getByText('Minha história')).toHaveCount(0);
  });
});
