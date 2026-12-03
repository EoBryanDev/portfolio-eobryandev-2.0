// @vitest-environment node
import { context, propagation, trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  type Span,
  type TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { fetchContent, resetEtagMemo } from '../content/client';
import {
  buildResource,
  parseOtelEnv,
  RedactingSpanProcessor,
  startOtel,
} from './otel';

const ENDPOINT = 'http://collector.monitoring.svc.cluster.local:4317';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('parseOtelEnv / startOtel no-op', () => {
  it('is a no-op when no endpoint is configured', () => {
    expect(startOtel({})).toBeUndefined();
    expect(startOtel({ OTEL_EXPORTER_OTLP_ENDPOINT: '' })).toBeUndefined();
  });

  it('is a no-op when OTEL_SDK_DISABLED is true', () => {
    expect(
      startOtel({
        OTEL_SDK_DISABLED: 'true',
        OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT,
      }),
    ).toBeUndefined();
  });

  it('fails fast on invalid values', () => {
    expect(() => parseOtelEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: 'nope' })).toThrow(
      'Invalid environment',
    );
    expect(() => parseOtelEnv({ OTEL_SDK_DISABLED: 'yes' })).toThrow(
      'Invalid environment',
    );
  });

  it('defaults the service name to portfolio-web', () => {
    expect(parseOtelEnv({}).serviceName).toBe('portfolio-web');
    expect(parseOtelEnv({ OTEL_SERVICE_NAME: 'x' }).serviceName).toBe('x');
  });
});

describe('buildResource', () => {
  it('sets service.name, reads OTEL_RESOURCE_ATTRIBUTES, has no cloud attributes', () => {
    vi.stubEnv('OTEL_RESOURCE_ATTRIBUTES', 'deployment.environment=production');
    const attrs = buildResource('portfolio-web').attributes;
    expect(attrs['service.name']).toBe('portfolio-web');
    expect(attrs['deployment.environment']).toBe('production');
    expect(Object.keys(attrs).some((k) => k.startsWith('cloud.'))).toBe(false);
  });
});

describe('RedactingSpanProcessor', () => {
  it('drops the query string from http.target and blanks client identity', () => {
    const attributes: Record<string, unknown> = {
      'http.target': '/?utm_source=x&email=a@b.c',
      'user_agent.original': 'Mozilla',
    };
    const span = {
      attributes,
      setAttribute: (k: string, v: unknown) => {
        attributes[k] = v;
      },
    } as unknown as Span;
    new RedactingSpanProcessor().onStart(span);
    expect(attributes['http.target']).toBe('/');
    expect(attributes['user_agent.original']).toBe('');
  });
});

describe('trace propagation web -> api', () => {
  it('exports content.fetch and sends its traceparent to the API', async () => {
    vi.stubEnv('API_BASE_URL', 'http://portfolio-api.apps.svc.cluster.local');
    vi.stubEnv('ASSETS_BASE_URL', 'https://assets.example.test/');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"ok":1}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    resetEtagMemo();

    const exporter = new InMemorySpanExporter();
    const provider = startOtel(
      { OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT },
      { exporter },
    ) as TracerProvider;
    expect(provider).toBeDefined();

    await fetchContent('/career', (x) => x);
    await provider.forceFlush();

    const [span] = exporter.getFinishedSpans();
    expect(span?.name).toBe('content.fetch');
    expect(span?.resource.attributes['service.name']).toBe('portfolio-web');
    const ctx = span?.spanContext();
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect((init.headers as Record<string, string>)['traceparent']).toBe(
      `00-${ctx?.traceId}-${ctx?.spanId}-01`,
    );
    await provider.shutdown();
    // Not in afterEach: trace.disable() swaps the proxy provider that client.ts's
    // module-level tracer is bound to.
    trace.disable();
    context.disable();
    propagation.disable();
  });
});
