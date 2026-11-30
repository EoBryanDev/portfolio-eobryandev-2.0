import { expect, test } from '@playwright/test';

// EOB-289: Career fed by the API `ci` seed. Ephemeral project only.
const ORDER = [
  'Fullstack Developer',
  'Bacharelado em Engenharia de Software',
  'Técnico em Desenvolvimento Web Full Stack',
];

test.describe('career (web-content: flag on reads the API)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });

  test('entries follow the seed order', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('heading', { name: 'Trajetória Profissional & Educação' })
      .scrollIntoViewIfNeeded();
    const titles = await page.locator('.timeline-item h3').allTextContents();
    expect(titles).toEqual(ORDER);
    await expect(
      page.getByText('Senior Sistemas (Senior Mega)'),
    ).toBeAttached();
    await expect(page.getByText('2022 - 2025')).toBeAttached();
    await expect(page.getByText('2020 - 2022')).toBeAttached();
  });

  test('entry with endDate null is labelled "Atualmente"', async ({ page }) => {
    await page.goto('/');
    const first = page.locator('.timeline-item').first();
    await first.scrollIntoViewIfNeeded();
    await expect(first.getByText('Dez 2022 - Atualmente')).toBeVisible();
    // the closed entries must not claim to be current
    await expect(
      page.locator('.timeline-item').nth(1).getByText('Atualmente'),
    ).toHaveCount(0);
    await expect(
      page.locator('.timeline-item').nth(2).getByText('Atualmente'),
    ).toHaveCount(0);
  });

  // Needs a web started with the API unreachable (WEB_DOWN_URL), nothing cached.
  test('API down: unavailable card under the section heading', async ({
    page,
  }) => {
    test.skip(
      !process.env.WEB_DOWN_URL,
      'set WEB_DOWN_URL (web with API down)',
    );
    const res = await page.goto(process.env.WEB_DOWN_URL as string);
    expect(res?.status()).toBe(200);
    const heading = page.getByRole('heading', {
      name: 'Trajetória Profissional & Educação',
    });
    await expect(heading).toBeVisible();
    const card = page.locator('section', { has: heading }).getByRole('status');
    await expect(card).toContainText('Conteúdo temporariamente indisponível');
    await expect(
      card.getByRole('link', { name: 'Tentar novamente' }),
    ).toBeVisible();
    await expect(page.locator('.timeline-item')).toHaveCount(0);
  });
});
