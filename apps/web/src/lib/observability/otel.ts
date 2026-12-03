import {
  context,
  type TracerProvider as ITracerProvider,
  propagation,
  trace,
} from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import {
  defaultResource,
  detectResources,
  hostDetector,
  osDetector,
  type Resource,
  resourceAttributesEnvDetector,
  resourceFromAttributes,
} from '@opentelemetry/resources';
import {
  AlwaysOnSampler,
  BatchSpanProcessor,
  ParentBasedSampler,
  type Span,
  type SpanExporter,
  type SpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';

/** Env-like source; NodeJS.ProcessEnv is too strict under Next's NODE_ENV typing. */
export type TEnvSource = Readonly<Record<string, string | undefined>>;

export const DEFAULT_SERVICE_NAME = 'portfolio-web';

export interface IOtelEnv {
  readonly disabled: boolean;
  readonly serviceName: string;
  readonly endpoint: string | undefined;
}

/** Same rules as apps/api parseEnv: invalid values fail fast, unset endpoint = no-op. */
export function parseOtelEnv(source: TEnvSource): IOtelEnv {
  const disabledRaw = source['OTEL_SDK_DISABLED'];
  if (
    disabledRaw !== undefined &&
    disabledRaw !== '' &&
    disabledRaw !== 'true' &&
    disabledRaw !== 'false'
  ) {
    throw new Error(
      'Invalid environment: OTEL_SDK_DISABLED must be "true" or "false"',
    );
  }
  const endpointRaw = source['OTEL_EXPORTER_OTLP_ENDPOINT'];
  let endpoint: string | undefined;
  if (endpointRaw !== undefined && endpointRaw !== '') {
    try {
      new URL(endpointRaw);
    } catch {
      throw new Error(
        'Invalid environment: OTEL_EXPORTER_OTLP_ENDPOINT must be a URL',
      );
    }
    endpoint = endpointRaw;
  }
  return {
    disabled: disabledRaw === 'true',
    serviceName: source['OTEL_SERVICE_NAME'] || DEFAULT_SERVICE_NAME,
    endpoint,
  };
}

/**
 * SR-OBS-1: Next's root span carries `http.target` = req.url; drop the query string
 * (path only). Next sets no IP or user-agent attributes; blank them defensively.
 */
export class RedactingSpanProcessor implements SpanProcessor {
  onStart(span: Span): void {
    const target = span.attributes['http.target'];
    if (typeof target === 'string') {
      const q = target.indexOf('?');
      if (q !== -1) span.setAttribute('http.target', target.slice(0, q));
    }
    for (const name of [
      'http.user_agent',
      'user_agent.original',
      'client.address',
      'net.peer.ip',
      'url.query',
    ]) {
      if (name in span.attributes) span.setAttribute(name, '');
    }
  }
  onEnd(): void {}
  forceFlush(): Promise<void> {
    return Promise.resolve();
  }
  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Resource from explicit detectors only: OTEL_RESOURCE_ATTRIBUTES (read from
 * process.env, e.g. deployment.environment), host and os. No cloud detectors are
 * installed or run, so there are no metadata probes to 169.254.169.254.
 */
export function buildResource(serviceName: string): Resource {
  return defaultResource()
    .merge(
      detectResources({
        detectors: [hostDetector, osDetector, resourceAttributesEnvDetector],
      }),
    )
    .merge(resourceFromAttributes({ 'service.name': serviceName }));
}

export interface IStartOtelOptions {
  /** Test seam; production uses the OTLP gRPC exporter. */
  readonly exporter?: SpanExporter;
}

/**
 * Registers the global tracer provider, W3C propagator and async context manager.
 * No-op (returns undefined) when OTEL_SDK_DISABLED=true or no endpoint is set,
 * so local dev, tests and CI never connect anywhere.
 */
export function startOtel(
  source: TEnvSource = process.env,
  options: IStartOtelOptions = {},
): ITracerProvider | undefined {
  const env = parseOtelEnv(source);
  if (env.disabled || !env.endpoint) return undefined;

  const exporter =
    options.exporter ?? new OTLPTraceExporter({ url: env.endpoint });
  const provider = new TracerProvider({
    resource: buildResource(env.serviceName),
    // Same as the API (SDK default): parentbased_always_on.
    sampler: new ParentBasedSampler({ root: new AlwaysOnSampler() }),
    spanProcessors: [
      new RedactingSpanProcessor(),
      new BatchSpanProcessor({ exporter }),
    ],
  });

  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable(),
  );
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);

  process.once('SIGTERM', () => {
    provider.shutdown().catch(() => undefined);
  });
  return provider;
}
