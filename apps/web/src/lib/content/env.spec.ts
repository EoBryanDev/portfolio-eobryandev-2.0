// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { describeContentEnvProblems, readContentEnv } from './env';
import { ContentFetchError } from './types';

afterEach(() => {
  for (const k of [
    'API_BASE_URL',
    'ASSETS_BASE_URL',
    'API_TIMEOUT_MS',
    'CONTENT_REVALIDATE_SECONDS',
  ])
    delete process.env[k];
});

describe('readContentEnv', () => {
  it('applies defaults', () => {
    process.env['API_BASE_URL'] = 'http://api.internal';
    process.env['ASSETS_BASE_URL'] = 'https://a.example.test/';
    expect(readContentEnv('/hero')).toMatchObject({
      timeoutMs: 1500,
      revalidateSeconds: 300,
    });
  });

  it('fails clearly on missing API_BASE_URL or non-https assets', () => {
    process.env['ASSETS_BASE_URL'] = 'http://a.example.test/';
    expect(() => readContentEnv('/hero')).toThrow(ContentFetchError);
    expect(describeContentEnvProblems()).toEqual([
      expect.stringContaining('API_BASE_URL'),
      expect.stringContaining('ASSETS_BASE_URL'),
    ]);
  });
});
