import type { Span } from '@opentelemetry/api';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { parseEnv } from '../env';

const REDACTED_ATTRIBUTES = [
  'http.user_agent',
  'user_agent.original',
  'client.address',
  'client.port',
  'net.peer.ip',
  'net.peer.port',
  'network.peer.address',
  'network.peer.port',
  'url.query',
  'url.full',
  'http.url',
  'http.target',
] as const;

/** SR-OBS-1: spans carry no visitor IP, user agent or query string. */
export function redactSpan(span: Pick<Span, 'setAttribute'>): void {
  for (const name of REDACTED_ATTRIBUTES) span.setAttribute(name, '');
}

/**
 * Starts the OTel SDK. Graceful no-op (returns undefined) when OTEL_SDK_DISABLED=true
 * or OTEL_EXPORTER_OTLP_ENDPOINT is unset.
 */
export function startOtel(
  source: NodeJS.ProcessEnv = process.env,
): NodeSDK | undefined {
  const env = parseEnv(source);
  if (env.otelSdkDisabled || !env.otelExporterOtlpEndpoint) return undefined;

  // The SDK builds the OTLP gRPC trace and metric exporters from these variables.
  source.OTEL_SERVICE_NAME ??= env.otelServiceName;
  source.OTEL_TRACES_EXPORTER ??= 'otlp';
  source.OTEL_METRICS_EXPORTER ??= 'otlp';
  source.OTEL_LOGS_EXPORTER ??= 'none';
  source.OTEL_EXPORTER_OTLP_PROTOCOL ??= 'grpc';

  const sdk = new NodeSDK({
    instrumentations: [
      new HttpInstrumentation({
        applyCustomAttributesOnSpan: (span) => redactSpan(span),
      }),
      new ExpressInstrumentation(),
      new NestInstrumentation(),
      new PgInstrumentation(),
    ],
  });
  sdk.start();
  process.once('SIGTERM', () => {
    sdk.shutdown().catch(() => undefined);
  });
  return sdk;
}
