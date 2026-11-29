import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, CTX, makeSeedData, must } from '../../../test/seed-fixtures';
import { parseAssetsBaseUrl, parseSeedProfile } from './config';
import { formatViolations, validateSeed } from './run-seed';
import type { ISeedData, IViolation } from './types';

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
    (data.storyPassages[0] as { text: string }).text = text;
    expect(rules(data)).toEqual([`story-passages/text: ${rule}`]);
  });

  it('allows newline and a bare less-than sign', () => {
    const data = makeSeedData();
    (data.storyPassages[0] as { text: string }).text = 'a < 3\nb';
    expect(validateSeed(data, CTX)).toEqual([]);
  });

  it('limits story passages to 20', () => {
    const data = makeSeedData();
    const passages = Array.from({ length: 21 }, (_, i) => ({
      slug: `p-${i}`,
      text: 'x',
      sort_order: i + 1,
    }));
    expect(rules({ ...data, storyPassages: passages })).toEqual([
      'story-passages/count: max-20',
    ]);
  });

  it('checks structure: sort_order, primary, dates, image group, FK, slug, dev-', () => {
    const data = makeSeedData();
    must(data.projects[1]).sort_order = 5;
    must(data.careerEntries[0]).is_primary = true;
    must(data.careerEntries[1]).end_date = '2020-01-01';
    must(data.techSkills[0]).category_slug = 'nope';
    must(data.storyPassages[0]).slug = 'Bad Slug';
    must(data.profiles[0]).image_alt = null;
    const found = rules(data);
    expect(found).toEqual(
      expect.arrayContaining([
        'projects/sort_order: sort-order-contiguous-from-1',
        'career-entries/is_primary: at-most-one-primary',
        'career-entries/type: primary-must-be-education',
        'career-entries/end_date: start-after-end',
        'tech-skills/category_slug: unknown-category',
        'story-passages/slug: slug-format',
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
    must(data.storyPassages[0]).text = 'SECRET<script>\u0007';
    must(data.storyPassages[1]).slug = 'SECRET SLUG';
    const out: IViolation[] = validateSeed(data, CTX);
    const text = formatViolations(out);
    expect(text).not.toContain('SECRET');
    expect(text).toContain('story-passages/#2/slug: slug-format');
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
        /sql\s*\.\s*(raw|lit)\b|\.raw\(|dangerouslyRaw/,
      );
    }
  });
});
