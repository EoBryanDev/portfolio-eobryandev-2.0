import { request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { configureApp } from '../configure-app';
import { expectValid, responseDeclaresProblem } from '../testing/contract';

interface IRaw {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

const PROBLEM_CT = 'application/problem+json; charset=utf-8';
const TYPE_405 = 'https://eobryandev.synit.top/problems/method-not-allowed';
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE', 'TRACE', 'PROPFIND'];
const PATHS = [
  '/healthz',
  '/readyz',
  '/',
  '/hero',
  '/tech-stack',
  '/career',
  '/projects',
  '/nope/deep/path?a=1',
  '/v1/hero',
  '/api/v1/hero',
];
const OVERRIDES = {
  'x-http-method-override': 'GET',
  'x-http-method': 'GET',
  'x-method-override': 'GET',
};

describe('read-only matrix (SR-API-1, D-214-2)', () => {
  it('openapi.yaml declares the problem responses used here', () => {
    for (const name of [
      'MethodNotAllowed',
      'NotFound',
      'UnsupportedApiVersion',
    ]) {
      expect(responseDeclaresProblem(name)).toBe(true);
    }
  });

  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.close();
  });

  function send(
    method: string,
    path: string,
    headers: Record<string, string> = {},
    payload?: string,
  ): Promise<IRaw> {
    return new Promise((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, method, path, headers, agent: false },
        (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (c: string) => {
            body += c;
          });
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body,
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
  }

  function expectProblem405(res: IRaw, path: string): void {
    expect(res.status).toBe(405);
    expect(res.headers.allow).toBe('GET, HEAD, OPTIONS');
    expect(res.headers['content-type']).toBe(PROBLEM_CT);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(
      Object.keys(res.headers).filter((h) => h.startsWith('access-control-')),
    ).toEqual([]);
    const body = JSON.parse(res.body);
    expectValid('Problem', body);
    expect(Object.keys(body).sort()).toEqual(
      ['detail', 'instance', 'requestId', 'status', 'title', 'type'].sort(),
    );
    expect(body.type).toBe(TYPE_405);
    expect(body.title).toBe('Method Not Allowed');
    expect(body.status).toBe(405);
    expect(body.instance).toBe(path.split('?')[0]);
    expect(body.requestId).toBe(res.headers['x-request-id']);
  }

  describe.each(WRITE_METHODS)('%s', (method) => {
    it.each(PATHS)('405 on %s', async (path) => {
      expectProblem405(await send(method, path), path);
    });

    it('405 with a JSON body and with every override header', async () => {
      const res = await send(
        method,
        '/projects?_method=GET',
        {
          ...OVERRIDES,
          'content-type': 'application/json',
          'content-length': '14',
        },
        '{"title":"x"}\n',
      );
      expectProblem405(res, '/projects');
    });

    it('405 wins over an unsupported or malformed X-API-Version', async () => {
      for (const v of ['2', 'abc', '1']) {
        expectProblem405(
          await send(method, '/hero', { 'x-api-version': v }),
          '/hero',
        );
      }
    });

    it('reuses a valid inbound X-Request-Id and replaces an invalid one', async () => {
      const ok = await send(method, '/hero', { 'x-request-id': 'abc-123' });
      expect(ok.headers['x-request-id']).toBe('abc-123');
      expect(JSON.parse(ok.body).requestId).toBe('abc-123');
      const bad = await send(method, '/hero', {
        'x-request-id': 'bad id with spaces!',
      });
      expect(bad.headers['x-request-id']).not.toBe('bad id with spaces!');
      expect(JSON.parse(bad.body).requestId).toBe(bad.headers['x-request-id']);
    });
  });

  it('CONNECT answers 405 with Allow, request id and no CORS on the connect event', async () => {
    const raw = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1');
      let data = '';
      socket.setEncoding('utf8');
      socket.on('connect', () =>
        socket.write(
          'CONNECT /hero HTTP/1.1\r\nHost: x:443\r\nX-Request-Id: cn-1\r\nOrigin: https://evil.example\r\n\r\n',
        ),
      );
      socket.on('data', (c: string) => {
        data += c;
      });
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });
    const [head = '', payload = ''] = raw.split('\r\n\r\n');
    expect(head).toMatch(/^HTTP\/1\.1 405 Method Not Allowed/);
    expect(head).toContain('Allow: GET, HEAD, OPTIONS');
    expect(head).toContain(`Content-Type: ${PROBLEM_CT}`);
    expect(head).toContain('X-Request-Id: cn-1');
    expect(head.toLowerCase()).not.toContain('access-control-');
    const body = JSON.parse(payload);
    expectValid('Problem', body);
    expect(body.type).toBe(TYPE_405);
    expect(body.status).toBe(405);
    expect(body.requestId).toBe('cn-1');
  });

  describe('OPTIONS', () => {
    it.each(PATHS)('204 on %s with Allow, no body, no CORS', async (path) => {
      const res = await send('OPTIONS', path, {
        origin: 'https://evil.example',
        'access-control-request-method': 'DELETE',
        'access-control-request-headers': 'x-api-version',
      });
      expect(res.status).toBe(204);
      expect(res.headers.allow).toBe('GET, HEAD, OPTIONS');
      expect(res.body).toBe('');
      expect(
        Object.keys(res.headers).filter((h) => h.startsWith('access-control-')),
      ).toEqual([]);
      expect(res.headers['x-request-id']).toBeTruthy();
    });

    it('204 even with a body, an unsupported X-API-Version and overrides', async () => {
      const res = await send(
        'OPTIONS',
        '/hero',
        { ...OVERRIDES, 'x-api-version': '99', 'content-length': '2' },
        '{}',
      );
      expect(res.status).toBe(204);
      expect(res.headers.allow).toBe('GET, HEAD, OPTIONS');
    });
  });

  describe('GET and HEAD pass through (not 405)', () => {
    it('GET /healthz is 200 with the Health body, no Allow, no CORS', async () => {
      const res = await send('GET', '/healthz');
      expect(res.status).toBe(200);
      expect(res.headers.allow).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store');
      expectValid('Health', JSON.parse(res.body));
      expect(JSON.parse(res.body)).toEqual({ status: 'ok' });
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('HEAD /healthz is 200 with no body', async () => {
      const res = await send('HEAD', '/healthz');
      expect(res.status).toBe(200);
      expect(res.body).toBe('');
      expect(res.headers.allow).toBeUndefined();
    });

    it.each(['GET', 'HEAD'])(
      '%s on unknown paths is a 404 problem, not 405',
      async (method) => {
        const res = await send(method, '/nope/x');
        expect(res.status).toBe(404);
        expect(res.headers.allow).toBeUndefined();
        expect(res.headers['content-type']).toBe(PROBLEM_CT);
        if (method === 'GET') {
          const body = JSON.parse(res.body);
          expectValid('Problem', body);
          expect(body.status).toBe(404);
          expect(body.requestId).toBe(res.headers['x-request-id']);
        }
      },
    );

    it('GET /story-passages is a 404 problem (endpoint removed, table dropped: EOB-361, EOB-367)', async () => {
      const res = await send('GET', '/story-passages');
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toBe(PROBLEM_CT);
      const body = JSON.parse(res.body);
      expectValid('Problem', body);
      expect(body.status).toBe(404);
      expect(body.instance).toBe('/story-passages');
    });

    it('GET with an unsupported X-API-Version is 400 (non-health), health ignores it', async () => {
      const bad = await send('GET', '/hero', { 'x-api-version': '2' });
      expect(bad.status).toBe(400);
      expectValid('Problem', JSON.parse(bad.body));
      expect(
        (await send('GET', '/healthz', { 'x-api-version': '2' })).status,
      ).toBe(200);
    });

    it('GET and HEAD ignore override headers and _method', async () => {
      const overrides = { ...OVERRIDES, 'x-http-method-override': 'DELETE' };
      expect(
        (await send('GET', '/healthz?_method=DELETE', overrides)).status,
      ).toBe(200);
      expect(
        (await send('HEAD', '/healthz?_method=POST', overrides)).status,
      ).toBe(200);
    });

    it('GET with a body is still handled as GET', async () => {
      const res = await send(
        'GET',
        '/healthz',
        { 'content-type': 'application/json', 'content-length': '2' },
        '{}',
      );
      expect(res.status).toBe(200);
    });
  });
});
