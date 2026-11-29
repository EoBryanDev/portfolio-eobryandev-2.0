import { connect } from 'node:net';
import { type APIResponse, expect, test } from '@playwright/test';
import { expectValid } from './contract';

// Problem responses of openapi.yaml (NotFound, MethodNotAllowed, UnsupportedApiVersion)
// all reference the Problem schema, so that is the validated one.
// EOB-318: the BUILT api image (compose.ephemeral.yaml, 127.0.0.1:3002) behaves
// as specified. Matrix depth lives in the 203 unit/integration tests of apps/api;
// here: one representative pass per rule against the real container.
const ALLOW = 'GET, HEAD, OPTIONS';
const PROBLEM_BASE = 'https://eobryandev.synit.top/problems';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LEAK =
  /(\bat \S+ \(|\.ts:\d+|node_modules|\/app\/|\/etc\/|SELECT |(?<![-\w])stack|Error:|TOKEN|password|secret)/i;

interface IProblem {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  requestId: string;
  supportedVersions?: string[];
}

async function expectProblem(
  res: APIResponse,
  status: number,
  typeSlug: string,
  schema: string,
): Promise<IProblem> {
  expect(res.status()).toBe(status);
  expect(res.headers()['content-type']).toContain('application/problem+json');
  const text = await res.text();
  expect(text).not.toMatch(LEAK);
  const body = JSON.parse(text) as IProblem;
  expectValid(schema, body);
  expect(body.type).toBe(`${PROBLEM_BASE}/${typeSlug}`);
  expect(body.status).toBe(status);
  expect(body.requestId).toBe(res.headers()['x-request-id']);
  return body;
}

test.describe('405 matrix', () => {
  const paths = ['/healthz', '/', '/does-not-exist', '/v1/hero'];
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'TRACE']) {
    for (const path of paths) {
      test(`${method} ${path} -> 405 Allow`, async ({ request }) => {
        const res = await request.fetch(path, { method });
        expect(res.headers().allow).toBe(ALLOW);
        const body = await expectProblem(
          res,
          405,
          'method-not-allowed',
          'Problem',
        );
        expect(body.instance).toBe(path);
        expectValid('Problem', body);
      });
    }
  }

  test('CONNECT over a raw socket -> 405 Allow', async ({ baseURL }) => {
    const { hostname, port } = new URL(baseURL as string);
    const raw = await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const socket = connect(Number(port), hostname, () =>
        socket.write(
          'CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\nConnection: close\r\n\r\n',
        ),
      );
      socket.setTimeout(5000, () => socket.destroy(new Error('timeout')));
      socket.on('data', (c) => chunks.push(c));
      socket.on('error', reject);
      socket.on('close', () => resolve(Buffer.concat(chunks).toString()));
    });
    expect(raw).toMatch(/^HTTP\/1\.1 405 /);
    expect(raw.toLowerCase()).toContain(`allow: ${ALLOW.toLowerCase()}`);
  });

  test('method override has no effect', async ({ request }) => {
    const get = await request.get('/healthz', {
      headers: { 'X-HTTP-Method-Override': 'DELETE' },
    });
    expect(get.status()).toBe(200);
    const post = await request.post('/healthz?_method=GET');
    expect(post.status()).toBe(405);
  });

  test('method check precedes the version check', async ({ request }) => {
    const res = await request.delete('/hero', {
      headers: { 'X-API-Version': '9' },
    });
    expect(res.status()).toBe(405);
  });

  test('POST with a JSON body never reaches a handler', async ({ request }) => {
    const res = await request.post('/projects', { data: { a: 1 } });
    expect(res.status()).toBe(405);
  });
});

test.describe('OPTIONS', () => {
  for (const path of ['/healthz', '/', '/does-not-exist']) {
    test(`OPTIONS ${path} -> 204, no CORS`, async ({ request }) => {
      const res = await request.fetch(path, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example',
          'Access-Control-Request-Method': 'GET',
        },
      });
      expect(res.status()).toBe(204);
      expect(res.headers().allow).toBe(ALLOW);
      const cors = Object.keys(res.headers()).filter((h) =>
        h.startsWith('access-control-'),
      );
      expect(cors).toEqual([]);
    });
  }
});

test.describe('health and readiness', () => {
  for (const path of ['/healthz', '/readyz']) {
    test(`GET ${path} 200 Health, no-store, version ignored`, async ({
      request,
    }) => {
      const res = await request.get(path, {
        headers: { 'X-API-Version': '99' },
      });
      expect(res.status()).toBe(200);
      expect(res.headers()['cache-control']).toContain('no-store');
      expectValid('Health', await res.json());
    });

    test(`HEAD ${path} 200 without body`, async ({ request }) => {
      const res = await request.head(path);
      expect(res.status()).toBe(200);
      expect(res.headers()['cache-control']).toContain('no-store');
      expect((await res.body()).length).toBe(0);
    });
  }
});

test.describe('X-API-Version', () => {
  // No version-1 content route is guaranteed in the image yet: resolution rules
  // are observable through the 400 and through 404 on an unknown path.
  test('absent -> resolved to 1 (404 on unknown path, not 400)', async ({
    request,
  }) => {
    const res = await request.get('/does-not-exist');
    await expectProblem(res, 404, 'not-found', 'Problem');
  });

  test('1.0 is accepted (equals 1)', async ({ request }) => {
    const res = await request.get('/does-not-exist', {
      headers: { 'X-API-Version': '1.0' },
    });
    expect(res.status()).toBe(404);
  });

  for (const value of ['2', '<script>', '1.1', 'abc-zzz']) {
    test(`unsupported/malformed "${value}" -> 400, not echoed`, async ({
      request,
    }) => {
      const res = await request.get('/hero', {
        headers: { 'X-API-Version': value },
      });
      const body = await expectProblem(
        res,
        400,
        'unsupported-api-version',
        'Problem',
      );
      expect(body.supportedVersions).toEqual(['1']);
      // requestId is a random UUID and can contain short values by chance: ignore it here.
      const { requestId: _requestId, ...echoed } = body as Record<
        string,
        unknown
      >;
      if (value.length > 2) expect(JSON.stringify(echoed)).not.toContain(value);
    });
  }
});

test.describe('headers and request id', () => {
  test('SR-API-8 headers on success and error, no X-Powered-By', async ({
    request,
  }) => {
    for (const [path, method] of [
      ['/healthz', 'GET'],
      ['/does-not-exist', 'GET'],
      ['/healthz', 'POST'],
    ]) {
      const res = await request.fetch(path, { method });
      const h = res.headers();
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['x-powered-by']).toBeUndefined();
      expect(
        Object.keys(h).filter((k) => k.startsWith('access-control-')),
      ).toEqual([]);
      expect(h['x-request-id']).toBeTruthy();
    }
  });

  test('valid request id is reused', async ({ request }) => {
    const res = await request.get('/healthz', {
      headers: { 'X-Request-Id': 'abc-123' },
    });
    expect(res.headers()['x-request-id']).toBe('abc-123');
  });

  for (const [label, value] of [
    ['with spaces', 'has spaces here'],
    ['over 64 chars', 'a'.repeat(65)],
  ]) {
    test(`invalid request id (${label}) is replaced by a UUID`, async ({
      request,
    }) => {
      const res = await request.get('/healthz', {
        headers: { 'X-Request-Id': value },
      });
      const id = res.headers()['x-request-id'];
      expect(id).not.toBe(value);
      expect(id).toMatch(UUID);
    });
  }

  test('problem body carries the replaced/valid request id and instance without query', async ({
    request,
  }) => {
    const res = await request.get('/nope?token=abc', {
      headers: { 'X-Request-Id': 'rid-1' },
    });
    const body = await expectProblem(res, 404, 'not-found', 'Problem');
    expect(body.requestId).toBe('rid-1');
    expect(body.instance).toBe('/nope');
  });
});

// EOB-340: the five content endpoints against the built image seeded with the `ci` profile
// (production content plus 3 `dev-` story passages).
const CONTENT: ReadonlyArray<readonly [string, string]> = [
  ['/hero', 'Hero'],
  ['/career', 'Career'],
  ['/tech-stack', 'TechStack'],
  ['/projects', 'Projects'],
  ['/story-passages', 'StoryPassages'],
];

test.describe('content endpoints', () => {
  for (const [path, schema] of CONTENT) {
    test.describe(path, () => {
      test('GET 200, schema, strong ETag, Cache-Control, Vary', async ({
        request,
      }) => {
        const res = await request.get(path);
        expect(res.status()).toBe(200);
        expect(res.headers()['content-type']).toContain('application/json');
        expect(res.headers()['cache-control']).toBe('public, max-age=60');
        expect(res.headers().vary).toContain('X-API-Version');
        expect(res.headers().etag).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
        expectValid(schema, await res.json());
      });

      test('If-None-Match -> 304 without body, HEAD 200 without body', async ({
        request,
      }) => {
        const first = await request.get(path);
        const etag = first.headers().etag as string;
        const cond = await request.get(path, {
          headers: { 'If-None-Match': etag },
        });
        expect(cond.status()).toBe(304);
        expect((await cond.body()).length).toBe(0);
        expect(cond.headers().etag).toBe(etag);

        const head = await request.head(path);
        expect(head.status()).toBe(200);
        expect(head.headers().etag).toBe(etag);
        expect((await head.body()).length).toBe(0);
      });

      test('unsupported version -> 400 problem', async ({ request }) => {
        const res = await request.get(path, {
          headers: { 'X-API-Version': '2' },
        });
        await expectProblem(res, 400, 'unsupported-api-version', 'Problem');
      });

      test('POST -> 405 with Allow', async ({ request }) => {
        const res = await request.post(path, { data: { a: 1 } });
        expect(res.headers().allow).toBe(ALLOW);
        await expectProblem(res, 405, 'method-not-allowed', 'Problem');
      });
    });
  }

  test('story passages: the ci profile serves exactly 3 dev- passages', async ({
    request,
  }) => {
    const body = (await (await request.get('/story-passages')).json()) as {
      passages: Array<{ id: string; order: number }>;
    };
    expect(body.passages).toHaveLength(3);
    expect(body.passages.every((p) => p.id.startsWith('dev-'))).toBe(true);
    const orders = body.passages.map((p) => p.order);
    expect([...orders].sort((x, y) => x - y)).toEqual(orders);
  });
});
