// Shared (server-only consumers) types for the content layer. No I/O here.

export const CONTENT_PATHS = [
  '/hero',
  '/career',
  '/tech-stack',
  '/projects',
  '/story-passages',
] as const;

export type TContentPath = (typeof CONTENT_PATHS)[number];

export type TFetchErrorKind =
  | 'status'
  | 'timeout'
  | 'network'
  | 'schema'
  | 'config';

/**
 * Message and cause carry the path and the kind only: never the host, the
 * address, the response body or the upstream error text (SR-WEB-4, D-218-2).
 */
export class ContentFetchError extends Error {
  readonly path: TContentPath;
  readonly kind: TFetchErrorKind;
  readonly status?: number;

  constructor(path: TContentPath, kind: TFetchErrorKind, status?: number) {
    super(`content fetch failed: ${path} (${kind})`, {
      cause: { path, kind },
    });
    this.name = 'ContentFetchError';
    this.path = path;
    this.kind = kind;
    if (status !== undefined) this.status = status;
  }
}

export type TSectionResult<T> =
  | { readonly status: 'ok'; readonly data: T }
  | { readonly status: 'unavailable' };

export type TContentParser<T> = (input: unknown) => T;
