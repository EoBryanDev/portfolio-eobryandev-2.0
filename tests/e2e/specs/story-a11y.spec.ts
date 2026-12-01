import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// EOB-294 (D-235-3): axe wcag2a/wcag2aa on #story in both motion modes, and
// Tab passes through the section without trapping focus. `ci` seed, ephemeral only.
test.describe('story a11y (ephemeral)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const mode of ['no-preference', 'reduce'] as const) {
    test(`axe: no wcag2a/aa violations in #story (${mode})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: mode });
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#story')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .include('#story')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }

  for (const mode of ['no-preference', 'reduce'] as const) {
    test(`keyboard: Tab passes through #story without trapping (${mode})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: mode });
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const story = page.locator('#story');
      await expect(story).toHaveCount(1);
      // no focusable element lives inside the section
      await expect(
        story.locator(
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).toHaveCount(0);
      // Tab through the whole page: focus never lands inside #story and always moves on
      const seen = new Set<string>();
      let inside = 0;
      let moved = 0;
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const el = document.activeElement;
          return {
            inStory: !!el?.closest('#story'),
            id: el
              ? `${el.tagName}:${el.getAttribute('href') ?? el.id ?? ''}:${el.textContent?.slice(0, 20) ?? ''}`
              : '',
          };
        });
        if (info.inStory) inside++;
        if (!seen.has(info.id)) moved++;
        seen.add(info.id);
      }
      expect(inside).toBe(0);
      expect(moved).toBeGreaterThan(1);
    });
  }
});
