// Hardened image optimizer config (EOB-256, design D-218-7, SR-IMG-1..4).
// Pure module so it can be unit tested; next.config.ts imports it.
import type { NextConfig } from 'next';

type ImagesConfig = NonNullable<NextConfig['images']>;

const ASSETS_HOST = 'objectstorage.us-phoenix-1.oraclecloud.com';
// /n/<namespace>/b/<bucket>/o/<project prefix>/ : never the bucket root.
const PREFIX_RE =
  /^\/n\/[A-Za-z0-9]+\/b\/[A-Za-z0-9._-]+\/o\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\/$/;

export function buildImagesConfig(
  assetsBaseUrl: string | undefined,
): ImagesConfig {
  if (!assetsBaseUrl) {
    throw new Error(
      'ASSETS_BASE_URL is required (build arg), e.g. https://<host>/n/<ns>/b/<bucket>/o/<prefix>/',
    );
  }
  if (!assetsBaseUrl.startsWith('https://')) {
    throw new Error('ASSETS_BASE_URL must start with https://');
  }
  let url: URL;
  try {
    url = new URL(assetsBaseUrl);
  } catch {
    throw new Error('ASSETS_BASE_URL is not a valid URL');
  }
  if (url.hostname !== ASSETS_HOST) {
    throw new Error(`ASSETS_BASE_URL host must be ${ASSETS_HOST}`);
  }
  if (url.port || url.username || url.password || url.search || url.hash) {
    throw new Error(
      'ASSETS_BASE_URL must not carry port, credentials, query or fragment',
    );
  }
  if (!PREFIX_RE.test(url.pathname)) {
    throw new Error(
      'ASSETS_BASE_URL path must be the project prefix /n/<ns>/b/<bucket>/o/<prefix>/ (never root)',
    );
  }
  return {
    // SR-IMG-1: exactly one entry, no domains.
    remotePatterns: [
      {
        protocol: 'https',
        hostname: url.hostname,
        port: '',
        pathname: `${url.pathname}**`,
        search: '',
      },
    ],
    // SR-IMG-4: bundled fallback only.
    localPatterns: [{ pathname: '/hero-me.png', search: '' }],
    // SR-IMG-2
    dangerouslyAllowSVG: false,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    // SR-IMG-3
    maximumRedirects: 0,
    // SR-IMG-4: bounded cache-key space.
    qualities: [75],
    deviceSizes: [640, 768, 1080, 1280, 1920],
    imageSizes: [256, 384],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2592000,
  };
}
