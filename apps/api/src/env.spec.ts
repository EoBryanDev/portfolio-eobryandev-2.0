import { parseDatabaseUrl, parseEnv } from './env';

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv({});

    expect(env.port).toBe(3001);
    expect(env.logLevel).toBe('info');
    expect(env.otelSdkDisabled).toBe(false);
    expect(env.otelServiceName).toBe('portfolio-api');
  });

  it('reads valid values', () => {
    const env = parseEnv({
      PORT: '4000',
      LOG_LEVEL: 'debug',
      OTEL_SDK_DISABLED: 'true',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4317',
    });

    expect(env.port).toBe(4000);
    expect(env.logLevel).toBe('debug');
    expect(env.otelSdkDisabled).toBe(true);
    expect(env.otelExporterOtlpEndpoint).toBe('http://collector:4317');
  });

  it.each([
    { PORT: 'abc' },
    { PORT: '0' },
    { PORT: '70000' },
    { LOG_LEVEL: 'verbose' },
    { OTEL_SDK_DISABLED: 'yes' },
    { OTEL_EXPORTER_OTLP_ENDPOINT: 'not a url' },
  ])('fails fast on %j', (source) => {
    expect(() => parseEnv(source)).toThrow('Invalid environment');
  });
});

describe('parseDatabaseUrl', () => {
  it('is required', () => {
    expect(() => parseDatabaseUrl({})).toThrow('DATABASE_URL is required');
  });

  it.each(['mysql://x', 'http://x/db', 'not a url'])('rejects %s', (value) => {
    expect(() => parseDatabaseUrl({ DATABASE_URL: value })).toThrow(
      'Invalid environment: DATABASE_URL',
    );
  });

  it('accepts postgres:// and postgresql:// and never echoes the value in errors', () => {
    expect(parseDatabaseUrl({ DATABASE_URL: 'postgres://u:p@h/d' })).toBe(
      'postgres://u:p@h/d',
    );
    expect(parseDatabaseUrl({ DATABASE_URL: 'postgresql://u:p@h/d' })).toBe(
      'postgresql://u:p@h/d',
    );
    try {
      parseDatabaseUrl({ DATABASE_URL: 'mysql://u:SECRETPW@h/d' });
    } catch (error) {
      expect((error as Error).message).not.toContain('SECRETPW');
    }
  });
});
