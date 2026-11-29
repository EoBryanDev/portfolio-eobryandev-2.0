import 'server-only';
import { ContentFetchError, type TContentPath } from './types';

// Bracket access at call time keeps Next from inlining values at build time.
// API_BASE_URL is never NEXT_PUBLIC_ and this module is server-only (T-W7).

export interface IContentEnv {
  readonly apiBaseUrl: string;
  readonly timeoutMs: number;
  readonly revalidateSeconds: number;
  readonly assetsBaseUrl: string;
}

const DEFAULT_TIMEOUT_MS = 1500;
const DEFAULT_REVALIDATE_SECONDS = 300;

function nonNegativeInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function validUrl(raw: string | undefined, httpsOnly: boolean): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (httpsOnly && url.protocol !== 'https:') return null;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return raw;
  } catch {
    return null;
  }
}

/** Throws ContentFetchError(kind 'config') naming the path only, never a value. */
export function readContentEnv(path: TContentPath): IContentEnv {
  const env = process.env;
  const apiBaseUrl = validUrl(env['API_BASE_URL'], false);
  const assetsBaseUrl = validUrl(env['ASSETS_BASE_URL'], true);
  if (apiBaseUrl === null || assetsBaseUrl === null) {
    throw new ContentFetchError(path, 'config');
  }
  const timeoutMs = nonNegativeInt(env['API_TIMEOUT_MS'], DEFAULT_TIMEOUT_MS);
  return {
    apiBaseUrl,
    assetsBaseUrl,
    timeoutMs: timeoutMs === 0 ? DEFAULT_TIMEOUT_MS : timeoutMs,
    revalidateSeconds: nonNegativeInt(
      env['CONTENT_REVALIDATE_SECONDS'],
      DEFAULT_REVALIDATE_SECONDS,
    ),
  };
}

/** Names of the missing/invalid variables, for a single clear startup log. */
export function describeContentEnvProblems(): string[] {
  const env = process.env;
  const problems: string[] = [];
  if (validUrl(env['API_BASE_URL'], false) === null)
    problems.push('API_BASE_URL missing or not a valid http(s) URL');
  if (validUrl(env['ASSETS_BASE_URL'], true) === null)
    problems.push('ASSETS_BASE_URL missing or not a valid https:// URL');
  return problems;
}
