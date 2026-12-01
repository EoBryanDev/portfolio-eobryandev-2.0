import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../configure-app';
import { expectValid } from '../../testing/contract';
import { GetStoryPassagesUseCase } from './get-story-passages.usecase';
import { StoryPassage } from './story-passage.entity';
import {
  type IStoryPassageRepository,
  STORY_PASSAGE_REPOSITORY,
} from './story-passage.repository';
import { StoryPassagesController } from './story-passages.controller';

const ETAG = /^"[A-Za-z0-9_-]{43}"$/;

describe('GET /story-passages contract', () => {
  let app: INestApplication;
  let base: string;
  let findAll: () => Promise<readonly StoryPassage[]>;

  beforeAll(async () => {
    const repository: IStoryPassageRepository = { findAll: () => findAll() };
    const moduleRef = await Test.createTestingModule({
      controllers: [StoryPassagesController],
      providers: [
        GetStoryPassagesUseCase,
        { provide: STORY_PASSAGE_REPOSITORY, useValue: repository },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    findAll = async () => [
      new StoryPassage('passage-01', 'Texto um.', 1),
      new StoryPassage('passage-02', 'Texto dois.', 2),
    ];
  });

  afterAll(async () => {
    await app.close();
  });

  it('200 matches the schema with contract headers', async () => {
    const res = await fetch(`${base}/story-passages`);

    expect(res.status).toBe(200);
    expectValid('StoryPassages', await res.json());
    expect(res.headers.get('etag')).toMatch(ETAG);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toBeTruthy();
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('an empty table is a valid 200', async () => {
    findAll = async () => [];
    const res = await fetch(`${base}/story-passages`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ passages: [] });
  });

  it.each([
    ['exact', (e: string) => e],
    ['weak', (e: string) => `W/${e}`],
    ['list', (e: string) => `"x", ${e}`],
    ['star', () => '*'],
  ])('304 on %s If-None-Match, no body', async (_n, make) => {
    const first = await fetch(`${base}/story-passages`);
    const etag = first.headers.get('etag') as string;
    const res = await fetch(`${base}/story-passages`, {
      headers: { 'If-None-Match': make(etag) },
    });

    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(res.headers.get('etag')).toBe(etag);
  });

  it('200 on a non-matching If-None-Match', async () => {
    const res = await fetch(`${base}/story-passages`, {
      headers: { 'If-None-Match': '"nope"' },
    });
    expect(res.status).toBe(200);
  });

  it('HEAD has the same headers and no body', async () => {
    const get = await fetch(`${base}/story-passages`);
    const head = await fetch(`${base}/story-passages`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(await head.text()).toBe('');
  });

  it('400 on an unsupported version', async () => {
    const res = await fetch(`${base}/story-passages`, {
      headers: { 'X-API-Version': '2' },
    });
    expect(res.status).toBe(400);
  });

  it.each([
    ['ECONNREFUSED', 'connect ECONNREFUSED 10.1.2.3:5432'],
    ['57P03', 'the database system is starting up'],
  ])(
    '503 when the repository fails with %s, leaking nothing',
    async (code, message) => {
      findAll = async () => {
        throw Object.assign(new Error(message), { code });
      };
      const res = await fetch(`${base}/story-passages`);
      const text = await res.text();

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expectValid('Problem', JSON.parse(text));
      expect(text).not.toMatch(/10\.1\.2\.3|5432|57P03|ECONNREFUSED|stack/);
    },
  );
});
