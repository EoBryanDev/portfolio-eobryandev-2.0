const SQLSTATE_UNAVAILABLE = /^(08|53)[0-9A-Z]{3}$/;
const SQLSTATE_SHUTDOWN = new Set(['57P01', '57P02', '57P03', '57014']);
const NODE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'EPIPE',
]);
const POOL_MESSAGE_PREFIXES = [
  'timeout exceeded when trying to connect',
  'Connection terminated',
];

function codeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * True when the error means the database cannot serve the request right now
 * (SR-API-5, D-230-4). The message is only compared by prefix and never echoed.
 * Looks one `cause`/`errors` level deep (AggregateError from happy-eyeballs connects).
 */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = codeOf(error);
  if (code !== undefined) {
    if (SQLSTATE_UNAVAILABLE.test(code)) return true;
    if (SQLSTATE_SHUTDOWN.has(code) || NODE_CODES.has(code)) return true;
  }
  const message = (error as { message?: unknown }).message;
  if (
    typeof message === 'string' &&
    POOL_MESSAGE_PREFIXES.some((prefix) => message.startsWith(prefix))
  ) {
    return true;
  }
  const nested: unknown[] = [
    (error as { cause?: unknown }).cause,
    ...(Array.isArray((error as { errors?: unknown }).errors)
      ? ((error as { errors: unknown[] }).errors ?? [])
      : []),
  ];
  return nested.some(
    (inner) =>
      typeof inner === 'object' &&
      inner !== null &&
      inner !== error &&
      isNestedUnavailable(inner),
  );
}

function isNestedUnavailable(error: object): boolean {
  const code = codeOf(error);
  if (code === undefined) return false;
  return (
    SQLSTATE_UNAVAILABLE.test(code) ||
    SQLSTATE_SHUTDOWN.has(code) ||
    NODE_CODES.has(code)
  );
}
