import { JsonLogger, logLevelsFor } from './json-logger';
import { runWithRequestContext } from './request-context';

function capture(fn: () => void): Record<string, unknown>[] {
  const lines: string[] = [];
  const spy = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    });
  try {
    fn();
  } finally {
    spy.mockRestore();
  }
  return lines.map((line) => JSON.parse(line));
}

describe('JsonLogger', () => {
  it('writes one JSON line with level, service and message', () => {
    const logger = new JsonLogger('portfolio-api');
    const [entry] = capture(() => logger.log('hello', 'Ctx'));

    expect(entry).toMatchObject({
      level: 'log',
      service: 'portfolio-api',
      message: 'hello',
      context: 'Ctx',
    });
    expect(entry).not.toHaveProperty('pid');
    expect(entry).not.toHaveProperty('requestId');
  });

  it('adds requestId, trace_id and span_id from the request context', () => {
    const logger = new JsonLogger('portfolio-api');
    const [entry] = capture(() =>
      runWithRequestContext(
        { requestId: 'req-1', traceId: 't'.repeat(32), spanId: 's'.repeat(16) },
        () => logger.log('x'),
      ),
    );

    expect(entry).toMatchObject({
      requestId: 'req-1',
      trace_id: 't'.repeat(32),
      span_id: 's'.repeat(16),
    });
  });

  it('honors the level threshold', () => {
    const logger = new JsonLogger('portfolio-api', 'warn');
    const entries = capture(() => {
      logger.log('skip');
      logger.warn('keep');
    });

    expect(entries).toHaveLength(1);
    expect(logLevelsFor('error')).toEqual(['error', 'fatal']);
  });
});
