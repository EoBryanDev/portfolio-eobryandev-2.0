import { PRODUCTION_CAREER_ENTRIES } from '../../database/seed/data/production/career-entries';
import { loadSeedData } from '../../database/seed/load-seed-data';
import { type IContentApp, startContentApp } from '../../testing/content-app';
import { expectValid } from '../../testing/contract';
import { ADMIN_URL } from '../../testing/postgres';
import type { ICareerV1Dto } from './career.dto';
import { CareerModule } from './career.module';

const ETAG = /^"[A-Za-z0-9_-]{43}"$/;

describe.skipIf(!ADMIN_URL)(
  'GET /career (Postgres 17, production seed)',
  () => {
    let ctx: IContentApp;

    beforeAll(async () => {
      ctx = await startContentApp({
        modules: [CareerModule],
        seed: 'production',
      });
    });
    afterAll(() => ctx.close());

    it('serves the 3 seeded entries in order, mapped to the contract', async () => {
      const res = await fetch(`${ctx.base}/career`);
      const text = await res.text();
      const body = JSON.parse(text) as ICareerV1Dto;

      expect(res.status).toBe(200);
      expectValid('Career', body);
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(50 * 1024);
      expect(body.entries.map((e) => e.id)).toEqual(
        PRODUCTION_CAREER_ENTRIES.map((e) => e.slug),
      );
      expect(body.entries.map((e) => e.order)).toEqual([1, 2, 3]);
      expect(body.entries).toHaveLength(3);
      const senior = body.entries[0];
      expect(senior?.startDate).toBe('2022-12');
      expect(senior?.endDate).toBeNull();
      for (const [i, row] of PRODUCTION_CAREER_ENTRIES.entries()) {
        const e = body.entries[i];
        expect(e?.startDate).toBe(row.start_date.slice(0, 7));
        expect(e?.endDate).toBe(row.end_date ? row.end_date.slice(0, 7) : null);
        expect(e?.period).toBe(row.period_label);
        expect(e?.highlights).toEqual(row.highlights);
      }
      const edu = body.entries.find((e) => e.id === 'edu-eng');
      expect(edu?.type).toBe('EDUCATION');
      expect(edu?.endDate).toBe('2025-12');
    });

    it('304 on If-None-Match, same ETag twice', async () => {
      const a = await fetch(`${ctx.base}/career`);
      const etag = a.headers.get('etag') as string;
      const b = await fetch(`${ctx.base}/career`, {
        headers: { 'If-None-Match': etag },
      });

      expect(etag).toMatch(ETAG);
      expect(a.headers.get('cache-control')).toBe('public, max-age=60');
      expect(b.status).toBe(304);
      expect(b.headers.get('etag')).toBe(etag);
    });

    it('ETag changes after a seed change', async () => {
      const before = (await fetch(`${ctx.base}/career`)).headers.get(
        'etag',
      ) as string;
      const data = await loadSeedData('production');
      await ctx.reseed({
        ...data,
        careerEntries: data.careerEntries.map((e, i) =>
          i === 0 ? { ...e, title: `${e.title} II` } : e,
        ),
      });

      const res = await fetch(`${ctx.base}/career`, {
        headers: { 'If-None-Match': before },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('etag')).not.toBe(before);
      expect(((await res.json()) as ICareerV1Dto).entries[0]?.title).toMatch(
        / II$/,
      );
    });
  },
);

describe.skipIf(!ADMIN_URL)('GET /career dates under time zones', () => {
  it.each(['UTC', 'America/Sao_Paulo', 'Pacific/Kiritimati'])(
    'YYYY-MM independent of TZ %s',
    async (tz) => {
      const previous = process.env.TZ;
      process.env.TZ = tz;
      const ctx = await startContentApp({
        modules: [CareerModule],
        seed: 'production',
      });
      try {
        const body = (await (
          await fetch(`${ctx.base}/career`)
        ).json()) as ICareerV1Dto;

        expect(body.entries.map((e) => [e.startDate, e.endDate])).toEqual([
          ['2022-12', null],
          ['2022-01', '2025-12'],
          ['2020-01', '2022-12'],
        ]);
      } finally {
        await ctx.close();
        if (previous === undefined) delete process.env.TZ;
        else process.env.TZ = previous;
      }
    },
  );
});

describe('GET /career with the database down', () => {
  it('503 problem within 1.5 s', async () => {
    const ctx = await startContentApp({
      modules: [CareerModule],
      unreachable: true,
    });
    try {
      const t0 = Date.now();
      const res = await fetch(`${ctx.base}/career`);
      const text = await res.text();

      expect(Date.now() - t0).toBeLessThan(1500);
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('5');
      expectValid('Problem', JSON.parse(text));
      expect(text).not.toContain('127.0.0.1');
    } finally {
      await ctx.close();
    }
  });
});
