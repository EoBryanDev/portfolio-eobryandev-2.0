// EOB-346: server-side OTel tracing. Runs once per Next server instance.
// Node runtime only: the SDK (gRPC exporter, AsyncLocalStorage) does not run on edge,
// and nothing here reaches the browser bundle (CSP unaffected).
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startOtel } = await import('./lib/observability/otel');
  startOtel();
}
