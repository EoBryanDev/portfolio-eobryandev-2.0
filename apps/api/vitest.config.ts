import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // Integration specs need a real Postgres: `pnpm test:integration` (CI service).
    exclude: ['**/node_modules/**', 'src/**/*.integration.spec.ts'],
    // Unreachable on purpose: unit specs must never need a database.
    env: { DATABASE_URL: 'postgres://app:pw@127.0.0.1:1/unit' },
  },
});
