import 'server-only';
import { metrics, trace } from '@opentelemetry/api';
import { getFlags } from '../flags';
import { getCachedContent } from './cached';
import {
  ContentFetchError,
  type TContentParser,
  type TContentPath,
  type TSectionResult,
} from './types';

const counter = metrics
  .getMeter('portfolio-web')
  .createCounter('portfolio_web_section_fallback_total', {
    description: 'Sections rendered in their unavailable state',
  });

/**
 * Flag off: the caller's built-in content, no I/O of any kind.
 * Flag on: cached API content; on failure the fallback is chosen HERE, outside
 * the cache, so it is never cached. `builtIn` is supplied by the caller.
 */
export async function loadSection<T>(
  path: TContentPath,
  parse: TContentParser<T>,
  builtIn: T,
): Promise<TSectionResult<T>> {
  if (!getFlags().contentApi) return { status: 'ok', data: builtIn };

  try {
    const { data, cache } = await getCachedContent(path, parse);
    trace.getActiveSpan()?.setAttribute('content.cache', cache);
    return { status: 'ok', data };
  } catch (err) {
    const section = path.slice(1);
    const kind = err instanceof ContentFetchError ? err.kind : 'network';
    counter.add(1, { section });
    trace.getActiveSpan()?.addEvent('content.fallback', { section, kind });
    // Path/section and kind only; never host, body or upstream error text.
    console.warn(JSON.stringify({ event: 'content.fallback', section, kind }));
    return { status: 'unavailable' };
  }
}
