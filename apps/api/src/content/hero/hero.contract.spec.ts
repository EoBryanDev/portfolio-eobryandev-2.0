import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../configure-app';
import { expectValid } from '../../testing/contract';
import { EducationSummary } from './education-summary.entity';
import { HeroModule } from './hero.module';
import { HERO_REPOSITORY, type IHeroRepository } from './hero.repository';
import { HeroSnapshot } from './hero-snapshot.entity';
import { Profile } from './profile.entity';

const SNAPSHOT = new HeroSnapshot(
  new Profile('main', 'Itu, São Paulo, Brasil.', 'Desenvolvedor Fullstack', {
    url: 'https://example.com/p.webp',
    alt: 'Mauricio Bryan',
    width: 1600,
    height: 1600,
  }),
  new EducationSummary(
    'edu-eng',
    'Engenharia de Software',
    'Cruzeiro do Sul',
    2025,
  ),
);

let current: () => Promise<HeroSnapshot> = async () => SNAPSHOT;

describe('GET /hero contract', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const repo: IHeroRepository = { getHeroSnapshot: () => current() };
    const moduleRef = await Test.createTestingModule({ imports: [HeroModule] })
      .overrideProvider(HERO_REPOSITORY)
      .useValue(repo)
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });
  afterAll(() => app.close());
  beforeEach(() => {
    current = async () => SNAPSHOT;
  });

  it('200 valid against Hero with cache headers and strong ETag', async () => {
    const res = await fetch(`${base}/hero`);

    expect(res.status).toBe(200);
    expectValid('Hero', await res.json());
    expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toContain('X-API-Version');
  });

  it('304 on exact, weak, list and * validators; 200 otherwise', async () => {
    const etag = (await fetch(`${base}/hero`)).headers.get('etag') as string;
    for (const value of [etag, `W/${etag}`, `"x", ${etag}`, '*']) {
      const res = await fetch(`${base}/hero`, {
        headers: { 'If-None-Match': value },
      });
      expect(res.status).toBe(304);
      expect(await res.text()).toBe('');
    }
    const miss = await fetch(`${base}/hero`, {
      headers: { 'If-None-Match': '"nope"' },
    });
    expect(miss.status).toBe(200);
  });

  it('HEAD has the same headers and no body', async () => {
    const get = await fetch(`${base}/hero`);
    const head = await fetch(`${base}/hero`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(await head.text()).toBe('');
  });

  it('400 on an unsupported version', async () => {
    const res = await fetch(`${base}/hero`, {
      headers: { 'X-API-Version': '2' },
    });
    expect(res.status).toBe(400);
    expectValid('Problem', await res.json());
  });

  it('404 problem+json without the profile', async () => {
    current = async () => new HeroSnapshot(null, null);
    const res = await fetch(`${base}/hero`);

    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    expect(res.headers.get('cache-control')).toBe('no-store');
    expectValid('Problem', await res.json());
  });

  it.each([
    ['ECONNREFUSED', 'connect ECONNREFUSED 10.1.2.3:5432'],
    ['57P03', 'the database system is starting up'],
    [undefined, 'timeout exceeded when trying to connect'],
  ])(
    '503 on database outage (%s) without leaking details',
    async (code, message) => {
      current = async () => {
        throw Object.assign(new Error(message), code ? { code } : {});
      };
      const res = await fetch(`${base}/hero`);
      const text = await res.text();

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expectValid('Problem', JSON.parse(text));
      for (const secret of [
        '10.1.2.3',
        '5432',
        'ECONNREFUSED',
        '57P03',
        'stack',
      ]) {
        expect(text).not.toContain(secret);
      }
    },
  );
});
