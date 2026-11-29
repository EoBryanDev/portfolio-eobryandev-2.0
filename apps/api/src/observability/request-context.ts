import { AsyncLocalStorage } from 'node:async_hooks';

export interface IRequestContext {
  readonly requestId: string;
  readonly traceId?: string;
  readonly spanId?: string;
}

const storage = new AsyncLocalStorage<IRequestContext>();

export function runWithRequestContext<T>(
  context: IRequestContext,
  fn: () => T,
): T {
  return storage.run(context, fn);
}

export function getRequestContext(): IRequestContext | undefined {
  return storage.getStore();
}
