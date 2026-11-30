import { expect, test } from '@playwright/test';

// EOB-290: Projects section against the `ci` seed (production projects, none with an image).
// Spec: web-content "Images come from the bucket through the hardened optimizer". Ephemeral only.
const VIEWPORTS = [360, 768, 1280, 1920] as const;

test.describe('projects (ephemeral)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });

  test('cards without image show "Sem imagem" and every link is https only', async ({
    page,
  }) => {
    await page.goto('/');
    const heading = page.getByRole('heading', { name: 'Projetos em Destaque' });
    await heading.scrollIntoViewIfNeeded();
    const cards = page.locator('.project-card');
    await expect(cards).toHaveCount(5);
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      await expect(card.getByText('Sem imagem')).toBeVisible();
    }
    const hrefs = await cards
      .locator('a')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect(h).toMatch(/^https:\/\//);
  });

  for (const w of VIEWPORTS) {
    test(`media box is 16:9 with and without image @ ${w}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto('/');
      const cards = page.locator('.project-card');
      await expect(cards).toHaveCount(5);
      for (const card of await cards.all()) {
        await card.scrollIntoViewIfNeeded();
        // the media box is the aspect-video parent of the "Sem imagem" label or the image
        const box = card.locator('.aspect-video').first();
        const b = await box.boundingBox();
        expect(b).not.toBeNull();
        if (b) expect(Math.abs(b.width / b.height - 16 / 9)).toBeLessThan(0.03);
      }
    });
  }

  test('a project image, when present, is served by the optimizer as avif/webp and a broken one falls back to the same box', async ({
    page,
  }) => {
    await page.goto('/');
    const imgs = page.locator('.project-card img');
    const n = await imgs.count();
    // The ci seed has no project image (D-218-9): needs a seed with a bucket image.
    test.skip(n === 0, 'NOT VERIFIED: ci seed has no project image');
    for (const img of await imgs.all()) {
      await img.scrollIntoViewIfNeeded();
      const src = (await img.getAttribute('src')) ?? '';
      expect(src).toContain('/_next/image');
      const res = await page.request.get(src, {
        headers: { accept: 'image/avif,image/webp' },
      });
      if (res.status() === 200) {
        expect(res.headers()['content-type']).toMatch(/image\/(avif|webp)/);
      } else {
        // broken image: the card must show the placeholder in the same box
        const card = page.locator('.project-card', { has: img });
        await expect(card.getByText('Sem imagem')).toBeVisible();
      }
    }
  });

  test('optimizer refuses a host outside ASSETS_BASE_URL (SR-IMG)', async ({
    request,
  }) => {
    const res = await request.get(
      '/_next/image?url=https://example.com/x.png&w=640&q=75',
    );
    expect(res.status()).toBe(400);
    const local = await request.get('/_next/image?url=/etc/passwd&w=640&q=75');
    expect(local.status()).toBe(400);
  });
});
