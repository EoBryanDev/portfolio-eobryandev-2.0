import { SpanStatusCode, trace } from '@opentelemetry/api';
import { expectValid } from '../../testing/contract';
import { GetStoryPassagesUseCase } from './get-story-passages.usecase';
import { StoryPassage } from './story-passage.entity';
import type { IStoryPassageRepository } from './story-passage.repository';

function repo(result: () => Promise<readonly StoryPassage[]>) {
  const r: IStoryPassageRepository = { findAll: result };
  return new GetStoryPassagesUseCase(r);
}

function stubTracer() {
  const span = {
    setAttributes: vi.fn(),
    setAttribute: vi.fn(),
    setStatus: vi.fn(),
    end: vi.fn(),
  };
  const startActiveSpan = vi.fn((_n: string, _o: unknown, fn: never) =>
    (fn as (s: unknown) => unknown)(span),
  );
  vi.spyOn(trace, 'getTracer').mockReturnValue({
    startActiveSpan,
  } as never);
  return { span, startActiveSpan };
}

describe('GetStoryPassagesUseCase', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps entities to the contract allowlist, keeping repository order', async () => {
    const dto = await repo(async () => [
      new StoryPassage('a-1', 'Um', 1),
      new StoryPassage('b-2', 'Dois', 2),
    ]).execute('1');

    expect(dto).toEqual({
      passages: [
        { id: 'a-1', text: 'Um', order: 1 },
        { id: 'b-2', text: 'Dois', order: 2 },
      ],
    });
    expectValid('StoryPassages', dto);
  });

  it('does not leak extra entity fields', async () => {
    const entity = Object.assign(new StoryPassage('a', 'x', 1), {
      createdAt: 'secret',
    });
    const dto = await repo(async () => [entity]).execute('1');

    expect(Object.keys(dto.passages[0] ?? {}).sort()).toEqual([
      'id',
      'order',
      'text',
    ]);
  });

  it('returns an empty list for an empty table and validates', async () => {
    const dto = await repo(async () => []).execute('1');

    expect(dto).toEqual({ passages: [] });
    expectValid('StoryPassages', dto);
  });

  it('records the span name and item count', async () => {
    const { span, startActiveSpan } = stubTracer();
    await repo(async () => [new StoryPassage('a', 'x', 1)]).execute('1');

    expect(startActiveSpan.mock.calls[0]?.[0]).toBe(
      'content.get story-passages',
    );
    expect(span.setAttributes).toHaveBeenCalledWith({
      'content.item_count': 1,
    });
    expect(span.end).toHaveBeenCalled();
  });

  it('marks the span as error with the error code and rethrows', async () => {
    const { span } = stubTracer();
    const err = Object.assign(new Error('host db.internal'), { code: '57P03' });

    await expect(
      repo(async () => {
        throw err;
      }).execute('1'),
    ).rejects.toBe(err);
    expect(span.setAttribute).toHaveBeenCalledWith('error.type', '57P03');
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
  });
});
