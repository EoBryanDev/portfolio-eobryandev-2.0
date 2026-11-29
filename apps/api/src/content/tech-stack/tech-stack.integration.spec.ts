import { loadSeedData } from '../../database/seed/load-seed-data';
import type { ISeedData } from '../../database/seed/types';
import { startContentApp } from '../../testing/content-app';
import { expectValid } from '../../testing/contract';
import { ADMIN_URL } from '../../testing/postgres';
import { TechStackModule } from './tech-stack.module';

interface IBody {
  categories: {
    id: string;
    title: string;
    iconKey: string;
    order: number;
    skills: { name: string; level: string; order: number }[];
  }[];
}

function variant(base: ISeedData, marker: string): ISeedData {
  return {
    ...base,
    techCategories: base.techCategories.map((c) => ({
      ...c,
      title: `${c.title} ${marker}`,
    })),
    techSkills: base.techSkills.map((s) => ({
      ...s,
      name: `${s.name} ${marker}`,
    })),
  };
}

describe.skipIf(!ADMIN_URL)('GET /tech-stack (Postgres 17)', () => {
  it('serves 3 categories and 19 skills in seed order with contract enums', async () => {
    const ctx = await startContentApp({
      modules: [TechStackModule],
      seed: 'production',
    });
    try {
      const seed = await loadSeedData('production');
      const res = await fetch(`${ctx.base}/tech-stack`);
      const body = (await res.json()) as IBody;

      expect(res.status).toBe(200);
      expectValid('TechStack', body);
      expect(body.categories.map((c) => c.id)).toEqual([
        'fullstack',
        'devops',
        'softskills',
      ]);
      expect(body.categories.map((c) => c.iconKey)).toEqual([
        'LAYERS',
        'TERMINAL',
        'USERS',
      ]);
      expect(body.categories.reduce((n, c) => n + c.skills.length, 0)).toBe(19);
      for (const category of body.categories) {
        const expected = seed.techSkills
          .filter((s) => s.category_slug === category.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        expect(category.skills).toEqual(
          expected.map((s) => ({
            name: s.name,
            level: s.level,
            order: s.sort_order,
          })),
        );
      }
      expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(50 * 1024);
    } finally {
      await ctx.close();
    }
  });

  it('answers 304 on If-None-Match and a new ETag after a seed change', async () => {
    const ctx = await startContentApp({
      modules: [TechStackModule],
      seed: 'production',
    });
    try {
      const first = await fetch(`${ctx.base}/tech-stack`);
      const etag = first.headers.get('etag') ?? '';
      await first.text();
      const cached = await fetch(`${ctx.base}/tech-stack`, {
        headers: { 'If-None-Match': etag },
      });
      expect(cached.status).toBe(304);
      expect(await cached.text()).toBe('');

      await ctx.reseed(variant(await loadSeedData('production'), 'v2'));
      const changed = await fetch(`${ctx.base}/tech-stack`, {
        headers: { 'If-None-Match': etag },
      });
      expect(changed.status).toBe(200);
      expect(changed.headers.get('etag')).not.toBe(etag);
    } finally {
      await ctx.close();
    }
  });

  it('never returns a mixed version while the seed alternates', async () => {
    const ctx = await startContentApp({
      modules: [TechStackModule],
      seed: 'production',
    });
    try {
      const base = await loadSeedData('production');
      const variants = [variant(base, 'AAA'), variant(base, 'BBB')];
      let stop = false;
      const writer = (async () => {
        for (let i = 0; !stop; i++) {
          await ctx.reseed(variants[i % 2] as ISeedData);
        }
      })();
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        const res = await fetch(`${ctx.base}/tech-stack`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as IBody;
        const markers = new Set<string>();
        for (const c of body.categories) {
          markers.add(c.title.slice(-3));
          for (const s of c.skills) markers.add(s.name.slice(-3));
        }
        // Before the first reseed the base seed has no marker: only AAA/BBB sets count.
        const found = [...markers].filter((m) => m === 'AAA' || m === 'BBB');
        if (found.length > 0) {
          expect(markers.size).toBe(1);
          seen.add(found[0] as string);
        }
        expect(body.categories.reduce((n, c) => n + c.skills.length, 0)).toBe(
          19,
        );
      }
      stop = true;
      await writer;
      expect(seen.size).toBeGreaterThan(0);
    } finally {
      await ctx.close();
    }
  });

  it('answers 503 within 1.5 s when the database is unreachable', async () => {
    const ctx = await startContentApp({
      modules: [TechStackModule],
      unreachable: true,
    });
    try {
      const started = Date.now();
      const res = await fetch(`${ctx.base}/tech-stack`);

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(Date.now() - started).toBeLessThan(1500);
    } finally {
      await ctx.close();
    }
  });
});
