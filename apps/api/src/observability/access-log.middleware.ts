import { Logger } from '@nestjs/common';
import { trace } from '@opentelemetry/api';
import type { NextFunction, Request, Response } from 'express';
import { getRequestId } from '../http/request-id.middleware';
import { runWithRequestContext } from './request-context';

const logger = new Logger('Access');

/** Route template (never the raw URL, so no query string or ids), or `unmatched`. */
export function routeTemplate(req: Request): string {
  const path: unknown = req.route?.path;
  return typeof path === 'string' ? `${req.baseUrl}${path}` : 'unmatched';
}

/**
 * Binds the request id and trace ids to the async context and writes one access
 * line per request: method, route, status, duration. No IP, user agent, headers
 * or query (SR-OBS-1). Must run after the request id middleware.
 */
export function accessLogMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = process.hrtime.bigint();
  const spanContext = trace.getActiveSpan()?.spanContext();
  const context = {
    requestId: getRequestId(res),
    traceId: spanContext?.traceId,
    spanId: spanContext?.spanId,
  };
  let logged = false;
  const log = (): void => {
    if (logged) return;
    logged = true;
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    runWithRequestContext(context, () =>
      logger.log({
        message: 'request',
        method: req.method,
        route: routeTemplate(req),
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      }),
    );
  };
  res.once('finish', log);
  res.once('close', log);
  runWithRequestContext(context, next);
}
