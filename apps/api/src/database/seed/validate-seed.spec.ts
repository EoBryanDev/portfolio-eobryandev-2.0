import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, CTX, makeSeedData, must } from '../../../test/seed-fixtures';
import { parseAssetsBaseUrl, parseSeedProfile } from './config';
import { loadSeedData } from './load-seed-data';
import { formatViolations, validateSeed } from './run-seed';
import { type ISeedData, type IViolation, SEED_PROFILES } from './types';

function rules(data: ISeedData, ctx = CTX): string[] {
  return validateSeed(data, ctx).map((v) => `${v.table}/${v.field}: ${v.rule}`);
}

describe('seed phase-1 validation (SR-API-9)', () => {
  it('accepts the clean fixture', () => {
    expect(validateSeed(makeSeedData(), CTX)).toEqual([]);
  });

  it.each([
    [
      'foreign host',
      'https://evil.example.com/x/a.0123abcd.webp',
      'image-prefix',
    ],
    [
      'http',
      `${BASE.replace('https', 'http')}profile/a.0123abcd.webp`,
      'image-prefix',
    ],
    ['traversal', `${BASE}profile/../a.0123abcd.webp`, 'image-key'],
    ['percent', `${BASE}profile/a%2e.0123abcd.webp`, 'image-key'],
    ['query', `${BASE}profile/a.0123abcd.webp?x=1`, 'image-key'],
    ['fragment', `${BASE}profile/a.0123abcd.webp#x`, 'image-key'],
    ['bad extension', `${BASE}profile/a.0123abcd.gif`, 'image-key'],
    ['no hash', `${BASE}profile/a.webp`, 'image-key'],
    [
      'sibling prefix',
      `${BASE.replace('2.0/', '2.0x/')}profile/a.0123abcd.webp`,
      'image-prefix',
    ],
  ])('rejects image URL: %s', (_name, url, rule) => {
    const data = makeSeedData();
    (data.profiles[0] as { image_url: string }).image_url = url;
    expect(rules(data)).toEqual([`profiles/image_url: ${rule}`]);
  });

  it.each([
    ['http link', 'http://example.com/'],
    ['javascript', 'javascript:alert(1)'],
    ['credentials', 'https://user:pw@example.com/'],
    ['whitespace', 'https://example.com/a b'],
    ['relative', '/a'],
    ['empty string', ''],
    ['format char', 'https://example.com/​'],
  ])('rejects link: %s', (_name, url) => {
    const data = makeSeedData();
    (data.projects[0] as { live_url: string | null }).live_url = url;
    expect(rules(data)).toHaveLength(1);
    expect(rules(data)[0]).toMatch(/^projects\/live_url:/);
  });

  it.each([
    ['<script>', 'a <script>x</script>', 'html-like'],
    ['<b>', 'x <b>y', 'html-like'],
    ['</', 'x </p>', 'html-like'],
    ['<!', 'x <!--', 'html-like'],
    ['<?', 'x <?php', 'html-like'],
    ['bell', 'x\u0007y', 'control-character'],
    ['cr', 'x\ry', 'control-character'],
    ['zero width space', 'x​y', 'format-character'],
    ['bidi override', 'x‮y', 'format-character'],
    ['not nfc', 'é', 'nfc'],
  ])('rejects text: %s', (_name, text, rule) => {
    const data = makeSeedData();
    (data.projects[0] as { description: string }).description = text;
    expect(rules(data)).toEqual([`projects/description: ${rule}`]);
  });

  // EOB-336: every Unicode format character (Cf) is refused, ZWJ included. No seed profile uses
  // emoji ZWJ sequences (checked below), so U+200D gets no emoji exception.
  it.each([
    ['RLO U+202E', 'abc\u202Edef'],
    ['ZWSP U+200B', 'abc\u200Bdef'],
    ['ZWJ U+200D inside a word', 'Typ\u200DeScript'],
    ['LRI U+2066', 'a\u2066b'],
    ['BOM U+FEFF', '\uFEFFabc'],
    ['soft hyphen U+00AD', 'Type\u00ADScript'],
  ])(
    'rejects format character %s in every free-text field kind',
    (_name, text) => {
      const data = makeSeedData();
      must(data.profiles[0]).role = text;
      must(data.projects[0]).title = text;
      must(data.projects[0]).tags = ['ok', text];
      must(data.careerEntries[0]).highlights = [text];
      must(data.careerEntries[0]).field_of_study = text;
      must(data.profiles[0]).image_alt = text;
      expect(rules(data)).toEqual(
        expect.arrayContaining([
          'profiles/role: format-character',
          'projects/title: format-character',
          'projects/tags: item-format-character',
          'career-entries/highlights: item-format-character',
          'career-entries/field_of_study: format-character',
          'profiles/image_alt: format-character',
        ]),
      );
    },
  );

  it.each(SEED_PROFILES)(
    'the %s seed data has no format characters and validates clean',
    async (profile) => {
      const data = await loadSeedData(profile);
      expect(JSON.stringify(data)).not.toMatch(/\p{Cf}/u);
      expect(
        validateSeed(data, { ...CTX, profile }).filter((v) =>
          v.rule.includes('format-character'),
        ),
      ).toEqual([]);
    },
  );

  it('allows newline and a bare less-than sign', () => {
    const data = makeSeedData();
    (data.projects[0] as { description: string }).description = 'a < 3\nb';
    expect(validateSeed(data, CTX)).toEqual([]);
  });

  it('checks structure: sort_order, primary, dates, image group, FK, slug, dev-', () => {
    const data = makeSeedData();
    must(data.projects[1]).sort_order = 5;
    must(data.careerEntries[0]).is_primary = true;
    must(data.careerEntries[1]).end_date = '2020-01-01';
    must(data.techSkills[0]).category_slug = 'nope';
    must(data.projects[0]).slug = 'Bad Slug';
    must(data.profiles[0]).image_alt = null;
    const found = rules(data);
    expect(found).toEqual(
      expect.arrayContaining([
        'projects/sort_order: sort-order-contiguous-from-1',
        'career-entries/is_primary: at-most-one-primary',
        'career-entries/type: primary-must-be-education',
        'career-entries/end_date: start-after-end',
        'tech-skills/category_slug: unknown-category',
        'projects/slug: slug-format',
        'profiles/image: image-all-or-none',
      ]),
    );
  });

  it('rejects a dev- slug only in production', () => {
    const data = makeSeedData();
    must(data.projects[0]).slug = 'dev-x';
    expect(validateSeed(data, CTX)).toEqual([]);
    const production = { ...data, profile: 'production' as const };
    expect(rules(production, { ...CTX, profile: 'production' })).toEqual([
      'projects/slug: dev-slug-in-production',
    ]);
  });

  it('never echoes rejected values', () => {
    const data = makeSeedData();
    must(data.projects[0]).description = 'SECRET<script>\u0007';
    must(data.projects[1]).slug = 'SECRET SLUG';
    const out: IViolation[] = validateSeed(data, CTX);
    const text = formatViolations(out);
    expect(text).not.toContain('SECRET');
    expect(text).toContain('projects/#2/slug: slug-format');
  });

  it('SEED_PROFILE is required and ASSETS_BASE_URL exact', () => {
    expect(parseSeedProfile('ci')).toBe('ci');
    expect(() => parseSeedProfile(undefined)).toThrow(/SEED_PROFILE/);
    expect(() => parseSeedProfile('staging')).toThrow(/SEED_PROFILE/);
    expect(parseAssetsBaseUrl(BASE)).toBe(BASE);
    expect(() => parseAssetsBaseUrl(undefined)).toThrow(/ASSETS_BASE_URL/);
    expect(() => parseAssetsBaseUrl(`${BASE}x/`)).toThrow(/ASSETS_BASE_URL/);
    expect(() =>
      parseAssetsBaseUrl(BASE.replace('/eobryandev/', '/other/')),
    ).toThrow();
  });
});

describe('seed source hygiene', () => {
  it('never uses sql.raw or sql.lit with data in src/database/seed', () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
      .map((f) => join(__dirname, f));
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(
        /sql\s*\.\s*(raw|lit)\b|sql\s*\[|\.raw\(|dangerouslyRaw|\{[^}]*\b(raw|lit)\b[^}]*\}\s*=\s*sql\b/,
      );
    }
  });
});
