import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { DEFAULT_VERSION, VERSION_HEADER } from '../../http/version.middleware';

export const CONTENT_CACHE_CONTROL = 'public, max-age=60';
export const MAX_IF_NONE_MATCH_LENGTH = 2048;
export const MAX_IF_NONE_MATCH_ENTRIES = 32;

/** Strong validator: sha256(version + "\n" + body), base64url, quoted (D-230-3). */
export function computeEtag(version: string, body: string): string {
  const digest = createHash('sha256')
    .update(`${version}\n${body}`)
    .digest('base64url');
  return `"${digest}"`;
}

/**
 * RFC 9110 13.1.2 weak comparison. `*` or any equal tag matches. A header over 2048
 * characters or with more than 32 entries never matches (no CPU amplification, never a 4xx).
 */
export function ifNoneMatchMatches(
  header: string | undefined,
  etag: string,
): boolean {
  if (header === undefined || header.length > MAX_IF_NONE_MATCH_LENGTH) {
    return false;
  }
  const entries = header.split(',');
  if (entries.length > MAX_IF_NONE_MATCH_ENTRIES) return false;
  for (const raw of entries) {
    const entry = raw.trim();
    if (entry === '*') return true;
    const tag = entry.startsWith('W/') ? entry.slice(2) : entry;
    if (tag === etag) return true;
  }
  return false;
}

function resolveVersion(res: Response): string {
  const header = res.getHeader(VERSION_HEADER);
  return typeof header === 'string' ? header : DEFAULT_VERSION;
}

/** Single writer of content responses: strong ETag, cache headers, 304 without body. */
export function sendContent(req: Request, res: Response, dto: unknown): void {
  const body = JSON.stringify(dto);
  const etag = computeEtag(resolveVersion(res), body);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', CONTENT_CACHE_CONTROL);
  const header = req.headers['if-none-match'];
  if (
    ifNoneMatchMatches(Array.isArray(header) ? header.join(',') : header, etag)
  ) {
    res.status(304).end();
    return;
  }
  res
    .status(200)
    .setHeader('Content-Type', 'application/json; charset=utf-8')
    .send(body);
}
