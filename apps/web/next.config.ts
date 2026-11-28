import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.resolve(__dirname, '../..');

const nextConfig: NextConfig = {
  // Self-host (K8s): gera .next/standalone com server.js + deps mínimas.
  // Vercel ignora este campo (usa o próprio runtime), então o deploy atual
  // continua intacto.
  output: 'standalone',
  // Monorepo: standalone server lands at .next/standalone/apps/web/server.js
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  // SR-WEB-1
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  ...(process.env.NODE_ENV !== 'production' && {
    allowedDevOrigins: ['10.0.0.122'],
  }),
};

export default nextConfig;
