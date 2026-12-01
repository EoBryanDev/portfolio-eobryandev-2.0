import type { AddressInfo } from 'node:net';
import {
  Controller,
  Get,
  type INestApplication,
  Logger,
  NotFoundException,
  Version,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../configure-app';
import { expectValid } from '../testing/contract';

const HOST_SECRET = 'db.internal.example:5432';

@Controller()
class FailController {
  @Version('1')
  @Get('pg-down')
  pgDown(): never {
    throw Object.assign(
      new Error(
        `connect ECONNREFUSED ${HOST_SECRET} postgres://u:pw@${HOST_SECRET}/d`,
      ),
      { code: 'ECONNREFUSED' },
    );
  }

  @Version('1')
  @Get('pool-timeout')
  poolTimeout(): never {
    throw new Error('timeout exceeded when trying to connect');
  }

  @Version('1')
  @Get('sqlstate')
  sqlstate(): never {
    throw Object.assign(new Error('the database system is starting up'), {
      code: '57P03',
    });
  }

  @Version('1')
  @Get('boom')
  boom(): never {
    throw new Error(`stack leak postgres://user:pw@${HOST_SECRET}/db`);
  }

  @Version('1')
  @Get('missing')
  missing(): never {
    throw new NotFoundException();
  }
}

describe('ProblemFilter (503, no-store, redacted logs)', () => {
  let app: INestApplication;
  let base: string;
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  const error = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [FailController],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    warn.mockClear();
    error.mockClear();
  });

  it.each(['pg-down', 'pool-timeout', 'sqlstate'])(
    'maps the database failure %s to 503 dependency-unavailable with Retry-After 5',
    async (path) => {
      const res = await fetch(`${base}/${path}`);
      const text = await res.text();
      const body = JSON.parse(text) as { type: string };

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('etag')).toBeNull();
      expect(res.headers.get('content-type')).toBe(
        'application/problem+json; charset=utf-8',
      );
      expectValid('Problem', body);
      expect(body.type).toMatch(/\/dependency-unavailable$/);
      for (const leak of [
        HOST_SECRET,
        'ECONNREFUSED',
        '57P03',
        'stack',
        'pw',
      ]) {
        expect(text).not.toContain(leak);
      }
      expect(error).not.toHaveBeenCalled();
    },
  );

  it('logs the unavailable database as a redacted warn summary', async () => {
    await fetch(`${base}/pg-down`);

    expect(warn).toHaveBeenCalledOnce();
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).toContain('Database unavailable');
    expect(logged).toContain('ECONNREFUSED');
    expect(logged).not.toContain('postgres://');
    expect(logged).not.toContain('pw@');
  });

  it('keeps other 5xx generic, no-store, with the stack redacted in the log', async () => {
    const res = await fetch(`${base}/boom`);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('retry-after')).toBeNull();
    expect(text).not.toContain(HOST_SECRET);
    expect(error).toHaveBeenCalledOnce();
    const logged = JSON.stringify(error.mock.calls[0]);
    expect(logged).toContain('Unhandled exception');
    expect(logged).not.toContain('postgres://');
    expect(logged).not.toContain('pw@');
  });

  it('sets no-store on 404 and 400 problems', async () => {
    const notFound = await fetch(`${base}/missing`);
    const badVersion = await fetch(`${base}/missing`, {
      headers: { 'X-API-Version': '2' },
    });
    const unknown = await fetch(`${base}/nope`);

    expect(notFound.status).toBe(404);
    expect(badVersion.status).toBe(400);
    expect(unknown.status).toBe(404);
    for (const res of [notFound, badVersion, unknown]) {
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
});
