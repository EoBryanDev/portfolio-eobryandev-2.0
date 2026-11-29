import type { NextFunction, Request, Response } from 'express';
import { buildProblem, PROBLEM_CONTENT_TYPE } from './problem';
import { getRequestId } from './request-id.middleware';

export const VERSION_HEADER = 'X-API-Version';
export const DEFAULT_VERSION = '1';
export const SUPPORTED_VERSIONS: readonly string[] = [DEFAULT_VERSION];

const WELL_FORMED = /^([0-9]{1,3})(?:\.([0-9]{1,3}))?$/;
const HEALTH_PATHS: ReadonlySet<string> = new Set(['/healthz', '/readyz']);

/**
 * Resolves the header value to a supported canonical version, or null when it is
 * malformed or unsupported. `1.0` is equal to `1`; absent means the default.
 */
export function resolveVersion(raw: unknown): string | null {
  if (raw === undefined) {
    return DEFAULT_VERSION;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const match = WELL_FORMED.exec(raw);
  if (!match) {
    return null;
  }
  const [, major = '', minor] = match;
  if (minor !== undefined && Number(minor) !== 0) {
    return null;
  }
  const canonical = String(Number(major));
  return SUPPORTED_VERSIONS.includes(canonical) ? canonical : null;
}

function isHealthPath(url: string): boolean {
  const path = url.split('?')[0] ?? '';
  return HEALTH_PATHS.has(path);
}

/**
 * Version check before routing (ADR 0010). Rewrites the header to the canonical
 * value because Nest compares it as an exact string. Health paths are skipped.
 */
export function versionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (isHealthPath(req.originalUrl ?? req.url)) {
    next();
    return;
  }

  res.vary(VERSION_HEADER);
  const version = resolveVersion(req.headers['x-api-version']);
  if (version === null) {
    const problem = {
      ...buildProblem(400, req.originalUrl ?? req.url, getRequestId(res)),
      supportedVersions: SUPPORTED_VERSIONS,
    };
    res
      .status(400)
      .setHeader('Cache-Control', 'no-store')
      .setHeader('Content-Type', PROBLEM_CONTENT_TYPE)
      .send(JSON.stringify(problem));
    return;
  }

  req.headers['x-api-version'] = version;
  res.setHeader(VERSION_HEADER, version);
  next();
}
