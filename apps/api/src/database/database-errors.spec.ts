import { isDatabaseUnavailable } from './database-errors';

function withCode(code: string, message = 'x'): Error {
  return Object.assign(new Error(message), { code });
}

describe('isDatabaseUnavailable', () => {
  it.each([
    '08000',
    '08006',
    '08P01',
    '53000',
    '53300',
    '57P01',
    '57P02',
    '57P03',
    '57014',
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EHOSTUNREACH',
    'EPIPE',
  ])('is true for code %s', (code) => {
    expect(isDatabaseUnavailable(withCode(code))).toBe(true);
  });

  it.each([
    'timeout exceeded when trying to connect',
    'Connection terminated unexpectedly',
    'Connection terminated due to connection timeout',
  ])('is true for the pool message "%s"', (message) => {
    expect(isDatabaseUnavailable(new Error(message))).toBe(true);
  });

  it('looks into cause and AggregateError members', () => {
    expect(
      isDatabaseUnavailable(
        new Error('wrap', { cause: withCode('ECONNREFUSED') }),
      ),
    ).toBe(true);
    expect(
      isDatabaseUnavailable(
        new AggregateError([withCode('ECONNREFUSED')], 'multi'),
      ),
    ).toBe(true);
  });

  it.each([
    '23505',
    '42P01',
    '40001',
    '22P02',
    '57000',
    'ENOENT',
    '5300',
  ])('is false for code %s', (code) => {
    expect(isDatabaseUnavailable(withCode(code))).toBe(false);
  });

  it.each([
    new Error('boom'),
    new Error('Error: Connection terminated'),
    null,
    undefined,
    'ECONNREFUSED',
    42,
    {},
    { code: 5 },
  ])('is false for unrelated value %#', (value) => {
    expect(isDatabaseUnavailable(value)).toBe(false);
  });

  it('does not loop on a self-referencing cause', () => {
    const error = new Error('x') as Error & { cause?: unknown };
    error.cause = error;
    expect(isDatabaseUnavailable(error)).toBe(false);
  });
});
