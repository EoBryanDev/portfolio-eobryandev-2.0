import { parseEnv } from './env';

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
