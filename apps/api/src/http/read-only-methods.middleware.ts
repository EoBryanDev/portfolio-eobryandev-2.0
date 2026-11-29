import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { buildProblem, PROBLEM_CONTENT_TYPE } from './problem';
import { REQUEST_ID_HEADER, resolveRequestId } from './request-id.middleware';

export const ALLOW_HEADER_VALUE = 'GET, HEAD, OPTIONS';

/**
 * Read-only method gate (SR-API-1, D-214-2). Only `req.method` as parsed by Node
 * is inspected: override headers and `_method` are never consulted and the body
 * is never read. OPTIONS answers 204 with no CORS headers.
 */
export function readOnlyMethodsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const method = req.method;
  if (method === 'GET' || method === 'HEAD') {
    next();
    return;
  }
  res.setHeader('Allow', ALLOW_HEADER_VALUE);
  if (method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const requestId =
    typeof res.locals.requestId === 'string'
      ? res.locals.requestId
      : resolveRequestId(undefined);
  const problem = buildProblem(405, req.originalUrl ?? req.url, requestId);
  res
    .status(405)
    .setHeader('Cache-Control', 'no-store')
    .setHeader('Content-Type', PROBLEM_CONTENT_TYPE)
    .send(JSON.stringify(problem));
}

/**
 * Node emits `connect` instead of `request` and destroys the socket when there
 * is no listener, so CONNECT never reaches Express. Answers a raw 405 problem.
 */
export function handleConnect(
  req: IncomingMessage,
  socket: Duplex,
  _head: Buffer,
): void {
  const requestId = resolveRequestId(req.headers['x-request-id']);
  const payload = JSON.stringify(buildProblem(405, req.url ?? '', requestId));
  socket.on('error', () => socket.destroy());
  socket.end(
    [
      'HTTP/1.1 405 Method Not Allowed',
      `Allow: ${ALLOW_HEADER_VALUE}`,
      `Content-Type: ${PROBLEM_CONTENT_TYPE}`,
      'Cache-Control: no-store',
      `Content-Length: ${Buffer.byteLength(payload)}`,
      `${REQUEST_ID_HEADER}: ${requestId}`,
      'X-Content-Type-Options: nosniff',
      'Connection: close',
      '',
      payload,
    ].join('\r\n'),
  );
}

/** Single registration point used by configure-app.ts. */
export function registerReadOnlyMethods(app: INestApplication): void {
  app.use(readOnlyMethodsMiddleware);
  (app.getHttpServer() as Server).on('connect', handleConnect);
}
