import { expect, type Page, test } from '@playwright/test';

// EOB-243: five sections of the migrated site. Ephemeral project only.
const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 740 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'wide-1920', width: 1920, height: 1080 },
] as const;

const PERSONA_WORDS = [
  'eterno aprendiz',
  'pluviófilo',
  'amante da tecnologia',
  'otimista',
];

const PROJECTS = [
  {
    title: 'Synit e-commerce',
    live: 'https://synit-ecommerce.synit.space/',
    github: null,
  },
  {
    title: 'CyberAesthetic Portfolio Engine',
    live: null,
    github: 'https://github.com/EoBryanDev/my-portfolio',
  },
  {
    title: 'Health Check System',
    live: null,
    github: 'https://github.com/EoBryanDev/health-check-system',
  },
  {
    title: 'Workshop DevOps - Infra Control Plane',
    live: null,
    github: 'https://github.com/EoBryanDev/workshop-devops-aws',
  },
  {
    title: 'NLW AI Agents Web',
    live: null,
    github: 'https://github.com/EoBryanDev/nlw-agents-web',
  },
];

function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  return problems;
}

for (const vp of VIEWPORTS) {
  test.describe(`sections @ ${vp.name}`, () => {
    test.beforeEach(({ page: _page }, testInfo) => {
      test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
    });
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('all five sections render with texts, links and images, no errors', async ({
      page,
    }) => {
      const problems = trackProblems(page);
      await page.goto('/');
      await page.waitForLoadState('networkidle');

      // Hero
      await expect(page.getByText('Itu, São Paulo, Brasil.')).toBeVisible();
      await expect(page.getByText(/DESENVOLVEDOR/i).first()).toBeVisible();
      await expect(page.getByText(/FULLSTACK/i).first()).toBeVisible();
      await expect(
        page.getByText('Engenharia de Software, Cruzeiro do Sul 2025'),
      ).toBeVisible();
      const hero = page.getByRole('img', { name: 'Mauricio Bryan' });
      await expect(hero).toBeVisible();
      await expect
        .poll(() =>
          hero.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth),
        )
        .toBeGreaterThan(0);
      await expect(
        page.getByText('MAURICIO BRYAN DE ANDRADE VIANA').first(),
      ).toBeAttached();

      // PersonaWords (pinned): each word is in the DOM and becomes fully visible, one per wheel gesture
      const persona = page.locator('section:has(.persona-word)');
      await persona.scrollIntoViewIfNeeded();
      for (const w of PERSONA_WORDS) {
        await expect(page.locator('.persona-word', { hasText: w })).toHaveCount(
          1,
        );
      }
      // Pinned: Observer steps one word per wheel gesture (EOB-360/362).
      const start = await persona.evaluate(
        (el) => el.getBoundingClientRect().top + window.scrollY,
      );
      await page.evaluate((s) => window.scrollTo(0, s), start);
      await page.mouse.move(vp.width / 2, vp.height / 2);
      let seen = 0;
      for (const w of PERSONA_WORDS) {
        const idx = PERSONA_WORDS.indexOf(w);
        if (idx > 0) {
          await page.mouse.wheel(0, 150);
        }
        const word = page.locator('.persona-word', { hasText: w });
        await expect
          .poll(
            async () =>
              Number(await word.evaluate((e) => getComputedStyle(e).opacity)),
            {
              timeout: 5000,
            },
          )
          .toBeGreaterThan(0.99);
        seen++;
        // let the step tween and cooldown finish before the next gesture
        await page.waitForTimeout(900);
      }
      expect(seen).toBe(PERSONA_WORDS.length);
      // one more gesture releases the pin; the rest of the page scrolls natively
      await page.mouse.wheel(0, 150);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(start + 50);

      // Tech Stack
      const tech = page.getByRole('heading', {
        name: 'Stack Tecnológico & Competências',
      });
      await tech.scrollIntoViewIfNeeded();
      await expect(tech).toBeVisible();
      for (const t of ['Fullstack', 'DevOps', 'Soft Skills']) {
        await expect(
          page.getByRole('heading', { name: t, level: 3, exact: true }),
        ).toBeVisible();
      }

      // Career
      const career = page.getByRole('heading', {
        name: 'Trajetória Profissional & Educação',
      });
      await career.scrollIntoViewIfNeeded();
      await expect(career).toBeVisible();
      for (const t of [
        'Fullstack Developer',
        'Bacharelado em Engenharia de Software',
        'Técnico em Desenvolvimento Web Full Stack',
      ]) {
        const h = page.getByRole('heading', { name: t, level: 3, exact: true });
        await h.scrollIntoViewIfNeeded();
        await expect(h).toBeVisible();
        // entrance animation completed: card fully opaque
        await expect(
          h.locator('xpath=ancestor::*[contains(@class,"timeline-card")]'),
        ).toHaveCSS('opacity', '1');
      }
      await expect(
        page.getByText('Senior Sistemas (Senior Mega)'),
      ).toBeVisible();
      await expect(page.getByText('Dez 2022 - Atualmente')).toBeVisible();

      // Projects
      const projHeading = page.getByRole('heading', {
        name: 'Projetos em Destaque',
      });
      await projHeading.scrollIntoViewIfNeeded();
      await expect(projHeading).toBeVisible();
      const archive = page.getByRole('link', { name: 'Ver Arquivo Completo' });
      await expect(archive).toHaveAttribute(
        'href',
        'https://github.com/EoBryanDev',
      );
      await expect(archive).toHaveAttribute('target', '_blank');
      await expect(archive).toHaveAttribute('rel', /noopener/);
      for (const p of PROJECTS) {
        const h = page.getByRole('heading', { name: p.title, level: 3 });
        await h.scrollIntoViewIfNeeded();
        await expect(h).toBeVisible();
        const card = page.locator('.project-card', { has: h });
        await expect(card).toHaveCSS('opacity', '1');
        const gh = card.getByRole('link', {
          name: `GitHub repository for ${p.title}`,
        });
        const live = card.getByRole('link', {
          name: `Live demo for ${p.title}`,
        });
        if (p.github) {
          await expect(gh).toHaveAttribute('href', p.github);
          await expect(gh).toHaveAttribute('rel', /noopener/);
        } else await expect(gh).toHaveCount(0);
        if (p.live) await expect(live).toHaveAttribute('href', p.live);
        else await expect(live).toHaveCount(0);
        // cards have no imageUrl: the placeholder is the contract for now
        await expect(card.getByText('Sem Imagem')).toBeVisible();
      }

      expect(problems, problems.join('\n')).toEqual([]);
    });

    test('tech stack accordion expands and collapses', async ({ page }) => {
      await page.goto('/');
      const btn = (name: string) =>
        page.getByRole('button', { name: new RegExp(`^${name}`) });
      const tech = page.getByRole('heading', {
        name: 'Stack Tecnológico & Competências',
      });
      await tech.scrollIntoViewIfNeeded();
      const skill = (n: string) =>
        page.locator('.tech-categories').getByText(n, { exact: true });

      // default: Fullstack open, others closed
      await expect(btn('Fullstack')).toHaveAttribute('aria-expanded', 'true');
      await expect(skill('Node.js / Express')).toBeVisible();
      await expect(btn('DevOps')).toHaveAttribute('aria-expanded', 'false');
      await expect(skill('Kubernetes')).toHaveCount(0);

      // open DevOps: it replaces Fullstack
      await btn('DevOps').click();
      await expect(btn('DevOps')).toHaveAttribute('aria-expanded', 'true');
      await expect(skill('Kubernetes')).toBeVisible();
      await expect(btn('Fullstack')).toHaveAttribute('aria-expanded', 'false');
      await expect(skill('Node.js / Express')).toHaveCount(0);

      // soft skills
      await btn('Soft Skills').click();
      await expect(skill('Inglês Profissional')).toBeVisible();

      // collapse the open one
      await btn('Soft Skills').click();
      await expect(btn('Soft Skills')).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await expect(skill('Inglês Profissional')).toHaveCount(0);
    });
  });
}
