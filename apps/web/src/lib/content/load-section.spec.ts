// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Next's data cache needs a request/incremental-cache context that does not
// exist in unit tests: model unstable_cache as a TTL map keyed by keyParts.
const store = new Map<string, { value: unknown; at: number }>();
vi.mock('next/cache', () => ({
  unstable_cache:
    <T>(
      fn: () => Promise<T>,
      keyParts: string[],
      opts: { revalidate: number },
    ) =>
    async () => {
      const key = keyParts.join('|');
      const hit = store.get(key);
      if (hit && Date.now() - hit.at < opts.revalidate * 1000) return hit.value;
      const value = await fn();
      store.set(key, { value, at: Date.now() });
      return value;
    },
}));

import { resetLastGood } from './cached';
import { resetEtagMemo } from './client';
import { loadSection } from './load-section';

const parse = (x: unknown) => {
  if (typeof x !== 'object' || x === null || !('v' in x))
    throw new Error('bad');
  return (x as { v: string }).v;
};
const ok = (v: string) => new Response(JSON.stringify({ v }), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  process.env['API_BASE_URL'] = 'http://portfolio-api.internal';
  process.env['ASSETS_BASE_URL'] = 'https://assets.example.test/';
  process.env['FEATURE_CONTENT_API'] = 'true';
  process.env['CONTENT_REVALIDATE_SECONDS'] = '300';
  store.clear();
  resetLastGood();
  resetEtagMemo();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  warn.mockRestore();
  for (const k of [
    'API_BASE_URL',
    'ASSETS_BASE_URL',
    'FEATURE_CONTENT_API',
    'CONTENT_REVALIDATE_SECONDS',
  ])
    delete process.env[k];
});

describe('loadSection', () => {
  it('flag off returns built-in content and performs zero fetches (even with no env)', async () => {
    process.env['FEATURE_CONTENT_API'] = 'false';
    delete process.env['API_BASE_URL'];
    await expect(loadSection('/hero', parse, 'built-in')).resolves.toEqual({
      status: 'ok',
      data: 'built-in',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('flag on returns API data and caches within the window', async () => {
    fetchMock.mockImplementation(async () => ok('api'));
    const r1 = await loadSection('/hero', parse, 'built-in');
    const r2 = await loadSection('/hero', parse, 'built-in');
    expect(r1).toEqual({ status: 'ok', data: 'api' });
    expect(r2).toEqual({ status: 'ok', data: 'api' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('serves the previous value after a failed revalidation (stale-on-error)', async () => {
    fetchMock.mockResolvedValueOnce(ok('good'));
    await loadSection('/career', parse, 'built-in');
    vi.setSystemTime(Date.now() + 301_000);
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 503 }));
    await expect(loadSection('/career', parse, 'built-in')).resolves.toEqual({
      status: 'ok',
      data: 'good',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns unavailable (not built-in) when nothing is cached, and logs path and kind only', async () => {
    fetchMock.mockResolvedValue(new Response('x', { status: 503 }));
    await expect(loadSection('/projects', parse, 'built-in')).resolves.toEqual({
      status: 'unavailable',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toEqual({
      event: 'content.fallback',
      section: 'projects',
      kind: 'status',
    });
    expect(line).not.toContain('portfolio-api');
  });

  it('never caches the fallback: a later success is served', async () => {
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }));
    expect((await loadSection('/hero', parse, 'b')).status).toBe('unavailable');
    fetchMock.mockResolvedValueOnce(ok('recovered'));
    expect(await loadSection('/hero', parse, 'b')).toEqual({
      status: 'ok',
      data: 'recovered',
    });
  });

  it('schema error with nothing cached is unavailable', async () => {
    fetchMock.mockResolvedValue(new Response('{"nope":1}', { status: 200 }));
    expect((await loadSection('/tech-stack', parse, 'b')).status).toBe(
      'unavailable',
    );
  });

  it('API_BASE_URL missing with flag on is unavailable with no fetch', async () => {
    delete process.env['API_BASE_URL'];
    expect((await loadSection('/hero', parse, 'b')).status).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('CONTENT_REVALIDATE_SECONDS=0 disables caching and last-good', async () => {
    process.env['CONTENT_REVALIDATE_SECONDS'] = '0';
    fetchMock.mockResolvedValueOnce(ok('a'));
    await loadSection('/hero', parse, 'b');
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }));
    expect((await loadSection('/hero', parse, 'b')).status).toBe('unavailable');
  });
});
