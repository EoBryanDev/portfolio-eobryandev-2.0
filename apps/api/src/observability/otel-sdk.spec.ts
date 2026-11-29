import { redactSpan, startOtel } from './otel-sdk';

describe('startOtel', () => {
  it('is a no-op when OTEL_SDK_DISABLED is true', () => {
    expect(
      startOtel({
        OTEL_SDK_DISABLED: 'true',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4317',
      }),
    ).toBeUndefined();
  });

  it('is a no-op when no endpoint is configured', () => {
    expect(startOtel({})).toBeUndefined();
  });

  it('fails fast on an invalid endpoint', () => {
    expect(() => startOtel({ OTEL_EXPORTER_OTLP_ENDPOINT: 'nope' })).toThrow(
      'Invalid environment',
    );
  });
});

describe('redactSpan', () => {
  it('blanks IP, user agent and query attributes', () => {
    const setAttribute = vi.fn();
    redactSpan({ setAttribute } as never);

    const names = setAttribute.mock.calls.map(([name]) => name);
    expect(names).toEqual(
      expect.arrayContaining([
        'http.user_agent',
        'user_agent.original',
        'client.address',
        'url.query',
      ]),
    );
    for (const [, value] of setAttribute.mock.calls) expect(value).toBe('');
  });
});
