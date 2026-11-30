import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

/**
 * EOB-273 FR-12 in the ephemeral stack (web-content spec: "A failing section shows a friendly
 * pt-BR message", "Section content is cached and served stale on error").
 * Dedicated web instances (docker run on the compose network) so the shared `web` is untouched.
 * A fault-injection proxy (node from the web image, no extra image) fronts the API and can answer
 * 503 for chosen paths. Ephemeral project only; serial because it stops/starts containers.
 */
const NET = process.env.EPHEMERAL_NETWORK ?? 'portfolio-ephemeral_default';
const IMAGE = process.env.WEB_IMAGE ?? 'portfolio-web:pr';
const UNAVAILABLE = 'Conteúdo temporariamente indisponível';

const docker = (...a: string[]) =>
  execFileSync('docker', a, { encoding: 'utf8' }).trim();

const PROXY_JS = `
const http=require('http');let fail=[];
http.createServer((q,s)=>{
 if(q.url.startsWith('/__fail')){fail=(new URL(q.url,'http://x').searchParams.get('p')||'').split(',').filter(Boolean);s.end('ok');return}
 if(fail.some(p=>q.url.startsWith(p))){s.writeHead(503,{'retry-after':'1'});s.end('{}');return}
 const r=http.request({host:'api',port:3001,path:q.url,method:q.method,headers:q.headers},u=>{s.writeHead(u.statusCode,u.headers);u.pipe(s)});
 r.on('error',()=>{s.writeHead(502);s.end()});q.pipe(r)
}).listen(3001,'0.0.0.0')`;

const started: string[] = [];
function runWeb(name: string, port: number, env: Record<string, string>) {
  const e = Object.entries({
    NODE_ENV: 'production',
    PORT: '3000',
    HOSTNAME: '0.0.0.0',
    FEATURE_CONTENT_API: 'true',
    FEATURE_STORY_SECTION: 'true',
    API_TIMEOUT_MS: '1500',
    CONTENT_REVALIDATE_SECONDS: '0',
    // readContentEnv fails without it and every section falls back (kind "config").
    ASSETS_BASE_URL:
      process.env.ASSETS_BASE_URL ??
      'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/',
    ...env,
  }).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
  docker('rm', '-f', name);
  docker(
    'run',
    '-d',
    '--name',
    name,
    '--network',
    NET,
    '--user',
    '1001:1001',
    '--read-only',
    '--tmpfs',
    '/tmp',
    '-p',
    `127.0.0.1:${port}:3000`,
    ...e,
    IMAGE,
  );
  started.push(name);
}
async function waitUp(url: string, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`not up: ${url}`);
}
async function setFail(paths: string) {
  docker(
    'exec',
    'fx-proxy',
    '/nodejs/bin/node',
    '-e',
    `fetch('http://127.0.0.1:3001/__fail?p=${paths}').then(()=>0)`,
  );
}

test.describe
  .serial('FR-12 content fallback', () => {
    test.beforeEach(({ browserName: _b }, testInfo) => {
      test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
    });
    test.afterAll(() => {
      for (const n of started) {
        try {
          docker('rm', '-f', n);
        } catch {}
      }
    });

    test('API fully down: 200 <= 2.0 s, static parts render, unavailable cards, no story', async ({
      page,
    }) => {
      // Unreachable host instead of stopping the shared `api`: other spec files run in
      // parallel against the shared `web` and would see the fallback.
      runWeb('fx-web-down', 3110, {
        API_BASE_URL: 'http://api-down.invalid:3001',
      });
      await waitUp('http://127.0.0.1:3110/readyz');
      const t0 = Date.now();
      const res = await page.goto('http://127.0.0.1:3110/');
      expect(res?.status()).toBe(200);
      expect(Date.now() - t0, 'ttfb+load of fallback page').toBeLessThanOrEqual(
        2000,
      );
      await expect(page.locator('header').first()).toBeVisible();
      await expect(page.locator('footer').first()).toBeVisible();
      await expect(page.getByText('eterno aprendiz').first()).toBeVisible();
      await expect(
        page.getByText('Indisponível no momento').first(),
      ).toBeVisible();
      for (const id of ['tech-stack', 'timeline', 'projects']) {
        const sec = page.locator(`#${id}`);
        await expect(sec.getByRole('heading').first()).toBeVisible();
        await expect(sec.getByText(UNAVAILABLE)).toBeVisible();
        await expect(sec.getByRole('status')).toBeVisible();
        await expect(
          sec.getByRole('link', { name: 'Tentar novamente' }),
        ).toBeVisible();
      }
      await expect(page.locator('#story')).toHaveCount(0);
    });

    test('one path 503: only Projects falls back; retry recovers', async ({
      page,
    }) => {
      await waitUp('http://127.0.0.1:3002/healthz').catch(() => undefined);
      // the proxy container reuses the web image with node as entrypoint
      docker('rm', '-f', 'fx-proxy');
      docker(
        'run',
        '-d',
        '--name',
        'fx-proxy',
        '--network',
        NET,
        '--entrypoint',
        '/nodejs/bin/node',
        IMAGE,
        '-e',
        PROXY_JS,
      );
      started.push('fx-proxy');
      await new Promise((r) => setTimeout(r, 1500));
      runWeb('fx-web-one', 3112, { API_BASE_URL: 'http://fx-proxy:3001' });
      await waitUp('http://127.0.0.1:3112/readyz');
      await setFail('/projects');
      const res = await page.goto('http://127.0.0.1:3112/');
      expect(res?.status()).toBe(200);
      const projects = page.locator('#projects');
      await expect(projects.getByText(UNAVAILABLE)).toBeVisible();
      await expect(
        page.locator('#tech-stack').getByText(UNAVAILABLE),
      ).toHaveCount(0);
      await expect(
        page.locator('#timeline').getByText(UNAVAILABLE),
      ).toHaveCount(0);
      await expect(page.getByText('Indisponível no momento')).toHaveCount(0);
      // retry: API path recovers, activate the control, no full navigation
      await setFail('');
      await page.evaluate(() => {
        (window as unknown as { __noNav: boolean }).__noNav = true;
      });
      await projects.getByRole('link', { name: 'Tentar novamente' }).click();
      await expect(projects.getByText(UNAVAILABLE)).toHaveCount(0, {
        timeout: 10_000,
      });
      expect(
        await page.evaluate(
          () => (window as unknown as { __noNav?: boolean }).__noNav,
        ),
      ).toBe(true);
    });

    test('stale-on-error: CONTENT_REVALIDATE_SECONDS > 0 keeps last good content', async ({
      page,
    }) => {
      runWeb('fx-web-stale', 3113, {
        API_BASE_URL: 'http://fx-proxy:3001',
        CONTENT_REVALIDATE_SECONDS: '2',
      });
      await waitUp('http://127.0.0.1:3113/readyz');
      await setFail('');
      await page.goto('http://127.0.0.1:3113/');
      await expect(
        page.locator('#projects').getByText(UNAVAILABLE),
      ).toHaveCount(0);
      const before = await page.locator('#projects').innerText();
      await setFail('/projects,/hero,/tech-stack,/career');
      await page.waitForTimeout(3500); // past the revalidate window
      await page.goto('http://127.0.0.1:3113/');
      await expect(
        page.locator('#projects').getByText(UNAVAILABLE),
      ).toHaveCount(0);
      expect(await page.locator('#projects').innerText()).toBe(before);
      await setFail('');
    });
  });
