import 'server-only';
import { type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import { readContentEnv } from './env';
import {
  ContentFetchError,
  type TContentParser,
  type TContentPath,
  type TFetchErrorKind,
} from './types';

export const MAX_BODY_BYTES = 256 * 1024;

interface IMemoEntry {
  readonly etag: string;
  readonly data: unknown;
}

// Per pod, at most one entry per fixed path (5). Saves API serialization and payload.
const etagMemo = new Map<TContentPath, IMemoEntry>();

export function resetEtagMemo(): void {
  etagMemo.clear();
}

const tracer = trace.getTracer('portfolio-web');

function traceparentOf(span: Span): string | null {
  const ctx = span.spanContext();
  if (!/^[0-9a-f]{32}$/.test(ctx.traceId) || /^0+$/.test(ctx.traceId))
    return null;
  if (!/^[0-9a-f]{16}$/.test(ctx.spanId) || /^0+$/.test(ctx.spanId))
    return null;
  return `00-${ctx.traceId}-${ctx.spanId}-${(ctx.traceFlags & 0xff).toString(16).padStart(2, '0')}`;
}

function isAbort(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  const name = (err as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

async function readCapped(
  path: TContentPath,
  response: Response,
): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new ContentFetchError(path, 'schema');
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new ContentFetchError(path, 'schema');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(all);
}

async function doFetch<T>(
  path: TContentPath,
  parse: TContentParser<T>,
  span: Span,
): Promise<T> {
  const env = readContentEnv(path);
  const url = new URL(path, env.apiBaseUrl);
  const signal = AbortSignal.timeout(env.timeoutMs);

  // Header allowlist (SR-WEB-4): nothing forwarded from the incoming request.
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-API-Version': '1',
  };
  const traceparent = traceparentOf(span);
  if (traceparent !== null) headers['traceparent'] = traceparent;
  const memo = etagMemo.get(path);
  if (memo) headers['If-None-Match'] = memo.etag;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers,
      signal,
      redirect: 'error',
      cache: 'no-store',
    });
  } catch (err) {
    throw new ContentFetchError(
      path,
      isAbort(err, signal) ? 'timeout' : 'network',
    );
  }
  span.setAttribute('http.response.status_code', response.status);

  if (response.status === 304) {
    await response.body?.cancel().catch(() => undefined);
    if (!memo) throw new ContentFetchError(path, 'status', 304);
    return memo.data as T;
  }
  if (response.status < 200 || response.status > 299) {
    await response.body?.cancel().catch(() => undefined);
    throw new ContentFetchError(path, 'status', response.status);
  }

  let text: string;
  try {
    text = await readCapped(path, response);
  } catch (err) {
    if (err instanceof ContentFetchError) throw err;
    const kind: TFetchErrorKind = isAbort(err, signal) ? 'timeout' : 'network';
    throw new ContentFetchError(path, kind);
  }

  let data: T;
  try {
    data = parse(JSON.parse(text));
  } catch {
    throw new ContentFetchError(path, 'schema');
  }
  const etag = response.headers.get('etag');
  if (etag) etagMemo.set(path, { etag, data });
  else etagMemo.delete(path);
  return data;
}

/**
 * Fetches one fixed content path. Throws ContentFetchError only; no retry.
 * Span `content.fetch` is active during the call so `traceparent` is ours.
 */
export function fetchContent<T>(
  path: TContentPath,
  parse: TContentParser<T>,
): Promise<T> {
  return tracer.startActiveSpan(
    'content.fetch',
    { attributes: { 'content.section': path.slice(1) } },
    async (span) => {
      try {
        return await doFetch(path, parse, span);
      } catch (err) {
        const kind = err instanceof ContentFetchError ? err.kind : 'network';
        span.setAttribute('error.type', kind);
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw err instanceof ContentFetchError
          ? err
          : new ContentFetchError(path, 'network');
      } finally {
        span.end();
      }
    },
  );
}
