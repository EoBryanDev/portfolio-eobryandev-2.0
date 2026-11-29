const URL_PATTERN = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi;
const KEY_VALUE_PATTERN =
  /\b(password|passwd|pwd|connectionString|connection_string)\b\s*[=:]\s*("[^"]*"|'[^']*'|\S+)/gi;
const REDACTED = '[redacted]';

/** SR-SEC-4: removes URLs (connection strings) and password/connectionString pairs from free text. */
export function redactSecrets(text: string): string {
  return text
    .replace(URL_PATTERN, REDACTED)
    .replace(KEY_VALUE_PATTERN, (_m, key: string) => `${key}=${REDACTED}`);
}

export interface IDatabaseErrorSummary {
  readonly name: string;
  readonly code: string | undefined;
  readonly message: string;
}

/**
 * Reduces any thrown value (typically a `pg` error, which can carry the connection
 * config) to name, SQLSTATE/system code and a redacted message. Never returns the
 * error object itself, so `connectionString` and `password` cannot reach a log.
 */
export function summarizeDatabaseError(error: unknown): IDatabaseErrorSummary {
  if (!(error instanceof Error)) {
    return {
      name: 'Error',
      code: undefined,
      message: 'Unknown database error',
    };
  }
  const code = (error as { code?: unknown }).code;
  return {
    name: error.name,
    code: typeof code === 'string' ? code : undefined,
    message: redactSecrets(error.message),
  };
}

/** Boot log value: host and database only (SR-SEC-4). Returns a fixed placeholder on parse failure. */
export function describeDatabaseTarget(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    return `${url.host}${url.pathname}`;
  } catch {
    return 'unparseable';
  }
}
