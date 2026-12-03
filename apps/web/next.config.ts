import path from 'node:path';
import type { NextConfig } from 'next';
import { buildImagesConfig } from './config/images';

const repoRoot = path.resolve(__dirname, '../..');

// ADR 0013 (report-only until enforcement decision) and SR-HDR-2.
const csp = [
  "default-src 'self'",
  // Cloudflare injects the Web Analytics beacon at the edge.
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self'",
  // next/image emits style="color:transparent"; attribute styles cannot run code.
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy-Report-Only', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  // Self-host (K8s): gera .next/standalone com server.js + deps mínimas.
  // Vercel ignora este campo (usa o próprio runtime), então o deploy atual
  // continua intacto.
  output: 'standalone',
  // Monorepo: standalone server lands at .next/standalone/apps/web/server.js
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  // Workspace package shipped as TS source.
  transpilePackages: ['@portfolio/api-types'],
  // EOB-346: keep the gRPC exporter as a real node_modules require so output tracing
  // copies its full pnpm dependency chain (@grpc/grpc-js) into the standalone output.
  serverExternalPackages: ['@opentelemetry/exporter-trace-otlp-grpc'],
  // SR-IMG-1..4; build fails without a valid ASSETS_BASE_URL.
  images: buildImagesConfig(process.env.ASSETS_BASE_URL),
  // SR-WEB-1
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  ...(process.env.NODE_ENV !== 'production' && {
    allowedDevOrigins: ['10.0.0.122'],
  }),
};

export default nextConfig;
