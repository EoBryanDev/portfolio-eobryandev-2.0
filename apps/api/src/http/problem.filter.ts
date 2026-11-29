import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { buildProblem, PROBLEM_CONTENT_TYPE } from './problem';
import { getRequestId } from './request-id.middleware';

/** Single exception filter (SR-API-5): fixed problem+json, details only in the server log. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const requestId = getRequestId(res);
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const problem = buildProblem(status, req.originalUrl ?? req.url, requestId);

    if (problem.status >= 500) {
      this.logger.error(
        { requestId, message: 'Unhandled exception' },
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    if (res.headersSent) {
      res.end();
      return;
    }
    res
      .status(problem.status)
      .setHeader('Content-Type', PROBLEM_CONTENT_TYPE)
      .send(JSON.stringify(problem));
  }
}
