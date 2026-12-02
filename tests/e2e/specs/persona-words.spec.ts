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
    test.skip(!testInfo.project.name.startsWith('ephemeral'), 'ephemeral only');
  });

  for (const m of modes) {
    test.describe(m.name, () => {
      test.beforeEach(({ browserName }) => {
        test.skip(
          m.mobile && browserName !== 'chromium',
          'CDP touch: chromium',
        );
      });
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
      // Native smooth scrolling takes a variable time: wait until it rests.
      const stable = async () => {
        let last = -1;
        for (let i = 0; i < 40; i++) {
          await page.waitForTimeout(250);
          const now = await y();
          if (now === last) return;
          last = now;
        }
      };

      await page.keyboard.press('End');
      await stable();
      const bottom = await y();
      expect(bottom).toBeGreaterThan(1500);

      // Observer must be off: wheel up and Space/PageUp scroll natively,
      // with no jump back to the pinned section and no word stepping.
      await page.mouse.wheel(0, -300);
      await stable();
      const afterWheel = await y();
      expect(afterWheel).toBeLessThan(bottom);
      expect(bottom - afterWheel).toBeGreaterThan(200);
      await page.keyboard.press('PageUp');
      await stable();
      expect(await y()).toBeLessThan(afterWheel);
      const before = await y();
      await page.keyboard.press('Space');
      await expect.poll(y).toBeGreaterThan(before);
      await stable();
      expect(await current(page)).toBe(0);

      await page.keyboard.press('Home');
      await expect.poll(y, { timeout: 10000 }).toBe(0);
      await page.keyboard.press('Space');
      await stable();
      expect(await y()).toBeGreaterThan(0);
      expect(await current(page)).toBe(0);
    });
  });

  // EOB-371: real browsers move the scroll position by far more than one
  // instant wheel event (bursts, smooth scrolling, trackpad momentum).
  test.describe('real-scroll robustness (EOB-371)', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    const sectionTop = (page: Page) =>
      page.evaluate(() => {
        const s = document.querySelector('.persona-word')?.closest('section');
        return s ? Math.round(s.getBoundingClientRect().top) : NaN;
      });
    // Document offset of the section when it is not pinned (pin-spacer top).
    const sectionOffset = (page: Page) =>
      page.evaluate(() => {
        const s = document.querySelector('.persona-word')?.closest('section');
        const spacer = s?.parentElement;
        const el = spacer?.classList.contains('pin-spacer') ? spacer : s;
        return Math.round((el?.getBoundingClientRect().top ?? 0) + scrollY);
      });
    const load = async (page: Page) => {
      await page.goto('/');
      await page.waitForSelector('.persona-word', { state: 'attached' });
      await page.waitForTimeout(500);
    };
    const burst = async (page: Page, delta: number, n = 10) => {
      await page.mouse.move(200, 300);
      await Promise.all(
        Array.from({ length: n }, () => page.mouse.wheel(0, delta)),
      );
      await settle(page);
    };
    // Exactly one word fully visible, the rest invisible, section pinned.
    const expectOneWordPinned = async (page: Page, label: string) => {
      const o = await opacities(page);
      const shown = o.map((v) => Math.round(v * 100) / 100);
      expect(
        o.filter((v) => v > 0.99).length,
        `${label}: full words ${shown}`,
      ).toBe(1);
      expect(
        o.filter((v) => v > 0.01).length,
        `${label}: visible words ${shown}`,
      ).toBe(1);
      await expect
        .poll(() => sectionTop(page), { message: `${label}: pinned at top` })
        .toBe(0);
    };

    test('wheel burst entering from above clamps to the pin and engages', async ({
      page,
    }) => {
      await load(page);
      const off = await sectionOffset(page);
      await page.evaluate((y) => window.scrollTo(0, y), off - 100);
      await page.waitForTimeout(300);
      await burst(page, 120);
      await expectOneWordPinned(page, 'burst down');
      // The first gesture after engaging steps once; the rest are absorbed.
      expect(await current(page)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => scrollY)).toBeLessThan(off + 900);
      // The Observer is in control: one more gesture steps, page stays put.
      const before = await current(page);
      await page.mouse.wheel(0, 150);
      await settle(page);
      expect(await current(page)).toBe(before + 1);
    });

    test('wheel burst entering from below clamps to the pin and engages', async ({
      page,
    }) => {
      // Go through the whole section first so the index is the last word,
      // as for a real user coming back up from the content below.
      await pinToSection(page);
      for (let i = 1; i < COUNT; i++) await wheel(page, 1);
      await wheel(page, 1); // release past the end
      const off = await sectionOffset(page);
      await page.evaluate((y) => window.scrollTo(0, y), off + 800 + 100);
      await page.waitForTimeout(300);
      await burst(page, -120);
      await expectOneWordPinned(page, 'burst up');
      expect(await current(page)).toBeGreaterThanOrEqual(2);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThanOrEqual(off);
    });

    test('Home/End jumps still scroll natively (no hijack)', async ({
      page,
    }) => {
      await load(page);
      await page.keyboard.press('End');
      await page.waitForTimeout(1200);
      const bottom = await page.evaluate(() => scrollY);
      expect(bottom).toBeGreaterThan(1500);
      await page.keyboard.press('Home');
      await expect
        .poll(() => page.evaluate(() => scrollY), { timeout: 10000 })
        .toBe(0);
      await page.keyboard.press('End');
      await expect
        .poll(() => page.evaluate(() => scrollY), { timeout: 10000 })
        .toBeGreaterThan(1500);
    });

    const anchorLands = async (page: Page, tap: boolean) => {
      await load(page);
      const link = page.locator('header a[href="#tech-stack"]').first();
      await (tap ? link.tap() : link.click());
      await page.waitForTimeout(2500);
      const r = await page.evaluate(() => {
        const t = document.querySelector('#tech-stack');
        const s = document.querySelector('.persona-word')?.closest('section');
        return {
          tech: Math.round(t?.getBoundingClientRect().top ?? 9999),
          persona: Math.round(s?.getBoundingClientRect().top ?? 9999),
        };
      });
      // tech-stack is at the top of the viewport; PersonaWords is not pinned.
      expect(Math.abs(r.tech)).toBeLessThan(200);
      expect(r.persona).toBeLessThan(0);
    };

    test('anchor click to #tech-stack lands there, not on the pin', async ({
      page,
    }) => {
      await anchorLands(page, false);
    });

    test.describe('touch', () => {
      test.use({ hasTouch: true });
      test('anchor tap to #tech-stack lands there, not on the pin', async ({
        page,
      }) => {
        await anchorLands(page, true);
      });
    });

    // A tap or Tab is not scrolling: a native jump (anchor, focus scroll) that
    // lands within one viewport past the pin must stay where the browser put it.
    for (const kind of ['tap (touchstart/touchend)', 'Tab key']) {
      test(`${kind} followed by a jump past the pin does not engage`, async ({
        page,
      }) => {
        await load(page);
        const off = await sectionOffset(page);
        if (kind === 'Tab key') {
          await page.keyboard.press('Tab');
        } else {
          await page.evaluate(() => {
            window.dispatchEvent(new Event('touchstart'));
            window.dispatchEvent(new Event('touchend'));
          });
        }
        const target = off + 800 + 700;
        await page.evaluate((y) => window.scrollTo(0, y), target);
        await page.waitForTimeout(800);
        expect(await page.evaluate(() => Math.round(scrollY))).toBe(target);
        expect(await sectionTop(page)).toBeLessThan(0);
      });
    }

    test('Tab from body never leaves the focused element behind the pin', async ({
      page,
    }) => {
      await load(page);
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(250);
        const hidden = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const top = document.elementFromPoint(
            r.left + r.width / 2,
            r.top + r.height / 2,
          );
          return !top || !(el === top || el.contains(top) || top.contains(el));
        });
        expect(hidden, `focused element hidden after Tab #${i + 1}`).toBe(
          false,
        );
      }
    });

    test('rapid up/down alternation never stacks words', async ({ page }) => {
      await pinToSection(page);
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 150);
      await page.waitForTimeout(300);
      let maxVisible = 0;
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, i % 2 ? -150 : 150);
        await page.waitForTimeout(30);
        const o = await opacities(page);
        maxVisible = Math.max(maxVisible, o.filter((v) => v > 0.01).length);
      }
      expect(maxVisible).toBeLessThanOrEqual(2);
      await settle(page);
      const o = await opacities(page);
      expect(o.filter((v) => v > 0.99)).toHaveLength(1);
      expect(o.filter((v) => v > 0.01)).toHaveLength(1);
    });

    test('leaving and re-entering mid-tween leaves one word', async ({
      page,
    }) => {
      await pinToSection(page);
      const off = await sectionOffset(page);
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 150);
      await page.waitForTimeout(100);
      await page.evaluate((y) => window.scrollTo(0, y), off - 400);
      await page.waitForTimeout(100);
      await page.evaluate((y) => window.scrollTo(0, y), off + 5);
      await page.waitForTimeout(100);
      await page.mouse.wheel(0, 150);
      await page.waitForTimeout(100);
      await page.mouse.wheel(0, -150);
      await settle(page);
      const o = await opacities(page);
      expect(o.filter((v) => v > 0.99)).toHaveLength(1);
      expect(o.filter((v) => v > 0.01)).toHaveLength(1);
    });

    test('window resize while pinned keeps one word and the pin', async ({
      page,
    }) => {
      await pinToSection(page);
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 150);
      await settle(page);
      for (const [w, h] of [
        [1000, 700],
        [1400, 900],
        [1280, 800],
      ]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(400);
      }
      await settle(page);
      await expectOneWordPinned(page, 'after resize');
      expect(await current(page)).toBe(1);
      await page.mouse.wheel(0, 150);
      await settle(page);
      expect(await current(page)).toBe(2);
    });

    test('reload in the middle of the section pins and steps', async ({
      page,
    }) => {
      await load(page);
      const off = await sectionOffset(page);
      await page.evaluate((y) => window.scrollTo(0, y), off + 50);
      await page.waitForTimeout(500);
      await page.reload();
      await page.waitForSelector('.persona-word', { state: 'attached' });
      await settle(page);
      await expectOneWordPinned(page, 'after reload');
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 150);
      await settle(page);
      expect(await current(page)).toBe(1);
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
