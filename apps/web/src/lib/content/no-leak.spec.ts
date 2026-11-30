// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const webRoot = path.resolve(__dirname, '../../..');
const srcRoot = path.join(webRoot, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('API_BASE_URL stays server-side', () => {
  it('no client component imports the content layer or reads API_BASE_URL', () => {
    for (const file of walk(srcRoot).filter((f) => /\.tsx?$/.test(f))) {
      if (file.endsWith('.spec.ts') || file.endsWith('.spec.tsx')) continue;
      const text = readFileSync(file, 'utf8');
      if (!/^['"]use client['"]/m.test(text)) continue;
      expect(text, file).not.toMatch(/lib\/content|API_BASE_URL/);
    }
  });

  it('no NEXT_PUBLIC_ variant of the internal URL exists', () => {
    for (const file of walk(srcRoot)) {
      if (file.endsWith('no-leak.spec.ts')) continue;
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/NEXT_PUBLIC_API/);
    }
  });

  it('client.ts and cached.ts are server-only', () => {
    for (const f of ['client.ts', 'cached.ts', 'env.ts', 'load-section.ts']) {
      expect(readFileSync(path.join(__dirname, f), 'utf8')).toContain(
        "import 'server-only'",
      );
    }
  });

  // Build check: runs after `next build`; skipped when no build output exists.
  const staticDir = path.join(webRoot, '.next/static');
  it.skipIf(!existsSync(staticDir))(
    '.next/static contains neither API_BASE_URL nor portfolio-api',
    () => {
      for (const file of walk(staticDir)) {
        const text = readFileSync(file, 'utf8');
        expect(text, file).not.toContain('API_BASE_URL');
        expect(text, file).not.toContain('portfolio-api');
      }
    },
  );
});
