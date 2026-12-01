import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../configure-app';
import { expectValid } from '../../testing/contract';
import { Project } from './project.entity';
import { PROJECT_REPOSITORY } from './project.repository';
import { ProjectsModule } from './projects.module';

const ETAG = /^"[A-Za-z0-9_-]{43}"$/;
const NO_IMAGE = { url: null, alt: null, width: null, height: null };
const PROJECTS = [
  new Project(
    'project-a',
    'A',
    'Desc',
    ['x'],
    null,
    'https://a.example/',
    true,
    NO_IMAGE,
    1,
  ),
  new Project(
    'project-b',
    'B',
    'Desc',
    [],
    'https://github.com/a/b',
    null,
    false,
    { url: 'https://cdn.example/b.png', alt: 'B', width: 10, height: 20 },
    2,
  ),
];

let findAll: () => Promise<readonly Project[]>;
let app: INestApplication;
let base: string;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ProjectsModule],
  })
    .overrideProvider(PROJECT_REPOSITORY)
    .useValue({ findAll: () => findAll() })
    .compile();
  app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
});

beforeEach(() => {
  findAll = async () => PROJECTS;
});

afterAll(async () => {
  await app.close();
});

describe('GET /projects contract', () => {
  it('200 matches Projects with contract headers', async () => {
    const res = await fetch(`${base}/projects`);

    expect(res.status).toBe(200);
    expectValid('Projects', await res.json());
    expect(res.headers.get('etag')).toMatch(ETAG);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toContain('X-API-Version');
    expect(res.headers.get('content-type')).toBe(
      'application/json; charset=utf-8',
    );
  });

  it('304 on exact, weak, list and * If-None-Match; 200 otherwise', async () => {
    const etag = (await fetch(`${base}/projects`)).headers.get(
      'etag',
    ) as string;

    for (const value of [etag, `W/${etag}`, `"zzz", ${etag}`, '*']) {
      const res = await fetch(`${base}/projects`, {
        headers: { 'If-None-Match': value },
      });
      expect(res.status).toBe(304);
      expect(await res.text()).toBe('');
      expect(res.headers.get('etag')).toBe(etag);
    }
    const other = await fetch(`${base}/projects`, {
      headers: { 'If-None-Match': '"nope"' },
    });
    expect(other.status).toBe(200);
  });

  it('HEAD has the same headers and no body', async () => {
    const get = await fetch(`${base}/projects`);
    const head = await fetch(`${base}/projects`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
  });

  it('400 on unsupported version', async () => {
    const res = await fetch(`${base}/projects`, {
      headers: { 'X-API-Version': '2' },
    });
    expect(res.status).toBe(400);
  });

  it.each([
    ['ECONNREFUSED', 'connect ECONNREFUSED 10.1.2.3:5432'],
    ['57P03', 'the database system is starting up host=db.internal'],
    [undefined, 'timeout exceeded when trying to connect'],
  ])(
    '503 safe problem when the repository fails (%s)',
    async (code, message) => {
      findAll = async () => {
        throw Object.assign(new Error(message), code ? { code } : {});
      };
      const res = await fetch(`${base}/projects`);
      const text = await res.text();

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expectValid('Problem', JSON.parse(text));
      for (const leak of [
        '10.1.2.3',
        '5432',
        'db.internal',
        '57P03',
        'stack',
      ]) {
        expect(text).not.toContain(leak);
      }
    },
  );
});
