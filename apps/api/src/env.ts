export interface IEnv {
  readonly port: number;
  readonly logLevel: TLogLevel;
  readonly otelSdkDisabled: boolean;
  readonly otelServiceName: string;
  readonly otelExporterOtlpEndpoint: string | undefined;
}

export type TLogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: readonly TLogLevel[] = ['debug', 'info', 'warn', 'error'];
const DEFAULT_PORT = 3001;
const DEFAULT_SERVICE_NAME = 'portfolio-api';

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  if (!/^[0-9]{1,5}$/.test(raw)) {
    throw new Error('Invalid environment: PORT must be an integer');
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error('Invalid environment: PORT must be between 1 and 65535');
  }
  return port;
}

function parseLogLevel(raw: string | undefined): TLogLevel {
  if (raw === undefined || raw === '') return 'info';
  const level = LOG_LEVELS.find((candidate) => candidate === raw);
  if (!level) {
    throw new Error(
      `Invalid environment: LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`,
    );
  }
  return level;
}

function parseBoolean(name: string, raw: string | undefined): boolean {
  if (raw === undefined || raw === '') return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error(`Invalid environment: ${name} must be "true" or "false"`);
}

function parseUrl(name: string, raw: string | undefined): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  try {
    new URL(raw);
  } catch {
    throw new Error(`Invalid environment: ${name} must be a URL`);
  }
  return raw;
}

/** Validates the process environment once at startup; throws on any invalid value (fail fast). */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): IEnv {
  return {
    port: parsePort(source.PORT),
    logLevel: parseLogLevel(source.LOG_LEVEL),
    otelSdkDisabled: parseBoolean(
      'OTEL_SDK_DISABLED',
      source.OTEL_SDK_DISABLED,
    ),
    otelServiceName: source.OTEL_SERVICE_NAME || DEFAULT_SERVICE_NAME,
    otelExporterOtlpEndpoint: parseUrl(
      'OTEL_EXPORTER_OTLP_ENDPOINT',
      source.OTEL_EXPORTER_OTLP_ENDPOINT,
    ),
  };
}

/**
 * `DATABASE_URL` is required by the API process and the migrator (the API gets the
 * read-only credential, the migrator the owner one: two Secrets, same variable name).
 * Kept out of `parseEnv` so the OTel preload does not need it. Error messages never
 * contain the value (SR-SEC-4).
 */
export function parseDatabaseUrl(
  source: NodeJS.ProcessEnv = process.env,
): string {
  const raw = source.DATABASE_URL;
  if (raw === undefined || raw === '') {
    throw new Error('Invalid environment: DATABASE_URL is required');
  }
  if (!/^postgres(ql)?:\/\//.test(raw)) {
    throw new Error(
      'Invalid environment: DATABASE_URL must start with postgres:// or postgresql://',
    );
  }
  try {
    new URL(raw);
  } catch {
    throw new Error('Invalid environment: DATABASE_URL must be a valid URL');
  }
  return raw;
}
