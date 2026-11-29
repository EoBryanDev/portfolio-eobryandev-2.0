import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../configure-app';
import { expectValid } from '../../testing/contract';
import { GetTechStackUseCase } from './get-tech-stack.usecase';
import { TechCategory, TechSkill } from './tech-category.entity';
import {
  type ITechCategoryRepository,
  TECH_CATEGORY_REPOSITORY,
} from './tech-category.repository';
import { TechStackController } from './tech-stack.controller';

const data = [
  new TechCategory('fullstack', 'Fullstack', 'desc', 'LAYERS', 1, [
    new TechSkill('Node.js', 'ADVANCED', 1),
    new TechSkill('Redis', 'BASIC', 2),
  ]),
  new TechCategory('softskills', 'Soft', 'desc', 'USERS', 2, []),
];

describe('GET /tech-stack (contract)', () => {
  let app: INestApplication;
  let base: string;
  let failure: Error | undefined;

  beforeAll(async () => {
    const repository: ITechCategoryRepository = {
      findAllWithSkills: async () => {
        if (failure) throw failure;
        return data;
      },
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [TechStackController],
      providers: [
        GetTechStackUseCase,
        { provide: TECH_CATEGORY_REPOSITORY, useValue: repository },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    failure = undefined;
  });

  it('returns a body valid against TechStack with the cache headers', async () => {
    const res = await fetch(`${base}/tech-stack`);
    const body = (await res.json()) as { categories: { skills: unknown[] }[] };

    expect(res.status).toBe(200);
    expectValid('TechStack', body);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toContain('X-API-Version');
    expect(body.categories[1]?.skills).toEqual([]);
  });

  it('answers 304 without body for If-None-Match (strong, weak, star)', async () => {
    const etag = (await fetch(`${base}/tech-stack`)).headers.get('etag') ?? '';
    for (const value of [etag, `W/${etag}`, '*']) {
      const res = await fetch(`${base}/tech-stack`, {
        headers: { 'If-None-Match': value },
      });
      expect(res.status).toBe(304);
      expect(res.headers.get('etag')).toBe(etag);
      expect(await res.text()).toBe('');
    }
  });

  it('answers HEAD with the GET etag and no body', async () => {
    const get = await fetch(`${base}/tech-stack`);
    const head = await fetch(`${base}/tech-stack`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(await head.text()).toBe('');
  });

  it('rejects an unsupported api version with 400', async () => {
    const res = await fetch(`${base}/tech-stack`, {
      headers: { 'X-API-Version': '9' },
    });
    expect(res.status).toBe(400);
  });

  it('maps an unexpected repository error to the generic 500 problem', async () => {
    failure = new Error('secret SELECT * FROM x');
    const res = await fetch(`${base}/tech-stack`);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(text).not.toContain('secret');
  });

  it('maps a connection failure to 503 dependency-unavailable', async () => {
    failure = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), {
      code: 'ECONNREFUSED',
    });
    const res = await fetch(`${base}/tech-stack`);
    const text = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('5');
    expect(text).not.toContain('10.0.0.1');
  });
});
