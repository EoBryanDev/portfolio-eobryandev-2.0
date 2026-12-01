import { describe, expect, it } from 'vitest';
import { buildImagesConfig } from './images';

const PROD =
  'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';

describe('buildImagesConfig (SR-IMG-1..4)', () => {
  const cfg = buildImagesConfig(PROD);

  it('has exactly the single SR-IMG-1 remotePattern', () => {
    expect(cfg.remotePatterns).toStrictEqual([
      {
        protocol: 'https',
        hostname: 'objectstorage.us-phoenix-1.oraclecloud.com',
        port: '',
        pathname: '/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/**',
        search: '',
      },
    ]);
    expect(cfg).not.toHaveProperty('domains');
  });

  it('never widens the pattern to the bucket or host root', () => {
    for (const v of [
      'https://objectstorage.us-phoenix-1.oraclecloud.com/',
      'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/',
    ]) {
      expect(() => buildImagesConfig(v)).toThrow();
    }
    expect(cfg.remotePatterns?.[0]?.pathname).not.toBe('/**');
  });

  it('hardens the optimizer', () => {
    expect(cfg.dangerouslyAllowSVG).toBe(false);
    expect(cfg.contentDispositionType).toBe('attachment');
    expect(cfg.contentSecurityPolicy).toBe(
      "default-src 'self'; script-src 'none'; sandbox;",
    );
    expect(cfg.maximumRedirects).toBe(0);
    expect(cfg.qualities).toEqual([75]);
    expect(cfg.formats).toEqual(['image/avif', 'image/webp']);
    expect(cfg.minimumCacheTTL).toBeGreaterThanOrEqual(2592000);
    expect(cfg.localPatterns).toEqual([
      { pathname: '/hero-me.png', search: '' },
    ]);
  });

  it('rejects a prefix without trailing slash', () => {
    expect(() => buildImagesConfig(PROD.slice(0, -1))).toThrow();
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['http', PROD.replace('https', 'http')],
    ['root path', 'https://objectstorage.us-phoenix-1.oraclecloud.com/'],
    [
      'bucket root',
      'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/',
    ],
    [
      'wildcard path',
      'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/**/',
    ],
    [
      'other host',
      PROD.replace('objectstorage.us-phoenix-1.oraclecloud.com', 'example.com'),
    ],
    ['port', PROD.replace('.com/', '.com:8443/')],
    ['query', `${PROD}?x=1`],
  ])('fails for %s', (_n, v) => {
    expect(() => buildImagesConfig(v)).toThrow();
  });
});
