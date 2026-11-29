import type { Server } from 'node:http';
import { type INestApplication, VersioningType } from '@nestjs/common';
import { baseHeadersMiddleware } from './http/base-headers.middleware';
import { ProblemFilter } from './http/problem.filter';
import { registerReadOnlyMethods } from './http/read-only-methods.middleware';
import { requestIdMiddleware } from './http/request-id.middleware';
import {
  DEFAULT_VERSION,
  VERSION_HEADER,
  versionMiddleware,
} from './http/version.middleware';
import { accessLogMiddleware } from './observability/access-log.middleware';

const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 10_000;
const KEEP_ALIVE_TIMEOUT_MS = 5_000;

/**
 * Registers every middleware, filter and server setting. Used by main.ts and by
 * the tests so they exercise the production chain.
 */
export function configureApp(app: INestApplication): void {
  const instance = app.getHttpAdapter().getInstance();
  instance.disable('x-powered-by');
  // D-230-3: no implicit weak ETag nor Express-side 304; content responses set a strong ETag.
  instance.set('etag', false);

  app.use(requestIdMiddleware);
  app.use(accessLogMiddleware);
  app.use(baseHeadersMiddleware);
  registerReadOnlyMethods(app);
  app.use(versionMiddleware);
  app.enableVersioning({
    type: VersioningType.HEADER,
    header: VERSION_HEADER,
    defaultVersion: DEFAULT_VERSION,
  });
  app.useGlobalFilters(new ProblemFilter());

  const server = app.getHttpServer() as Server;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;

  app.enableShutdownHooks();
}
