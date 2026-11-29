import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const SRC = join(__dirname, '..');
const FORBIDDEN_DIRS = [
  'database/migrator',
  'database/seed',
  'database/migrations',
];

function resolveImport(from: string, spec: string): string | undefined {
  const base = join(dirname(from), spec);
  return [`${base}.ts`, join(base, 'index.ts')].find((p) => existsSync(p));
}

/** Every file reachable from `entry` through relative imports. */
function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/from\s+'(\.[^']*)'/g)) {
      const resolved = resolveImport(file, match[1] as string);
      if (resolved) queue.push(resolved);
    }
  }
  return seen;
}

describe('AppModule isolation (D-221-3)', () => {
  it('its import graph never reaches src/database/migrator, seed or migrations', () => {
    const files = [...reachable(join(SRC, 'app.module.ts'))].map((f) =>
      relative(SRC, f).split(sep).join('/'),
    );

    expect(files).toContain('database/database.module.ts');
    const offenders = files.filter((f) =>
      FORBIDDEN_DIRS.some((dir) => f.startsWith(`${dir}/`)),
    );
    expect(offenders).toEqual([]);
  });

  it('the API entrypoint never reaches them either', () => {
    const files = [...reachable(join(SRC, 'main.ts'))].map((f) =>
      relative(SRC, f).split(sep).join('/'),
    );

    expect(
      files.filter((f) => FORBIDDEN_DIRS.some((d) => f.startsWith(`${d}/`))),
    ).toEqual([]);
  });

  it('AppModule imports only the read-only database module', () => {
    const text = readFileSync(join(SRC, 'app.module.ts'), 'utf8');

    expect(text).toContain('DatabaseModule.forReadOnly()');
    expect(text).not.toContain('forOwner');
  });
});
