import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { configureApp } from '../configure-app';
import { JsonLogger } from './json-logger';

describe('access log', () => {
  let app: INestApplication;
  let base: string;
  const lines: string[] = [];

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, {
      bodyParser: false,
      logger: new JsonLogger('portfolio-api'),
    });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  async function accessEntries(
    url: string,
    headers: Record<string, string> = {},
  ) {
    lines.length = 0;
    const spy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        lines.push(String(chunk));
        return true;
      });
    try {
      const res = await fetch(url, { headers });
      await res.text();
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        res,
        entries: lines
          .map((line) => JSON.parse(line))
          .filter((entry) => entry.context === 'Access'),
      };
    } finally {
      spy.mockRestore();
    }
  }

  it('writes one access line without IP, user agent, headers or query', async () => {
    const { res, entries } = await accessEntries(`${base}/healthz?secret=abc`, {
      'User-Agent': 'SecretAgent/1.0',
      Authorization: 'Bearer xyz',
    });

    expect(entries).toHaveLength(1);
    const [entry] = entries;
    expect(entry.message).toMatchObject({
      message: 'request',
      method: 'GET',
      route: '/healthz',
      status: 200,
    });
    expect(entry.requestId).toBe(res.headers.get('x-request-id'));
    const raw = JSON.stringify(entry);
    for (const forbidden of ['secret', 'SecretAgent', 'Bearer', '127.0.0.1']) {
      expect(raw).not.toContain(forbidden);
    }
  });

  it('uses "unmatched" for unknown routes', async () => {
    const { entries } = await accessEntries(`${base}/nope/123`);

    expect(entries[0].message).toMatchObject({
      route: 'unmatched',
      status: 404,
    });
  });
});
