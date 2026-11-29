import { loadSeedData } from '../../database/seed/load-seed-data';
import type { ISeedData } from '../../database/seed/types';
import { type IContentApp, startContentApp } from '../../testing/content-app';
import { expectValid } from '../../testing/contract';
import { ADMIN_URL } from '../../testing/postgres';
import { HeroModule } from './hero.module';

interface IHeroBody {
  location: string;
  role: string;
  education: {
    careerEntryId: string;
    fieldOfStudy: string;
    label: string;
  } | null;
  portrait: { alt: string } | null;
}

function variant(base: ISeedData, tag: string): ISeedData {
  return {
    ...base,
    profiles: base.profiles.map((p) => ({ ...p, location: `Local ${tag}` })),
    careerEntries: base.careerEntries.map((c) =>
      c.is_primary ? { ...c, field_of_study: `Curso ${tag}` } : c,
    ),
  };
}

describe.skipIf(!ADMIN_URL)('GET /hero (Postgres 17, read-only role)', () => {
  let ctx: IContentApp;
  let production: ISeedData;

  beforeAll(async () => {
    production = await loadSeedData('production');
    ctx = await startContentApp({ modules: [HeroModule], seed: 'production' });
  });
  afterAll(() => ctx.close());
  afterEach(() => ctx.reseed(production));

  it('serves the production hero valid against the contract', async () => {
    const res = await fetch(`${ctx.base}/hero`);
    const body = (await res.json()) as IHeroBody;

    expect(res.status).toBe(200);
    expectValid('Hero', body);
    expect(body.location).toBe('Itu, São Paulo, Brasil.');
    expect(body.role).toBe('Desenvolvedor Fullstack');
    expect(body.education?.careerEntryId).toBe('edu-eng');
    expect(body.education?.label).toBe(
      'Engenharia de Software, Cruzeiro do Sul 2025',
    );
    expect(body.portrait?.alt).toBe('Mauricio Bryan');
  });

  it('answers 304 to a matching If-None-Match', async () => {
    const first = await fetch(`${ctx.base}/hero`);
    const etag = first.headers.get('etag') as string;

    const res = await fetch(`${ctx.base}/hero`, {
      headers: { 'If-None-Match': etag },
    });

    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
  });

  it('keeps the ETag stable and changes it after a seed change', async () => {
    const a = (await fetch(`${ctx.base}/hero`)).headers.get('etag');
    const b = (await fetch(`${ctx.base}/hero`)).headers.get('etag');
    await ctx.reseed(variant(production, 'B'));
    const c = (await fetch(`${ctx.base}/hero`)).headers.get('etag');

    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('returns education null when no primary education exists', async () => {
    await ctx.reseed({
      ...production,
      careerEntries: production.careerEntries.map((c) => ({
        ...c,
        is_primary: false,
        field_of_study: null,
        institution_short: null,
      })),
    });

    const res = await fetch(`${ctx.base}/hero`);
    const body = (await res.json()) as IHeroBody;

    expect(res.status).toBe(200);
    expect(body.education).toBeNull();
    expectValid('Hero', body);
  });

  it('returns 404 problem+json when the profile main does not exist', async () => {
    await ctx.reseed({ ...production, profiles: [] });

    const res = await fetch(`${ctx.base}/hero`);

    expect(res.status).toBe(404);
    expectValid('Problem', await res.json());
  });

  it('never mixes seed versions while a reseed loop runs (10A rule 6a)', async () => {
    const a = variant(production, 'A');
    const b = variant(production, 'B');
    await ctx.reseed(a);
    let running = true;
    const writer = (async () => {
      for (let i = 0; running; i++) await ctx.reseed(i % 2 === 0 ? b : a);
    })();
    const seen = new Set<string>();
    try {
      for (let i = 0; i < 150; i++) {
        const res = await fetch(`${ctx.base}/hero`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as IHeroBody;
        const tag = body.location.replace('Local ', '');
        expect(body.education?.fieldOfStudy).toBe(`Curso ${tag}`);
        seen.add(tag);
      }
    } finally {
      running = false;
      await writer;
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe('GET /hero with the database unreachable', () => {
  it('answers 503 within 1.5 s without leaking details', async () => {
    const ctx = await startContentApp({
      modules: [HeroModule],
      unreachable: true,
    });
    try {
      const started = Date.now();
      const res = await fetch(`${ctx.base}/hero`);
      const text = await res.text();

      expect(res.status).toBe(503);
      expect(Date.now() - started).toBeLessThan(1500);
      expect(res.headers.get('retry-after')).toBe('5');
      expectValid('Problem', JSON.parse(text));
      expect(text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|stack/);
    } finally {
      await ctx.close();
    }
  });
});
