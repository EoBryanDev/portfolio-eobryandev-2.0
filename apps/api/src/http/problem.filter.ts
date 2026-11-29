import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { isDatabaseUnavailable } from '../database/database-errors';
import { redactSecrets, summarizeDatabaseError } from '../database/redact';
import { buildProblem, PROBLEM_CONTENT_TYPE } from './problem';
import { getRequestId } from './request-id.middleware';

const RETRY_AFTER_SECONDS = '5';

/** Single exception filter (SR-API-5): fixed problem+json, details only in the server log. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const requestId = getRequestId(res);
    const unavailable = isDatabaseUnavailable(exception);
    let status = 500;
    if (exception instanceof HttpException) status = exception.getStatus();
    else if (unavailable) status = 503;
    const problem = buildProblem(status, req.originalUrl ?? req.url, requestId);

    if (unavailable && !(exception instanceof HttpException)) {
      this.logger.warn({
        requestId,
        message: 'Database unavailable',
        error: summarizeDatabaseError(exception),
      });
    } else if (problem.status >= 500) {
      // SR-SEC-4: a raw pg stack can carry the host or connection string.
      this.logger.error(
        { requestId, message: 'Unhandled exception' },
        exception instanceof Error
          ? redactSecrets(exception.stack ?? exception.message)
          : undefined,
      );
    }

    if (res.headersSent) {
      res.end();
      return;
    }
    if (problem.status === 503)
      res.setHeader('Retry-After', RETRY_AFTER_SECONDS);
    res
      .status(problem.status)
      .setHeader('Cache-Control', 'no-store')
      .setHeader('Content-Type', PROBLEM_CONTENT_TYPE)
      .send(JSON.stringify(problem));
  }
}
