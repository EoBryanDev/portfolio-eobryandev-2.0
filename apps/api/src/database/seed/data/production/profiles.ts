import type { ISeedProfileRow } from '../../types';

/**
 * Portrait = apps/web/public/hero-me.png re-encoded by scripts/assets/prepare-image.mjs
 * (WebP, 1600x1600, 408332 bytes, sha256[0:8] 535651d8; reproduced locally by the DBA).
 * The object is uploaded by the owner (EOB-215) under the same key.
 * URL = ASSETS_BASE_URL + 'profile/main.535651d8.webp' (D-221-6).
 */
export const PRODUCTION_PROFILES: readonly ISeedProfileRow[] = [
  {
    slug: 'main',
    location: 'Itu, São Paulo, Brasil.',
    role: 'Desenvolvedor Fullstack',
    image_url:
      'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/profile/main.535651d8.webp',
    image_alt: 'Mauricio Bryan',
    image_width: 1600,
    image_height: 1600,
  },
];
