import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { trace } from '@opentelemetry/api';
import type { TLogLevel } from '../env';
import { getRequestContext } from './request-context';

const LEVELS_BY_THRESHOLD: Record<TLogLevel, LogLevel[]> = {
  debug: ['debug', 'log', 'warn', 'error', 'fatal'],
  info: ['log', 'warn', 'error', 'fatal'],
  warn: ['warn', 'error', 'fatal'],
  error: ['error', 'fatal'],
};

export function logLevelsFor(threshold: TLogLevel): LogLevel[] {
  return LEVELS_BY_THRESHOLD[threshold];
}

/**
 * Nest's built-in ConsoleLogger in JSON mode, adding service, requestId,
 * trace_id and span_id (D-214-3). Never records IPs, user agents or headers
 * (SR-OBS-1): only what callers pass in.
 */
export class JsonLogger extends ConsoleLogger {
  constructor(
    private readonly service: string,
    threshold: TLogLevel = 'info',
  ) {
    super({
      json: true,
      colors: false,
      compact: true,
      logLevels: logLevelsFor(threshold),
    });
  }

  protected override getJsonLogObject(
    message: unknown,
    options: {
      context: string;
      logLevel: LogLevel;
      writeStreamType?: 'stdout' | 'stderr';
      errorStack?: unknown;
    },
  ): ReturnType<ConsoleLogger['getJsonLogObject']> {
    const base = super.getJsonLogObject(message, options);
    const { pid: _pid, ...rest } = base;
    const request = getRequestContext();
    const spanContext = trace.getActiveSpan()?.spanContext();
    const entry: Record<string, unknown> = {
      ...rest,
      service: this.service,
    };
    if (request) entry.requestId = request.requestId;
    const traceId = spanContext?.traceId ?? request?.traceId;
    const spanId = spanContext?.spanId ?? request?.spanId;
    if (traceId) entry.trace_id = traceId;
    if (spanId) entry.span_id = spanId;
    return entry as ReturnType<ConsoleLogger['getJsonLogObject']>;
  }
}
