import { expect, test } from '@playwright/test';

// Production smoke (EOB-237). GET only, no secrets, no data mutation.
// Run: PROD_URL=https://eobryandev.synit.top [EXPECT_HEALTH=1] npx playwright test --project=production specs/production-smoke.spec.ts
// EXPECT_HEALTH=1 enables the checks that need cutover step 2 in production
// (/healthz, /readyz, security headers, CSP report-only). Without it they are skipped.
const expectHealth = process.env.EXPECT_HEALTH === '1';
const IMG = '/_next/image?url=%2Fhero-me.png&w=640&q=75';
const ACCEPT = { accept: 'image/avif,image/webp,*/*' };

test.describe.configure({ mode: 'parallel' });

async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  const r = await fn();
  console.log(`[timing] ${label}: ${Date.now() - t0} ms`);
  return r;
}

test.describe('sections', () => {
  test('home renders all five sections (or their unavailable state)', async ({
    page,
  }) => {
    const res = await timed('GET /', async () =>
      page.goto('/', { waitUntil: 'load' }),
    );
    expect(res?.status()).toBe(200);
    expect(res?.headers()['content-type']).toContain('text/html');
    // Hero and PersonaWords have no id: they are the first two <section> elements.
    expect(await page.locator('section').count()).toBeGreaterThanOrEqual(5);
    for (const id of ['tech-stack', 'timeline', 'projects']) {
      const section = page.locator(`#${id}`);
      await expect(section, `#${id} attached`).toBeAttached();
      const unavailable = section.getByText(/unavailable|indispon/i);
      const headings = section.locator('h2');
      expect(
        (await headings.count()) > 0 || (await unavailable.count()) > 0,
        `#${id} content or unavailable state`,
      ).toBe(true);
    }
    await expect(page.locator('#contact')).toBeAttached();
    await expect(page.locator('#binary-pattern')).toBeAttached(); // Hero
  });
});

test.describe('health', () => {
  for (const path of ['/healthz', '/readyz']) {
    test(`${path} 200 {"status":"ok"} no-store`, async ({ request }) => {
      test.skip(
        !expectHealth,
        'health endpoints ship in cutover step 2; set EXPECT_HEALTH=1 once live',
      );
      const res = await timed(`GET ${path}`, () => request.get(path));
      expect(res.status()).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok' });
      expect(res.headers()['cache-control']).toContain('no-store');
    });
  }
});

test.describe('headers', () => {
  test('/ and optimizer never expose X-Powered-By', async ({ request }) => {
    test.skip(
      !expectHealth,
      'the live pre-cutover image still sends X-Powered-By: Next.js; set EXPECT_HEALTH=1 once step 2 is live',
    );
    for (const p of ['/', IMG]) {
      const res = await request.get(p, { headers: ACCEPT });
      expect(res.headers()['x-powered-by'], p).toBeUndefined();
    }
  });

  test('/ carries SR-HDR-2 headers and CSP report-only', async ({
    request,
  }) => {
    test.skip(
      !expectHealth,
      'headers ship in cutover step 2; set EXPECT_HEALTH=1 once live',
    );
    const h = (await request.get('/')).headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['permissions-policy']).toBe(
      'camera=(), microphone=(), geolocation=()',
    );
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['content-security-policy-report-only']).toBeTruthy();
    expect(
      h['content-security-policy'],
      'report-only, not enforced',
    ).toBeUndefined();
  });
});

test.describe('optimizer', () => {
  test('/_next/image returns 200 image/webp', async ({ request }) => {
    const res = await timed('GET /_next/image', () =>
      request.get(IMG, { headers: ACCEPT }),
    );
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/webp');
    expect((await res.body()).length).toBeGreaterThan(0);
  });

  const negatives: Array<[string, string, number[]]> = [
    [
      'N-1 external URL',
      '/_next/image?url=https%3A%2F%2Fexample.com%2Fa.png&w=640&q=75',
      [400],
    ],
    [
      'N-2 IMDS SSRF',
      '/_next/image?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F&w=640&q=75',
      [400],
    ],
    [
      'N-3 protocol-relative',
      '/_next/image?url=%2F%2Fexample.com%2Fa.png&w=640&q=75',
      [400],
    ],
    [
      'N-6 nonexistent local',
      '/_next/image?url=%2Fnonexistent.png&w=640&q=75',
      [400, 404],
    ], // old pod 400, new pod 404
  ];
  for (const [name, url, allowed] of negatives) {
    test(`${name} rejected, never 5xx`, async ({ request }) => {
      const res = await timed(name, () =>
        request.get(url, { headers: ACCEPT }),
      );
      expect(res.status()).toBeLessThan(500);
      expect(res.status()).toBeGreaterThanOrEqual(400);
      expect(allowed).toContain(res.status());
    });
  }
});

test.describe('source maps', () => {
  test('no *.js.map under /_next/static', async ({ page, request }) => {
    await page.goto('/', { waitUntil: 'load' });
    const scripts = await page.$$eval('script[src]', (els) =>
      els.map((e) => (e as HTMLScriptElement).src),
    );
    const js = scripts.filter(
      (s) => s.includes('/_next/static/') && s.endsWith('.js'),
    );
    expect(js.length).toBeGreaterThan(0);
    for (const src of js) {
      const res = await request.get(`${src}.map`);
      expect(res.status(), `${src}.map`).not.toBe(200);
      expect(res.status()).toBeLessThan(500);
    }
  });
});
