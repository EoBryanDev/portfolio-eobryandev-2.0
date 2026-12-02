import { expect, type Page, test } from '@playwright/test';

// EOB-360 / EOB-362: PersonaWords advances one word per scroll gesture.
// Real chromium; no API needed (PersonaWords is static). Ephemeral project only.
const COUNT = 4;
const SETTLE_MS = 1800; // step tween 0.6 + cooldown 0.15, with margin

const opacities = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.persona-word')).map(
      (el) => Number(getComputedStyle(el).opacity),
    ),
  );

// Index of the single fully visible word; -1 when none or ambiguous.
async function current(page: Page) {
  const o = await opacities(page);
  const full = o.flatMap((v, i) => (v > 0.99 ? [i] : []));
  const others = o.filter((v) => v > 0.01).length;
  return full.length === 1 && others === 1 ? full[0] : -1;
}

async function settle(page: Page) {
  await page.waitForTimeout(SETTLE_MS);
}

async function pinToSection(page: Page) {
  await page.goto('/');
  await page.waitForSelector('.persona-word', { state: 'attached' });
  await page.evaluate(() => {
    const s = document.querySelector('.persona-word')?.closest('section');
    window.scrollTo(0, (s?.getBoundingClientRect().top ?? 0) + window.scrollY);
  });
  await settle(page);
  expect(await current(page)).toBe(0);
}

type Gesture = (page: Page, dir: 1 | -1) => Promise<void>;

const wheel: Gesture = async (page, dir) => {
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, dir * 150);
  await settle(page);
};

// Touch swipe via CDP (finger moves opposite to scroll direction).
const swipe: Gesture = async (page, dir) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', {
    x: 200,
    y: 500,
    yDistance: -dir * 150,
    gestureSourceType: 'touch',
    speed: 800,
  });
  await settle(page);
};

const modes: { name: string; gesture: Gesture; mobile: boolean }[] = [
  { name: 'wheel (desktop)', gesture: wheel, mobile: false },
  { name: 'touch swipe (390x844)', gesture: swipe, mobile: true },
];

test.describe('persona-words (web-content: single-step scroll)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });

  for (const m of modes) {
    test.describe(m.name, () => {
      test.use(
        m.mobile
          ? {
              viewport: { width: 390, height: 844 },
              hasTouch: true,
              isMobile: true,
            }
          : { viewport: { width: 1280, height: 800 } },
      );

      test('one gesture advances exactly one word, then back up', async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text());
        });
        page.on('pageerror', (e) => errors.push(e.message));
        await pinToSection(page);

        for (let i = 1; i < COUNT; i++) {
          await m.gesture(page, 1);
          const o = await opacities(page);
          expect(await current(page), `after down #${i}`).toBe(i);
          expect(o[i - 1]).toBeLessThan(0.01);
        }
        for (let i = COUNT - 2; i >= 0; i--) {
          await m.gesture(page, -1);
          expect(await current(page), `after up to ${i}`).toBe(i);
        }
        expect(errors).toEqual([]);
      });

      test('one more gesture after the last word releases the pin', async ({
        page,
      }) => {
        await pinToSection(page);
        for (let i = 1; i < COUNT; i++) await m.gesture(page, 1);
        expect(await current(page)).toBe(COUNT - 1);
        const before = await page.evaluate(() => window.scrollY);
        await m.gesture(page, 1);
        const sectionTop = await page.evaluate(() => {
          const s = document.querySelector('.persona-word')?.closest('section');
          return s ? s.getBoundingClientRect().top : 0;
        });
        const after = await page.evaluate(() => window.scrollY);
        expect(after).toBeGreaterThan(before);
        // pinned section has left the viewport top: page moved on
        expect(sectionTop).toBeLessThan(0);
      });
    });
  }

  test.describe('loading already scrolled', () => {
    for (const where of ['inside the section', 'past the section']) {
      test(`reload ${where} does not throw`, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto('/');
        await page.waitForSelector('.persona-word', { state: 'attached' });
        const y = await page.evaluate((w) => {
          const s = document.querySelector('.persona-word')?.closest('section');
          const top = (s?.getBoundingClientRect().top ?? 0) + window.scrollY;
          return w === 'inside the section' ? top + 50 : top + 800;
        }, where);
        await page.evaluate((v) => window.scrollTo(0, v), y);
        await page.waitForTimeout(500);
        await page.reload();
        await page.waitForSelector('.persona-word', { state: 'attached' });
        await settle(page);
        expect(errors).toEqual([]);
        expect(await page.locator('.persona-word').count()).toBe(COUNT);
      });
    }
  });

  test.describe('leaving the pinned range', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('End, Home, wheel and Space scroll natively once outside the range', async ({
      page,
    }) => {
      await pinToSection(page);
      await page.mouse.move(200, 300);
      const y = () => page.evaluate(() => window.scrollY);

      await page.keyboard.press('End');
      await page.waitForTimeout(600);
      const bottom = await y();
      expect(bottom).toBeGreaterThan(1500);

      // Observer must be off: wheel up and Space/PageUp scroll natively,
      // with no jump back to the pinned section and no word stepping.
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(500);
      const afterWheel = await y();
      expect(afterWheel).toBeLessThan(bottom);
      expect(bottom - afterWheel).toBeGreaterThan(200);
      await page.keyboard.press('PageUp');
      await page.waitForTimeout(500);
      expect(await y()).toBeLessThan(afterWheel);
      const before = await y();
      await page.keyboard.press('Space');
      await expect.poll(y).toBeGreaterThan(before);
      expect(await current(page)).toBe(0);

      await page.keyboard.press('Home');
      await page.waitForTimeout(600);
      expect(await y()).toBe(0);
      await page.keyboard.press('Space');
      await page.waitForTimeout(600);
      expect(await y()).toBeGreaterThan(0);
      expect(await current(page)).toBe(0);
    });
  });

  test.describe('reduced motion', () => {
    test.use({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });

    test('all words visible as a list, no pin', async ({ page }) => {
      await page.goto('/');
      await page.waitForSelector('.persona-word', { state: 'attached' });
      await page.waitForTimeout(500);
      const words = page.locator('.persona-word');
      await expect(words).toHaveCount(COUNT);
      for (let i = 0; i < COUNT; i++) {
        await words.nth(i).scrollIntoViewIfNeeded();
        await expect(words.nth(i)).toBeVisible();
        await expect
          .poll(() => words.nth(i).evaluate((e) => getComputedStyle(e).opacity))
          .toBe('1');
        expect(
          await words.nth(i).evaluate((e) => getComputedStyle(e).position),
        ).toBe('static');
      }
      await expect(page.locator('.pin-spacer')).toHaveCount(0);
    });
  });
});
