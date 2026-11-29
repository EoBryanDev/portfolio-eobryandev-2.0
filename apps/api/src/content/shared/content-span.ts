import {
  type Attributes,
  type Span,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api';
import type { TApiVersion } from './content.dto';

/** Callback receives the span to add result attributes (item counts, flags). */
export type TSpanSetter = (attributes: Attributes) => void;

function errorType(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'Error';
}

/**
 * Child span `content.get <resource>` (D-230-5). On error only the status and
 * `error.type` are set: `recordException` is never called because its message and
 * stack can carry the database host (SR-SEC-4).
 */
export async function withContentSpan<T>(
  resource: string,
  version: TApiVersion,
  fn: (setAttributes: TSpanSetter) => Promise<T>,
): Promise<T> {
  const tracer = trace.getTracer('portfolio-api');
  return tracer.startActiveSpan(
    `content.get ${resource}`,
    {
      attributes: { 'content.resource': resource, 'api.version': version },
    },
    async (span: Span) => {
      try {
        return await fn((attributes) => span.setAttributes(attributes));
      } catch (error) {
        span.setAttribute('error.type', errorType(error));
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    },
  );
}
