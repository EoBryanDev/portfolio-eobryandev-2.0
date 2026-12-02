import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// EOB-301: health endpoints, SR-HDR-2 headers, ADR 0013 report-only CSP,
// no X-Powered-By, no source maps, optimizer happy path and negatives.
// GET-only, so it is safe against any environment; scoped to ephemeral.
test.beforeEach(({ baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'ephemeral' || !baseURL,
    'ephemeral only',
  );
});

const ADR_0013_CSP = [
  "default-src 'self'",
  // Cloudflare injects the Web Analytics beacon at the edge.
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self'",
  // next/image emits style="color:transparent"; attribute styles cannot run code.
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

test.describe('health endpoints', () => {
  for (const path of ['/healthz', '/readyz']) {
    test(`${path} returns {"status":"ok"} with no-store`, async ({
      request,
    }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok' });
      expect(res.headers()['cache-control']).toContain('no-store');
    });
  }
});

test.describe('security headers on /', () => {
  test('SR-HDR-2 headers and ADR 0013 report-only CSP', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['permissions-policy']).toBe(
      'camera=(), microphone=(), geolocation=()',
    );
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['content-security-policy-report-only']).toBe(ADR_0013_CSP);
    expect(h['content-security-policy']).toBeUndefined();
  });

  test('no X-Powered-By on / and /_next/image', async ({ request }) => {
    const home = await request.get('/');
    expect(home.headers()['x-powered-by']).toBeUndefined();
    const img = await request.get(
      '/_next/image?url=%2Fhero-me.png&w=640&q=75',
      {
        headers: { accept: 'image/webp' },
      },
    );
    expect(img.headers()['x-powered-by']).toBeUndefined();
  });
});

test('no *.js.map served from /_next/static', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const assets = new Set(
    html.match(/\/_next\/static\/[^"')\s\\]+\.(?:js|css)/g) ?? [],
  );
  expect(assets.size).toBeGreaterThan(0);
  const maps = new Set<string>();
  for (const a of assets) {
    maps.add(`${a}.map`);
    if (a.endsWith('.js')) {
      const body = await (await request.get(a)).text();
      const m = body.match(/sourceMappingURL=([^\s*]+)/);
      if (m) maps.add(new URL(m[1], `http://x${a}`).pathname);
    }
  }
  for (const m of maps) {
    const res = await request.get(m);
    expect(res.status(), m).toBe(404);
  }
});

test.describe('/_next/image', () => {
  test('happy path returns 200 image/webp', async ({ request }) => {
    const res = await request.get(
      '/_next/image?url=%2Fhero-me.png&w=640&q=75',
      {
        headers: { accept: 'image/webp' },
      },
    );
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/webp');
  });

  const negatives: Array<[string, string, number[]]> = [
    [
      'N-1 remote host',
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
    ],
  ];
  for (const [name, url, allowed] of negatives) {
    test(`${name} is rejected`, async ({ request }) => {
      const res = await request.get(url);
      expect(res.status()).toBeLessThan(500);
      expect(allowed).toContain(res.status());
    });
  }
});

test('CSP violations on / are recorded to a report artifact', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    (window as unknown as { __csp: unknown[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __csp: unknown[] }).__csp.push({
        directive: e.violatedDirective,
        blocked: e.blockedURI,
        source: e.sourceFile,
        line: e.lineNumber,
        disposition: e.disposition,
      });
    });
  });
  const res = await page.goto('/', { waitUntil: 'networkidle' });
  expect(res?.status()).toBe(200);
  await expect(page.locator('body')).toBeVisible();
  const violations = await page.evaluate(
    () => (window as unknown as { __csp: unknown[] }).__csp,
  );
  mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath('csp-violations.json');
  writeFileSync(
    file,
    JSON.stringify(
      { url: page.url(), count: violations.length, violations },
      null,
      2,
    ),
  );
  await testInfo.attach('csp-violations', {
    path: file,
    contentType: 'application/json',
  });
  // Report-only: violations are data, never a failure; none may be enforced.
  for (const v of violations as Array<{ disposition: string }>) {
    expect(v.disposition).toBe('report');
  }
});
