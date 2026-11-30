import { expect, test } from '@playwright/test';

// EOB-288: Tech Stack fed by the API `ci` seed. Ephemeral project only.
const SEED = [
  {
    title: 'Fullstack',
    skills: [
      ['Node.js / Express', 'Avançado'],
      ['React.js / Next.js', 'Avançado'],
      ['TypeScript / JavaScript', 'Avançado'],
      ['PL/SQL & PostgreSQL', 'Avançado'],
      ['MongoDB / Redis', 'Intermediário'],
      ['Tailwind CSS', 'Avançado'],
      ['IA', 'Intermediário'],
    ],
  },
  {
    title: 'DevOps',
    skills: [
      ['Docker / Containers', 'Avançado'],
      ['Kubernetes', 'Intermediário'],
      ['Ansible / Terraform', 'Intermediário'],
      ['Linux', 'Intermediário'],
      ['Git', 'Avançado'],
      ['Pipelines CI/CD', 'Intermediário'],
      ['Cloud Computing', 'Básico'],
    ],
  },
  {
    title: 'Soft Skills',
    skills: [
      ['Inglês Profissional', 'Intermediário'],
      ['Comunicação Técnica', 'Avançado'],
      ['Engenharia Iterativa', 'Avançado'],
      ['Resolução de Problemas', 'Avançado'],
      ['Colaboração & Ágil', 'Avançado'],
    ],
  },
] as const;

test.describe('tech stack (web-content: flag on reads the API)', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  });

  test('categories follow the seed order', async ({ page }) => {
    await page.goto('/');
    const tech = page.getByRole('heading', {
      name: 'Stack Tecnológico & Competências',
    });
    await tech.scrollIntoViewIfNeeded();
    const titles = await page.locator('.tech-categories h3').allTextContents();
    expect(titles).toEqual(SEED.map((c) => c.title));
  });

  test('skills keep seed order and levels in each category', async ({
    page,
  }) => {
    await page.goto('/');
    await page
      .getByRole('heading', { name: 'Stack Tecnológico & Competências' })
      .scrollIntoViewIfNeeded();
    for (const [i, cat] of SEED.entries()) {
      const btn = page.getByRole('button', {
        name: new RegExp(`^${cat.title}`),
      });
      if ((await btn.getAttribute('aria-expanded')) !== 'true') {
        await btn.click();
      }
      await expect(btn).toHaveAttribute('aria-expanded', 'true');
      const rows = page
        .locator('.tech-category')
        .nth(i)
        .locator('div.grid > div');
      await expect(rows).toHaveCount(cat.skills.length);
      const texts = await rows.evaluateAll((els) =>
        els.map((e) =>
          Array.from(e.querySelectorAll('span')).map((s) => s.textContent),
        ),
      );
      expect(texts).toEqual(cat.skills.map(([n, l]) => [n, l]));
    }
  });

  test('expand interaction: one open at a time, toggle closes', async ({
    page,
  }) => {
    await page.goto('/');
    await page
      .getByRole('heading', { name: 'Stack Tecnológico & Competências' })
      .scrollIntoViewIfNeeded();
    const btn = (n: string) =>
      page.getByRole('button', { name: new RegExp(`^${n}`) });
    await expect(btn('Fullstack')).toHaveAttribute('aria-expanded', 'true');
    await expect(btn('DevOps')).toHaveAttribute('aria-expanded', 'false');
    await btn('DevOps').click();
    await expect(btn('DevOps')).toHaveAttribute('aria-expanded', 'true');
    await expect(btn('Fullstack')).toHaveAttribute('aria-expanded', 'false');
    await btn('DevOps').click();
    await expect(btn('DevOps')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.tech-category div.grid')).toHaveCount(0);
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
      name: 'Stack Tecnológico & Competências',
    });
    await expect(heading).toBeVisible();
    const section = page.locator('section', { has: heading });
    const card = section.getByRole('status');
    await expect(card).toContainText('Conteúdo temporariamente indisponível');
    await expect(card).toContainText(
      'Não foi possível carregar esta seção agora. Tente novamente em instantes.',
    );
    await expect(
      card.getByRole('link', { name: 'Tentar novamente' }),
    ).toBeVisible();
  });
});
