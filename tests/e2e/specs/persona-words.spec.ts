import { expect, type Page, test } from '@playwright/test';

// EOB-360 / EOB-362: PersonaWords advances one word per scroll gesture.
// Real chromium; no API needed (PersonaWords is static). Ephemeral project only.
const COUNT = 4;
const SETTLE_MS = 1800; // scrub 0.5 + snap max 0.5 + delay, with margin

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
          console.log(`[${m.name}] down #${i}: ${o.map((v) => v.toFixed(2))}`);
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
