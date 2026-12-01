// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fetchContent, MAX_BODY_BYTES, resetEtagMemo } from './client';
import { ContentFetchError } from './types';

const HOST = 'portfolio-api.apps.svc.cluster.local';
const parse = (x: unknown) => {
  if (typeof x !== 'object' || x === null || !('ok' in x))
    throw new Error(`bad body from ${HOST}`);
  return x as { ok: number };
};

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...init.headers },
    ...init,
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env['API_BASE_URL'] = `http://${HOST}`;
  process.env['ASSETS_BASE_URL'] = 'https://assets.example.test/';
  process.env['API_TIMEOUT_MS'] = '50';
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  resetEtagMemo();
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ['API_BASE_URL', 'ASSETS_BASE_URL', 'API_TIMEOUT_MS'])
    delete process.env[k];
});

async function failure(p: Promise<unknown>): Promise<ContentFetchError> {
  const err = await p.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(ContentFetchError);
  return err as ContentFetchError;
}

describe('request shape', () => {
  it('sends exactly the allowlisted headers to the fixed URL', async () => {
    fetchMock.mockResolvedValue(json({ ok: 1 }));
    await expect(fetchContent('/career', parse)).resolves.toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.href).toBe(`http://${HOST}/career`);
    expect(init.method).toBe('GET');
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(Object.keys(init.headers as object).sort()).toEqual([
      'Accept',
      'X-API-Version',
    ]);
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      'X-API-Version': '1',
    });
  });
});

describe('failures', () => {
  it('maps a redirect rejection (fetch throws) to network', async () => {
    fetchMock.mockRejectedValue(new TypeError(`redirect to ${HOST}`));
    const err = await failure(fetchContent('/hero', parse));
    expect(err.kind).toBe('network');
  });

  it('requests with redirect "error" and treats a 3xx response as a status error', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: `http://${HOST}/elsewhere` },
      }),
    );
    const err = await failure(fetchContent('/hero', parse));
    expect(err).toMatchObject({ kind: 'status', status: 302 });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.redirect).toBe('error');
  });

  it('maps a timeout', async () => {
    fetchMock.mockImplementation(
      (_u: URL, init: RequestInit) =>
        new Promise((_res, rej) => {
          init.signal?.addEventListener('abort', () =>
            rej(init.signal?.reason),
          );
        }),
    );
    const err = await failure(fetchContent('/projects', parse));
    expect(err.kind).toBe('timeout');
  });

  it('maps 503 with Retry-After to status, without retrying', async () => {
    fetchMock.mockResolvedValue(
      new Response('x', { status: 503, headers: { 'retry-after': '5' } }),
    );
    const err = await failure(fetchContent('/projects', parse));
    expect(err).toMatchObject({ kind: 'status', status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a streamed body over the cap as schema', async () => {
    const chunk = new Uint8Array(64 * 1024).fill(97);
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(chunk);
      },
    });
    fetchMock.mockResolvedValue(new Response(stream, { status: 200 }));
    const err = await failure(fetchContent('/hero', parse));
    expect(err.kind).toBe('schema');
    expect(MAX_BODY_BYTES).toBe(262144);
  });

  it('accepts a body of exactly the cap and cancels the stream above it', async () => {
    const pad = 'a'.repeat(MAX_BODY_BYTES - '{"ok":1,"p":""}'.length);
    const exact = `{"ok":1,"p":"${pad}"}`;
    expect(new TextEncoder().encode(exact).byteLength).toBe(MAX_BODY_BYTES);
    fetchMock.mockResolvedValueOnce(new Response(exact, { status: 200 }));
    await expect(fetchContent('/hero', parse)).resolves.toMatchObject({
      ok: 1,
    });

    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(MAX_BODY_BYTES + 1).fill(97));
      },
      cancel,
    });
    fetchMock.mockResolvedValueOnce(new Response(stream, { status: 200 }));
    expect((await failure(fetchContent('/hero', parse))).kind).toBe('schema');
    expect(cancel).toHaveBeenCalled();
  });

  it('rejects an oversized declared content-length', async () => {
    fetchMock.mockResolvedValue(
      new Response('{}', {
        status: 200,
        headers: { 'content-length': String(MAX_BODY_BYTES + 1) },
      }),
    );
    expect((await failure(fetchContent('/hero', parse))).kind).toBe('schema');
  });

  it('maps a parser error and invalid JSON to schema', async () => {
    fetchMock.mockResolvedValueOnce(json({ nope: true }));
    expect((await failure(fetchContent('/hero', parse))).kind).toBe('schema');
    fetchMock.mockResolvedValueOnce(new Response('{not json', { status: 200 }));
    expect((await failure(fetchContent('/hero', parse))).kind).toBe('schema');
  });

  it('never puts host or address in message or cause', async () => {
    const cases: Array<() => void> = [
      () => fetchMock.mockRejectedValue(new TypeError(`fail ${HOST} 10.0.0.9`)),
      () => fetchMock.mockResolvedValue(json({ bad: HOST })),
      () => fetchMock.mockResolvedValue(new Response(HOST, { status: 500 })),
    ];
    for (const arrange of cases) {
      arrange();
      const err = await failure(fetchContent('/career', parse));
      const dump = JSON.stringify([err.message, err.cause, err.stack]);
      expect(dump).not.toContain(HOST);
      expect(dump).not.toContain('10.0.0.9');
      expect(err.cause).toEqual({ path: '/career', kind: err.kind });
    }
  });

  it('fails with kind config when API_BASE_URL is missing, with no fetch', async () => {
    delete process.env['API_BASE_URL'];
    const err = await failure(fetchContent('/hero', parse));
    expect(err.kind).toBe('config');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('ETag memo', () => {
  it('sends If-None-Match and reuses the stored body on 304', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ ok: 7 }, { headers: { etag: '"abc"' } }),
    );
    await fetchContent('/hero', parse);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    await expect(fetchContent('/hero', parse)).resolves.toEqual({ ok: 7 });
    const init = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)['If-None-Match']).toBe(
      '"abc"',
    );
  });

  it('treats 304 without a memo entry as a status error', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 304 }));
    expect(await failure(fetchContent('/hero', parse))).toMatchObject({
      kind: 'status',
      status: 304,
    });
  });
});
