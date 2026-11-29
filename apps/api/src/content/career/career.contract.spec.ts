import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../configure-app';
import { expectValid } from '../../testing/contract';
import { CareerModule } from './career.module';
import { CareerEntry } from './career-entry.entity';
import { CAREER_ENTRY_REPOSITORY } from './career-entry.repository';

const ENTRIES = [
  new CareerEntry(
    'a',
    'WORK',
    'T',
    'O',
    'L',
    'P',
    '2022-12',
    null,
    'D',
    ['h'],
    1,
  ),
  new CareerEntry(
    'b',
    'EDUCATION',
    'T',
    'O',
    'L',
    'P',
    '2020-01',
    '2022-12',
    'D',
    [],
    2,
  ),
];
const ETAG = /^"[A-Za-z0-9_-]{43}"$/;

let findAll: () => Promise<CareerEntry[]>;
let app: INestApplication;
let base: string;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [CareerModule] })
    .overrideProvider(CAREER_ENTRY_REPOSITORY)
    .useValue({ findAll: () => findAll() })
    .compile();
  app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
});
afterAll(() => app.close());
beforeEach(() => {
  findAll = async () => ENTRIES;
});

describe('GET /career contract', () => {
  it('200 valid against Career with cache headers', async () => {
    const res = await fetch(`${base}/career`);

    expect(res.status).toBe(200);
    expectValid('Career', await res.json());
    expect(res.headers.get('etag')).toMatch(ETAG);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toContain('X-API-Version');
    expect(res.headers.get('content-type')).toBe(
      'application/json; charset=utf-8',
    );
  });

  it('304 on exact, weak, list and * If-None-Match; 200 otherwise', async () => {
    const etag = (await fetch(`${base}/career`)).headers.get('etag') as string;

    for (const value of [etag, `W/${etag}`, `"x", ${etag}`, '*']) {
      const res = await fetch(`${base}/career`, {
        headers: { 'If-None-Match': value },
      });
      expect(res.status).toBe(304);
      expect(res.headers.get('etag')).toBe(etag);
      expect(res.headers.get('cache-control')).toBe('public, max-age=60');
      expect(await res.text()).toBe('');
    }
    const miss = await fetch(`${base}/career`, {
      headers: { 'If-None-Match': '"other"' },
    });
    expect(miss.status).toBe(200);
  });

  it('HEAD has GET headers and no body', async () => {
    const get = await fetch(`${base}/career`);
    const head = await fetch(`${base}/career`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(await head.text()).toBe('');
  });

  it('400 on unsupported X-API-Version', async () => {
    const res = await fetch(`${base}/career`, {
      headers: { 'X-API-Version': '2' },
    });

    expect(res.status).toBe(400);
    expectValid('Problem', await res.json());
  });

  it.each([
    ['ECONNREFUSED', 'connect ECONNREFUSED 10.1.2.3:5432'],
    ['57P03', 'the database system is starting up'],
    [undefined, 'timeout exceeded when trying to connect'],
  ])('503 when the repository fails (%s)', async (code, message) => {
    findAll = async () => {
      throw Object.assign(new Error(message), code ? { code } : {});
    };

    const res = await fetch(`${base}/career`);
    const text = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('5');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expectValid('Problem', JSON.parse(text));
    for (const leak of [
      '10.1.2.3',
      '5432',
      'ECONNREFUSED',
      '57P03',
      'stack',
      message,
    ]) {
      expect(text).not.toContain(leak);
    }
  });

  it('500 generic on an unexpected error', async () => {
    findAll = async () => {
      throw new Error('boom secret');
    };

    const res = await fetch(`${base}/career`);

    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secret');
  });
});
