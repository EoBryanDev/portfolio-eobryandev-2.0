// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dynamic, GET } from './route';

describe('/healthz', () => {
  it('answers 200 with minimal body and no-store', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('is always dynamic', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
