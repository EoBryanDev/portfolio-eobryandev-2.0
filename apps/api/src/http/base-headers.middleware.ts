import type { NextFunction, Request, Response } from 'express';

/** Base response headers on every response (SR-API-8). No CORS headers, ever. */
export function baseHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
}
