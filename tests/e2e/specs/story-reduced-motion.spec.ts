import { expect, test } from '@playwright/test';

// EOB-292 (D-235-1): reduced motion renders the static list, no pin/scrub.
// Runs against the `ci` seed (3 `dev-passage-N` placeholders).
test.describe('story reduced motion (ephemeral)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });
  test.use({ viewport: { width: 1280, height: 800 } });

  test('reduce: no data-motion, no pin-spacer, all passages visible in order', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const story = page.locator('#story');
    await expect(story).toHaveCount(1);
    await expect(story).not.toHaveAttribute('data-motion', /.*/);
    // PersonaWords pins elsewhere on the page: only #story must not be pinned.
    await expect(page.locator('.pin-spacer:has(#story)')).toHaveCount(0);

    const items = page.locator('#story .story-passage');
    await expect(items).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const item = items.nth(i);
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
      await expect
        .poll(async () =>
          Number(await item.evaluate((e) => getComputedStyle(e).opacity)),
        )
        .toBe(1);
    }
    const texts = await items.allTextContents();
    expect(texts.map((t) => t.match(/exemplo (\d)/)?.[1])).toEqual([
      '1',
      '2',
      '3',
    ]);
  });
});
