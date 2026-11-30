import { expect, test } from '@playwright/test';

// EOB-286: Hero fed by the API `ci` seed (flag-on web). Ephemeral project only.
// Seed: location 'Itu, São Paulo, Brasil.', role 'Desenvolvedor Fullstack',
// portrait 'Mauricio Bryan' (webp from ASSETS_BASE_URL), education label from the primary entry.
test.describe('hero (web-content: flag on reads the API)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });

  test('shows the ci seed values and the marquee', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Itu, São Paulo, Brasil.')).toBeVisible();
    await expect(page.getByText(/DESENVOLVEDOR/i).first()).toBeVisible();
    await expect(page.getByText(/FULLSTACK/i).first()).toBeVisible();
    await expect(
      page.getByText('Engenharia de Software, Cruzeiro do Sul 2025'),
    ).toBeVisible();
    await expect(
      page.getByText('MAURICIO BRYAN DE ANDRADE VIANA').first(),
    ).toBeAttached();
    await expect(page.getByText('Indisponível no momento')).toHaveCount(0);
  });

  test('portrait is served through /_next/image as avif or webp', async ({
    page,
  }) => {
    const imgResponse = page.waitForResponse((r) =>
      r.url().includes('/_next/image'),
    );
    await page.goto('/');
    const res = await imgResponse;
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/image\/(avif|webp)/);
    const img = page.getByRole('img', { name: 'Mauricio Bryan' });
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('src', /\/_next\/image\?url=/);
  });

  test('missing portrait keeps the layout and shows no broken image', async ({
    page,
  }) => {
    await page.goto('/');
    const section = page.locator('section').first();
    await expect(
      page.getByRole('img', { name: 'Mauricio Bryan' }),
    ).toBeVisible();
    const before = await section.boundingBox();

    // Fail the optimizer call: HeroPortrait onError hides itself (SPEC: no broken-image icon).
    await page.route('**/_next/image*', (r) => r.abort());
    await page.reload();
    await expect(page.getByText('Itu, São Paulo, Brasil.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Mauricio Bryan' })).toHaveCount(
      0,
    );
    await expect(
      page.getByText('MAURICIO BRYAN DE ANDRADE VIANA').first(),
    ).toBeAttached();
    const after = await section.boundingBox();
    expect(after?.height).toBe(before?.height);
    expect(after?.width).toBe(before?.width);
  });

  // Needs a web started with the API unreachable (WEB_DOWN_URL), nothing cached.
  test('API down: fields are replaced inline, name and marquee stay', async ({
    page,
  }) => {
    test.skip(
      !process.env.WEB_DOWN_URL,
      'set WEB_DOWN_URL (web with API down)',
    );
    const res = await page.goto(process.env.WEB_DOWN_URL as string);
    expect(res?.status()).toBe(200);
    await expect(
      page.getByRole('status').filter({ hasText: 'Indisponível no momento' }),
    ).not.toHaveCount(0);
    await expect(
      page.getByText('MAURICIO BRYAN DE ANDRADE VIANA').first(),
    ).toBeAttached();
    await expect(page.getByRole('img', { name: 'Mauricio Bryan' })).toHaveCount(
      0,
    );
  });
});
