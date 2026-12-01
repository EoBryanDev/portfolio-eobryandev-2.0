import type { AddressInfo } from 'node:net';
import {
  Controller,
  Get,
  type INestApplication,
  Version,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from './configure-app';
import { DatabaseHealth } from './database/database-health';
import { HealthController } from './health/health.controller';
import { ReadinessService } from './health/readiness.service';
import {
  expectValid,
  responseDeclaresProblem,
  schemaValidator,
} from './testing/contract';

@Controller()
class ProbeController {
  @Version('1')
  @Get('probe')
  probe(): { ok: true } {
    return { ok: true };
  }

  @Version('1')
  @Get('boom')
  boom(): never {
    throw new Error('secret /etc/passwd SELECT * FROM users TOKEN=abc');
  }
}

type Json = Record<string, unknown> & {
  supportedVersions?: unknown;
  type?: string;
  instance?: string;
  requestId?: string;
  stack?: unknown;
};

const PROBLEM_TYPE_BASE = 'https://eobryandev.synit.top/problems';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function start(): Promise<{ app: INestApplication; base: string }> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController, ProbeController],
    providers: [
      ReadinessService,
      { provide: DatabaseHealth, useValue: { check: async () => true } },
    ],
  }).compile();
  const app = moduleRef.createNestApplication({
    bodyParser: false,
    logger: false,
  });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, base: `http://127.0.0.1:${port}` };
}

function expectBaseHeaders(res: Response): void {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('x-powered-by')).toBeNull();
  expect(res.headers.get('x-request-id')).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
  for (const [name] of res.headers) {
    expect(name.startsWith('access-control-')).toBe(false);
  }
}

describe('API contract (production configureApp chain)', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    ({ app, base } = await start());
  });

  afterAll(async () => {
    await app.close();
  });

  it('declares the problem responses used by the contract', () => {
    for (const name of [
      'NotFound',
      'UnsupportedApiVersion',
      'MethodNotAllowed',
      'InternalError',
    ]) {
      expect(responseDeclaresProblem(name)).toBe(true);
    }
    expect(schemaValidator('Problem')).toBeTypeOf('function');
  });

  describe('X-API-Version', () => {
    it('defaults to 1 with JSON content type and Vary', async () => {
      const res = await fetch(`${base}/probe`);

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(
        'application/json; charset=utf-8',
      );
      expect(res.headers.get('x-api-version')).toBe('1');
      expect(res.headers.get('vary')).toContain('X-API-Version');
      expect((await res.json()) as Json).toEqual({ ok: true });
      expectBaseHeaders(res);
    });

    it('normalizes 1.0 and 01 to 1', async () => {
      for (const value of ['1', '1.0', '01']) {
        const res = await fetch(`${base}/probe`, {
          headers: { 'X-API-Version': value },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get('x-api-version')).toBe('1');
      }
    });

    it.each(['2', '1.1', '0', '99'])(
      'rejects unsupported version %s with UnsupportedApiVersion',
      async (value) => {
        const res = await fetch(`${base}/hero`, {
          headers: { 'X-API-Version': value },
        });
        const text = await res.text();
        const body = JSON.parse(text) as Json;

        expect(res.status).toBe(400);
        expect(res.headers.get('content-type')).toBe(
          'application/problem+json; charset=utf-8',
        );
        expectValid('Problem', body);
        expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/unsupported-api-version`);
        expect(body.supportedVersions).toEqual(['1']);
        expect(res.headers.get('vary')).toContain('X-API-Version');
        expect(text).not.toContain(`"${value}"`);
        expectBaseHeaders(res);
      },
    );

    it.each(['<script>', 'abc', '1.', '1.0.0', '-1', '1000', '', '1 '])(
      'rejects malformed version %j without echoing it',
      async (value) => {
        const res = await fetch(`${base}/probe`, {
          headers: { 'X-API-Version': value },
        });
        const text = await res.text();

        // fetch trims trailing/leading whitespace, so "1 " may arrive as "1"
        if (value.trim() === '1') {
          expect(res.status).toBe(200);
          return;
        }
        expect(res.status).toBe(400);
        const body = JSON.parse(text) as Json;
        expectValid('Problem', body);
        expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/unsupported-api-version`);
        expect(body.supportedVersions).toEqual(['1']);
        if (value.length > 0) {
          // requestId is a random UUID: it can contain short values such as "-1" by chance,
          // so the "not echoed" check ignores it.
          const { requestId: _requestId, ...echoed } = body;
          expect(JSON.stringify(echoed)).not.toContain(value);
        }
      },
    );

    it('skips the version check on health paths (never 400, no X-API-Version)', async () => {
      for (const path of ['/healthz', '/readyz', '/healthz?x=1']) {
        for (const value of ['99', '<script>']) {
          const res = await fetch(`${base}${path}`, {
            headers: { 'X-API-Version': value },
          });
          expect(res.status).toBe(200);
          expect(res.headers.get('cache-control')).toBe('no-store');
          expect(res.headers.get('x-api-version')).toBeNull();
          expectValid('Health', (await res.json()) as Json);
        }
      }
    });

    it('does not send X-API-Version on a version-neutral health response without a header', async () => {
      const res = await fetch(`${base}/healthz`);
      expect(res.headers.get('x-api-version')).toBeNull();
    });
  });

  describe('check ordering 405 -> 400 -> 404', () => {
    it('answers 405 before the version check', async () => {
      const res = await fetch(`${base}/hero`, {
        method: 'DELETE',
        headers: { 'X-API-Version': '9' },
      });
      const body = (await res.json()) as Json;

      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
      expectValid('Problem', body);
      expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/method-not-allowed`);
      expect(body.supportedVersions).toBeUndefined();
      expectBaseHeaders(res);
    });

    it('answers 400 before routing (unknown path with bad version)', async () => {
      const res = await fetch(`${base}/unknown`, {
        headers: { 'X-API-Version': '9' },
      });
      const body = (await res.json()) as Json;

      expect(res.status).toBe(400);
      expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/unsupported-api-version`);
    });

    it('answers 404 only when the method and version are valid', async () => {
      const res = await fetch(`${base}/unknown`, {
        headers: { 'X-API-Version': '1.0' },
      });
      const body = (await res.json()) as Json;

      expect(res.status).toBe(404);
      expectValid('Problem', body);
      expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/not-found`);
      expect(body.instance).toBe('/unknown');
      expectBaseHeaders(res);
    });

    it('answers 405 for a write on an unknown path with a bad version', async () => {
      const res = await fetch(`${base}/unknown`, {
        method: 'POST',
        headers: { 'X-API-Version': 'zzz' },
        body: '{"a":1}',
      });
      expect(res.status).toBe(405);
    });
  });

  describe('problem bodies', () => {
    it('404 is a valid fixed problem without the query string', async () => {
      const res = await fetch(`${base}/nope?token=secret`);
      const text = await res.text();
      const body = JSON.parse(text) as Json;

      expect(res.status).toBe(404);
      expectValid('Problem', body);
      expect(body).toEqual({
        type: `${PROBLEM_TYPE_BASE}/not-found`,
        title: 'Not Found',
        status: 404,
        detail: 'Resource not found.',
        instance: '/nope',
        requestId: res.headers.get('x-request-id'),
      });
      expect(text).not.toContain('secret');
    });

    it('500 is generic, valid and leaks nothing', async () => {
      const res = await fetch(`${base}/boom`);
      const text = await res.text();
      const body = JSON.parse(text) as Json;

      expect(res.status).toBe(500);
      expect(res.headers.get('content-type')).toBe(
        'application/problem+json; charset=utf-8',
      );
      expectValid('Problem', body);
      expect(body.type).toBe(`${PROBLEM_TYPE_BASE}/internal-error`);
      expect(body.requestId).toBe(res.headers.get('x-request-id'));
      for (const leak of ['secret', '/etc/passwd', 'SELECT', 'TOKEN', 'at ']) {
        expect(text).not.toContain(leak);
      }
      expect(body.stack).toBeUndefined();
      expectBaseHeaders(res);
    });

    it('405 body is valid against the contract on every error path', async () => {
      const res = await fetch(`${base}/projects?_method=GET`, {
        method: 'POST',
        headers: { 'X-HTTP-Method-Override': 'GET' },
        body: '{"x":1}',
      });
      const body = (await res.json()) as Json;

      expect(res.status).toBe(405);
      expectValid('Problem', body);
      expect(body.instance).toBe('/projects');
      expectBaseHeaders(res);
    });

    it('OPTIONS answers 204 with base headers and no CORS', async () => {
      const res = await fetch(`${base}/hero`, { method: 'OPTIONS' });

      expect(res.status).toBe(204);
      expect(res.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
      expectBaseHeaders(res);
    });
  });

  describe('health contract', () => {
    it('healthz and readyz match the Health schema with no-store', async () => {
      const live = await fetch(`${base}/healthz`);
      const ready = await fetch(`${base}/readyz`);

      expect(live.status).toBe(200);
      expect(ready.status).toBe(200);
      for (const res of [live, ready]) {
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(res.headers.get('content-type')).toBe(
          'application/json; charset=utf-8',
        );
        expectValid('Health', (await res.json()) as Json);
        expectBaseHeaders(res);
      }
    });

    it('answers HEAD on health with no body', async () => {
      const res = await fetch(`${base}/healthz`, { method: 'HEAD' });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('readyz returns 503 with a valid Health body once shutdown started', async () => {
      const second = await start();
      try {
        second.app.get(ReadinessService).beforeApplicationShutdown();
        const res = await fetch(`${second.base}/readyz`);

        expect(res.status).toBe(503);
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect((await res.json()) as Json).toEqual({ status: 'error' });
        const live = await fetch(`${second.base}/healthz`);
        expect(live.status).toBe(200);
      } finally {
        await second.app.close();
      }
    });
  });

  describe('request id propagation', () => {
    it('reuses a valid id on success and on every error status', async () => {
      const id = 'abc-123.X_y';
      const cases: Array<[string, RequestInit, number]> = [
        ['/healthz', {}, 200],
        ['/unknown', {}, 404],
        ['/hero', { headers: { 'X-API-Version': '9' } }, 400],
        ['/hero', { method: 'DELETE' }, 405],
        ['/boom', {}, 500],
      ];
      for (const [path, init, status] of cases) {
        const headers = new Headers(init.headers);
        headers.set('X-Request-Id', id);
        const res = await fetch(`${base}${path}`, { ...init, headers });

        expect(res.status).toBe(status);
        expect(res.headers.get('x-request-id')).toBe(id);
        if (status >= 400) {
          expect(((await res.json()) as Json).requestId).toBe(id);
        }
      }
    });

    it.each([
      ['spaces', 'has space'],
      ['too long', 'a'.repeat(65)],
      ['bad chars', 'a/b;c'],
    ])('replaces an invalid id (%s) with a UUID', async (_label, value) => {
      const res = await fetch(`${base}/unknown`, {
        headers: { 'X-Request-Id': value },
      });
      const body = (await res.json()) as Json;
      const issued = res.headers.get('x-request-id') ?? '';

      expect(issued).toMatch(UUID);
      expect(body.requestId).toBe(issued);
      expect(res.headers.get('x-powered-by')).toBeNull();
    });

    it('accepts a 64 character id and generates distinct ids per request', async () => {
      const long = 'a'.repeat(64);
      const reused = await fetch(`${base}/healthz`, {
        headers: { 'X-Request-Id': long },
      });
      const a = await fetch(`${base}/healthz`);
      const b = await fetch(`${base}/healthz`);

      expect(reused.headers.get('x-request-id')).toBe(long);
      expect(a.headers.get('x-request-id')).not.toBe(
        b.headers.get('x-request-id'),
      );
    });
  });
});
