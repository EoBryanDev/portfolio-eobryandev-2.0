import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { parse } from 'yaml';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createDatabase } from './database/database.module';
import { runMigrations } from './database/migrator/run-migrations';
import { loadSeedData } from './database/seed/load-seed-data';
import { runSeed } from './database/seed/run-seed';
import { expectValid } from './testing/contract';
import {
  ADMIN_URL,
  createTestDatabase,
  type ITestDatabase,
} from './testing/postgres';

const ASSETS =
  'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';
const OPENAPI = resolve(__dirname, '../../../docs/api/openapi.yaml');
const SCHEMAS: Record<string, string> = {
  '/hero': 'Hero',
  '/career': 'Career',
  '/tech-stack': 'TechStack',
  '/projects': 'Projects',
  '/story-passages': 'StoryPassages',
};
const ALLOW = 'GET, HEAD, OPTIONS';

describe.skipIf(!ADMIN_URL)(
  'AppModule route coverage (Postgres 17, read-only role)',
  () => {
    let app: INestApplication;
    let base: string;
    let db: ITestDatabase;
    const previous = process.env.DATABASE_URL;

    beforeAll(async () => {
      db = await createTestDatabase(ADMIN_URL as string);
      const owner = createDatabase(db.ownerUrl, {
        max: 2,
        applicationName: 'itest-app-owner',
      });
      try {
        await runMigrations(owner, 'up');
        await runSeed(owner, await loadSeedData('production'), {
          profile: 'production',
          assetsBaseUrl: ASSETS,
        });
      } finally {
        await owner.destroy();
      }
      process.env.DATABASE_URL = db.roUrl;
      try {
        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        app = moduleRef.createNestApplication({
          bodyParser: false,
          logger: false,
        });
        configureApp(app);
        await app.listen(0, '127.0.0.1');
      } finally {
        if (previous === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previous;
      }
      base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    });

    afterAll(async () => {
      await app?.close();
      await db?.drop();
    });

    it('openapi.yaml declares exactly the content paths covered here (plus health)', () => {
      const doc = parse(readFileSync(OPENAPI, 'utf8')) as {
        paths: Record<string, unknown>;
      };
      const content = Object.keys(doc.paths).filter(
        (p) => p !== '/healthz' && p !== '/readyz',
      );
      expect(content.sort()).toEqual(Object.keys(SCHEMAS).sort());
    });

    for (const [path, schema] of Object.entries(SCHEMAS)) {
      describe(path, () => {
        it('GET 200 schema-valid, HEAD and 304', async () => {
          const res = await fetch(`${base}${path}`);
          expect(res.status).toBe(200);
          expectValid(schema, await res.json());
          expect(res.headers.get('cache-control')).toBe('public, max-age=60');
          expect(res.headers.get('vary')).toContain('X-API-Version');
          const etag = res.headers.get('etag') as string;
          expect(etag).toMatch(/^"[A-Za-z0-9_-]{43}"$/);

          const head = await fetch(`${base}${path}`, { method: 'HEAD' });
          expect(head.status).toBe(200);
          expect(head.headers.get('etag')).toBe(etag);
          expect(await head.text()).toBe('');

          const cond = await fetch(`${base}${path}`, {
            headers: { 'If-None-Match': etag },
          });
          expect(cond.status).toBe(304);
        });

        it('400 on an unsupported version', async () => {
          const res = await fetch(`${base}${path}`, {
            headers: { 'X-API-Version': '2' },
          });
          expect(res.status).toBe(400);
        });

        it('keeps the read-only behaviour: 405 with Allow, OPTIONS 204', async () => {
          for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
            const res = await fetch(`${base}${path}`, { method });
            expect(res.status).toBe(405);
            expect(res.headers.get('allow')).toBe(ALLOW);
          }
          const options = await fetch(`${base}${path}`, { method: 'OPTIONS' });
          expect(options.status).toBe(204);
          expect(options.headers.get('allow')).toBe(ALLOW);
        });
      });
    }

    it('/healthz and /readyz still answer, readyz with a live database', async () => {
      expect((await fetch(`${base}/healthz`)).status).toBe(200);
      expect((await fetch(`${base}/readyz`)).status).toBe(200);
    });

    it('unknown path stays a 404 problem', async () => {
      const res = await fetch(`${base}/unknown`);
      expect(res.status).toBe(404);
    });
  },
);
