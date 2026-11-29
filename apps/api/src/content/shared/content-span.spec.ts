import { SpanStatusCode, trace } from '@opentelemetry/api';
import { withContentSpan } from './content-span';

function fakeTracer() {
  const span = {
    setAttribute: vi.fn(),
    setAttributes: vi.fn(),
    setStatus: vi.fn(),
    recordException: vi.fn(),
    end: vi.fn(),
  };
  const startActiveSpan = vi.fn(
    (_name: string, _options: unknown, fn: (s: typeof span) => unknown) =>
      fn(span),
  );
  vi.spyOn(trace, 'getTracer').mockReturnValue({
    startActiveSpan,
  } as unknown as ReturnType<typeof trace.getTracer>);
  return { span, startActiveSpan };
}

describe('withContentSpan', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the span, sets base attributes and result attributes, and ends it', async () => {
    const { span, startActiveSpan } = fakeTracer();

    const result = await withContentSpan('career', '1', async (set) => {
      set({ 'content.item_count': 3 });
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(startActiveSpan.mock.calls[0]?.[0]).toBe('content.get career');
    expect(startActiveSpan.mock.calls[0]?.[1]).toEqual({
      attributes: { 'content.resource': 'career', 'api.version': '1' },
    });
    expect(span.setAttributes).toHaveBeenCalledWith({
      'content.item_count': 3,
    });
    expect(span.end).toHaveBeenCalledOnce();
    expect(span.setStatus).not.toHaveBeenCalled();
  });

  it('marks ERROR with error.type (code, else class name), never records the exception', async () => {
    const { span } = fakeTracer();
    const withCode = Object.assign(new Error('host db.internal'), {
      code: 'ECONNREFUSED',
    });

    await expect(
      withContentSpan('hero', '1', async () => {
        throw withCode;
      }),
    ).rejects.toBe(withCode);
    await expect(
      withContentSpan('hero', '1', async () => {
        throw new TypeError('x');
      }),
    ).rejects.toThrow(TypeError);
    await expect(
      withContentSpan('hero', '1', async () => {
        throw 'plain';
      }),
    ).rejects.toBe('plain');

    expect(span.setAttribute).toHaveBeenCalledWith(
      'error.type',
      'ECONNREFUSED',
    );
    expect(span.setAttribute).toHaveBeenCalledWith('error.type', 'TypeError');
    expect(span.setAttribute).toHaveBeenCalledWith('error.type', 'Error');
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.recordException).not.toHaveBeenCalled();
    expect(span.end).toHaveBeenCalledTimes(3);
  });
});
