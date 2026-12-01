import { request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { configureApp } from '../configure-app';

interface IRaw {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

describe('read-only methods', () => {
  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, {
      bodyParser: false,
      logger: false,
    });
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

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'TRACE', 'PURGE', 'PROPFIND'])(
    '%s returns 405 problem with Allow on /healthz, / and unknown paths',
    async (method) => {
      for (const path of ['/healthz', '/', '/nope/x?a=1']) {
        const res = await send(method, path);
        expect(res.status).toBe(405);
        expect(res.headers.allow).toBe('GET, HEAD, OPTIONS');
        expect(res.headers['content-type']).toBe(
          'application/problem+json; charset=utf-8',
        );
        expect(res.headers['x-request-id']).toBeTruthy();
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
        if (method !== 'HEAD') {
          const body = JSON.parse(res.body);
          expect(body.type).toBe(
            'https://eobryandev.synit.top/problems/method-not-allowed',
          );
          expect(body.status).toBe(405);
          expect(body.detail).toBe('This API is read-only.');
          expect(body.instance).toBe(path.split('?')[0]);
          expect(body.requestId).toBe(res.headers['x-request-id']);
        }
      }
    },
  );

  it('rejects a POST with a body without reading it', async () => {
    const res = await send(
      'POST',
      '/healthz',
      { 'content-type': 'application/json', 'content-length': '2' },
      '{}',
    );
    expect(res.status).toBe(405);
  });

  it('OPTIONS returns 204 with Allow and no CORS headers on any path', async () => {
    for (const path of ['/healthz', '/', '/unknown']) {
      const res = await send('OPTIONS', path, {
        origin: 'https://evil.example',
        'access-control-request-method': 'DELETE',
      });
      expect(res.status).toBe(204);
      expect(res.headers.allow).toBe('GET, HEAD, OPTIONS');
      expect(res.body).toBe('');
      expect(
        Object.keys(res.headers).filter((h) => h.startsWith('access-control-')),
      ).toEqual([]);
    }
  });

  it('GET and HEAD pass through', async () => {
    expect((await send('GET', '/healthz')).status).toBe(200);
    expect((await send('HEAD', '/healthz')).status).toBe(200);
    expect((await send('GET', '/unknown')).status).toBe(404);
  });

  it('ignores method override headers and _method', async () => {
    const get = await send('GET', '/healthz', {
      'x-http-method-override': 'DELETE',
      'x-http-method': 'DELETE',
      'x-method-override': 'DELETE',
    });
    expect(get.status).toBe(200);
    const post = await send('POST', '/healthz?_method=GET', {
      'x-http-method-override': 'GET',
    });
    expect(post.status).toBe(405);
  });

  it('answers CONNECT with 405 on the server connect event', async () => {
    const raw = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1');
      let data = '';
      socket.setEncoding('utf8');
      socket.on('connect', () =>
        socket.write(
          'CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\nX-Request-Id: abc-1\r\n\r\n',
        ),
      );
      socket.on('data', (c: string) => {
        data += c;
      });
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });
    expect(raw).toMatch(/^HTTP\/1\.1 405 Method Not Allowed\r\n/);
    expect(raw).toContain('Allow: GET, HEAD, OPTIONS');
    expect(raw).toContain('X-Request-Id: abc-1');
    expect(raw).toContain('method-not-allowed');
  });

  it('lets Node reject method tokens it cannot parse with 400 (accepted, D-214-2)', async () => {
    const raw = await new Promise<string>((resolve) => {
      const socket = connect(port, '127.0.0.1');
      let data = '';
      socket.setEncoding('utf8');
      socket.on('connect', () =>
        socket.write('FOO / HTTP/1.1\r\nHost: x\r\n\r\n'),
      );
      socket.on('data', (c: string) => {
        data += c;
      });
      socket.on('close', () => resolve(data));
      socket.on('error', () => resolve(data));
    });
    expect(raw).toMatch(/^HTTP\/1\.1 400 Bad Request/);
  });
});
