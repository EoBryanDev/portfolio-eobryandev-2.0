import type { NextFunction, Request, Response } from 'express';
import { resolveVersion, versionMiddleware } from './version.middleware';

function run(url: string, header?: string | string[]) {
  const headers: Record<string, unknown> = {};
  if (header !== undefined) headers['x-api-version'] = header;
  const req = { url, originalUrl: url, headers } as unknown as Request;
  const set: Record<string, string> = {};
  const state = { status: 0, body: '' };
  const res = {
    locals: { requestId: 'rid' },
    vary: vi.fn(),
    setHeader: vi.fn((k: string, v: string) => {
      set[k] = v;
      return res;
    }),
    status: vi.fn((s: number) => {
      state.status = s;
      return res;
    }),
    send: vi.fn((b: string) => {
      state.body = b;
      return res;
    }),
  } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  versionMiddleware(req, res, next);
  return { req, res, next, set, state };
}

describe('resolveVersion', () => {
  it.each([
    [undefined, '1'],
    ['1', '1'],
    ['1.0', '1'],
    ['01', '1'],
  ])('resolves %j to %j', (raw, expected) => {
    expect(resolveVersion(raw)).toBe(expected);
  });

  it.each([
    '2',
    '1.1',
    '0',
    '',
    '<script>',
    '1.',
    '1.0.0',
    '1234',
    ' 1',
    '1, 1',
    ['1'],
  ])('rejects %j', (raw) => {
    expect(resolveVersion(raw)).toBeNull();
  });
});

describe('versionMiddleware', () => {
  it('defaults an absent header and sets response headers', () => {
    const { next, set, res } = run('/hero');
    expect(next).toHaveBeenCalled();
    expect(set['X-API-Version']).toBe('1');
    expect(res.vary).toHaveBeenCalledWith('X-API-Version');
  });

  it('rewrites 1.0 to 1 on the request', () => {
    const { req, next, set } = run('/hero', '1.0');
    expect(next).toHaveBeenCalled();
    expect(req.headers['x-api-version']).toBe('1');
    expect(set['X-API-Version']).toBe('1');
  });

  it.each(['2', '<script>'])('answers 400 for %j without echo', (value) => {
    const { next, state, set } = run('/hero?x=1', value);
    expect(next).not.toHaveBeenCalled();
    expect(state.status).toBe(400);
    const body = JSON.parse(state.body);
    expect(body).toMatchObject({
      type: 'https://eobryandev.synit.top/problems/unsupported-api-version',
      status: 400,
      instance: '/hero',
      requestId: 'rid',
      supportedVersions: ['1'],
    });
    expect(state.body).not.toContain(value);
    expect(set['Content-Type']).toBe('application/problem+json; charset=utf-8');
  });

  it.each(['/healthz', '/readyz', '/healthz?a=1'])(
    'skips %s even with a bad version',
    (url) => {
      const { next, set, res } = run(url, '99');
      expect(next).toHaveBeenCalled();
      expect(set['X-API-Version']).toBeUndefined();
      expect(res.vary).not.toHaveBeenCalled();
    },
  );
});
