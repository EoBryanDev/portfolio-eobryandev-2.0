import { PRODUCTION_PROJECTS } from '../../database/seed/data/production/projects';
import { loadSeedData } from '../../database/seed/load-seed-data';
import { startContentApp } from '../../testing/content-app';
import { expectValid } from '../../testing/contract';
import { ADMIN_URL } from '../../testing/postgres';
import type { IProjectsV1Dto } from './projects.dto';
import { ProjectsModule } from './projects.module';

describe.skipIf(!ADMIN_URL)(
  'GET /projects (Postgres 17, read-only role)',
  () => {
    it('serves the 5 production projects in order with null links and images', async () => {
      const ctx = await startContentApp({
        modules: [ProjectsModule],
        seed: 'production',
      });
      try {
        const res = await fetch(`${ctx.base}/projects`);
        const text = await res.text();
        const body = JSON.parse(text) as IProjectsV1Dto;

        expect(res.status).toBe(200);
        expect(text.length).toBeLessThan(50 * 1024);
        expectValid('Projects', body);
        expect(body.projects.map((p) => p.id)).toEqual(
          PRODUCTION_PROJECTS.map((p) => p.slug),
        );
        expect(body.projects.map((p) => p.order)).toEqual([1, 2, 3, 4, 5]);
        expect(body.projects.map((p) => p.isFeatured)).toEqual([
          true,
          true,
          false,
          false,
          false,
        ]);
        expect(body.projects[0]?.githubUrl).toBeNull();
        expect(body.projects.every((p) => p.image === null)).toBe(true);
        expect(res.headers.get('cache-control')).toBe('public, max-age=60');
      } finally {
        await ctx.close();
      }
    });

    it('maps an image object, answers 304 and changes the ETag after a reseed', async () => {
      const ctx = await startContentApp({
        modules: [ProjectsModule],
        seed: 'production',
      });
      try {
        const first = await fetch(`${ctx.base}/projects`);
        const etag = first.headers.get('etag') as string;
        await first.text();
        const again = await fetch(`${ctx.base}/projects`);
        expect(again.headers.get('etag')).toBe(etag);
        await again.text();

        const cached = await fetch(`${ctx.base}/projects`, {
          headers: { 'If-None-Match': etag },
        });
        expect(cached.status).toBe(304);
        expect(await cached.text()).toBe('');

        await ctx.owner
          ?.updateTable('projects')
          .set({
            image_url: 'https://cdn.example/p.png',
            image_alt: 'Captura',
            image_width: 800,
            image_height: 600,
          })
          .where('slug', '=', 'project-aesthetic')
          .execute();

        const res = await fetch(`${ctx.base}/projects`, {
          headers: { 'If-None-Match': etag },
        });
        const body = (await res.json()) as IProjectsV1Dto;
        expect(res.status).toBe(200);
        expect(res.headers.get('etag')).not.toBe(etag);
        expectValid('Projects', body);
        expect(
          body.projects.find((p) => p.id === 'project-aesthetic')?.image,
        ).toEqual({
          url: 'https://cdn.example/p.png',
          alt: 'Captura',
          width: 800,
          height: 600,
        });

        const seed = await loadSeedData('production');
        await ctx.reseed({
          ...seed,
          projects: seed.projects.map((p, i) =>
            i === 2 ? { ...p, title: `${p.title} v2` } : p,
          ),
        });
        const after = await fetch(`${ctx.base}/projects`);
        expect(after.headers.get('etag')).not.toBe(res.headers.get('etag'));
        await after.text();
      } finally {
        await ctx.close();
      }
    });

    it('answers 503 within 1.5 s when the database is unreachable', async () => {
      const ctx = await startContentApp({
        modules: [ProjectsModule],
        unreachable: true,
      });
      try {
        const started = Date.now();
        const res = await fetch(`${ctx.base}/projects`);

        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe('5');
        expect(Date.now() - started).toBeLessThan(1500);
        expectValid('Problem', await res.json());
      } finally {
        await ctx.close();
      }
    });
  },
);
