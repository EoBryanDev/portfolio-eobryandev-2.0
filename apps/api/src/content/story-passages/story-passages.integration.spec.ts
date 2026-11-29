import { loadSeedData } from '../../database/seed/load-seed-data';
import { startContentApp } from '../../testing/content-app';
import { expectValid } from '../../testing/contract';
import { ADMIN_URL } from '../../testing/postgres';
import { StoryPassagesModule } from './story-passages.module';

const ETAG = /^"[A-Za-z0-9_-]{43}"$/;

describe.skipIf(!ADMIN_URL)(
  'GET /story-passages (Postgres 17, read-only role)',
  () => {
    it('production seed has 0 passages: 200 {passages: []}, ETag and 304', async () => {
      const ctx = await startContentApp({
        modules: [StoryPassagesModule],
        seed: 'production',
      });
      try {
        const res = await fetch(`${ctx.base}/story-passages`);
        const text = await res.text();

        expect(res.status).toBe(200);
        expect(JSON.parse(text)).toEqual({ passages: [] });
        expectValid('StoryPassages', JSON.parse(text));
        expect(Buffer.byteLength(text)).toBeLessThanOrEqual(50 * 1024);
        const etag = res.headers.get('etag') as string;
        expect(etag).toMatch(ETAG);
        expect(res.headers.get('cache-control')).toBe('public, max-age=60');

        const again = await fetch(`${ctx.base}/story-passages`);
        expect(again.headers.get('etag')).toBe(etag);
        const cond = await fetch(`${ctx.base}/story-passages`, {
          headers: { 'If-None-Match': etag },
        });
        expect(cond.status).toBe(304);
        expect(await cond.text()).toBe('');
      } finally {
        await ctx.close();
      }
    });

    it('development seed returns the 3 dev- passages ascending, and the ETag changes after a reseed', async () => {
      const ctx = await startContentApp({
        modules: [StoryPassagesModule],
        seed: 'development',
      });
      try {
        const res = await fetch(`${ctx.base}/story-passages`);
        const body = (await res.json()) as {
          passages: { id: string; text: string; order: number }[];
        };

        expect(res.status).toBe(200);
        expectValid('StoryPassages', body);
        expect(body.passages.map((p) => [p.id, p.order])).toEqual([
          ['dev-passage-1', 1],
          ['dev-passage-2', 2],
          ['dev-passage-3', 3],
        ]);
        const etag = res.headers.get('etag');

        const data = await loadSeedData('development');
        await ctx.reseed({
          ...data,
          storyPassages: data.storyPassages.map((p, i) =>
            i === 0 ? { ...p, text: 'Texto alterado.' } : p,
          ),
        });
        const after = await fetch(`${ctx.base}/story-passages`);
        const afterBody = (await after.json()) as typeof body;

        expect(afterBody.passages[0]?.text).toBe('Texto alterado.');
        expect(after.headers.get('etag')).not.toBe(etag);
        const stale = await fetch(`${ctx.base}/story-passages`, {
          headers: { 'If-None-Match': etag as string },
        });
        expect(stale.status).toBe(200);
      } finally {
        await ctx.close();
      }
    });

    it('503 within 1.5 s when the database is unreachable', async () => {
      const ctx = await startContentApp({
        modules: [StoryPassagesModule],
        unreachable: true,
      });
      try {
        const started = Date.now();
        const res = await fetch(`${ctx.base}/story-passages`);

        expect(res.status).toBe(503);
        expect(Date.now() - started).toBeLessThan(1500);
        expect(res.headers.get('retry-after')).toBe('5');
        expect(res.headers.get('cache-control')).toBe('no-store');
      } finally {
        await ctx.close();
      }
    });
  },
);
