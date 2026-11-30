import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

describe('app smoke', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, {
      bodyParser: false,
      logger: false,
    });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves /healthz with no-store and base headers', async () => {
    const res = await fetch(`${base}/healthz`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('boots with an unreachable database and answers /readyz 503 within the budget', async () => {
    const started = Date.now();
    const res = await fetch(`${base}/readyz`);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: 'error',
      checks: { database: 'error' },
    });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('answers unknown paths with a 404 problem and reuses a valid request id', async () => {
    const res = await fetch(`${base}/unknown?q=1`, {
      headers: { 'X-Request-Id': 'req-1' },
    });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe(
      'application/problem+json; charset=utf-8',
    );
    expect(body).toMatchObject({
      status: 404,
      instance: '/unknown',
      requestId: 'req-1',
    });
  });
});
