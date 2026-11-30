import 'server-only';
import { unstable_cache } from 'next/cache';
import { fetchContent } from './client';
import { readContentEnv } from './env';
import type { TContentParser, TContentPath } from './types';

// D-218-3 choice, confirmed in node_modules/next/dist/docs (unstable_cache.md,
// use-cache.md): `'use cache'` needs `cacheComponents`, which this app does not
// enable (and next.config.ts is not part of this task), and its `cacheLife`
// cannot take a runtime env value. `unstable_cache` accepts `revalidate` at
// call time and is supported in Next 16. Entries are not shared across pods.

export type TCacheState = 'hit' | 'revalidated' | 'stale';

export interface ICachedContent<T> {
  readonly data: T;
  readonly cache: TCacheState;
}

// Last good value per path: unstable_cache recomputes on expiry and a throw
// there would otherwise surface as a failure, so keep serving the last good
// content (spec: "A failed revalidation MUST keep serving the last good content").
const lastGood = new Map<TContentPath, unknown>();

export function resetLastGood(): void {
  lastGood.clear();
}

/** Returns parsed data (cached CONTENT_REVALIDATE_SECONDS) or throws ContentFetchError. */
export async function getCachedContent<T>(
  path: TContentPath,
  parse: TContentParser<T>,
): Promise<ICachedContent<T>> {
  const { revalidateSeconds } = readContentEnv(path);
  let invoked = false;
  const run = async (): Promise<T> => {
    invoked = true;
    return fetchContent(path, parse);
  };

  // 0 disables caching (ephemeral tests): no data cache, no last-good.
  if (revalidateSeconds === 0) {
    return { data: await run(), cache: 'revalidated' };
  }

  try {
    const data = await unstable_cache(run, [path, 'v1'], {
      revalidate: revalidateSeconds,
      tags: [`content:${path}`],
    })();
    lastGood.set(path, data);
    return { data, cache: invoked ? 'revalidated' : 'hit' };
  } catch (err) {
    if (lastGood.has(path)) {
      return { data: lastGood.get(path) as T, cache: 'stale' };
    }
    throw err;
  }
}
