import { SpanStatusCode, trace } from '@opentelemetry/api';
import { expectValid } from '../../testing/contract';
import { toCareerV1 } from './career.mapper';
import { CareerEntry } from './career-entry.entity';
import type { ICareerEntryRepository } from './career-entry.repository';
import { GetCareerUseCase } from './get-career.usecase';

const WORK = new CareerEntry(
  'role-senior',
  'WORK',
  'Dev',
  'Org',
  'Itu',
  'Dez 2022 - Atualmente',
  '2022-12',
  null,
  'desc',
  ['a', 'b'],
  1,
);
const EDU = new CareerEntry(
  'edu-eng',
  'EDUCATION',
  'Bach',
  'Uni',
  'Itu',
  '2022 - 2025',
  '2022-01',
  '2025-12',
  'desc',
  [],
  2,
);

function setupSpan() {
  const span = {
    setAttribute: vi.fn(),
    setAttributes: vi.fn(),
    setStatus: vi.fn(),
    recordException: vi.fn(),
    end: vi.fn(),
  };
  const startActiveSpan = vi.fn((_n: string, _o: unknown, fn: never) =>
    (fn as (s: unknown) => unknown)(span),
  );
  vi.spyOn(trace, 'getTracer').mockReturnValue({ startActiveSpan } as never);
  return { span, startActiveSpan };
}

afterEach(() => vi.restoreAllMocks());

describe('toCareerV1', () => {
  it('allowlists contract fields and keeps null endDate', () => {
    const dto = toCareerV1([
      Object.assign(WORK, { extra: 'leak' }) as CareerEntry,
    ]);

    expect(Object.keys(dto.entries[0] as object).sort()).toEqual(
      [
        'id',
        'type',
        'title',
        'organization',
        'location',
        'period',
        'startDate',
        'endDate',
        'description',
        'highlights',
        'order',
      ].sort(),
    );
    expect(dto.entries[0]?.endDate).toBeNull();
    expect(dto.entries[0]?.id).toBe('role-senior');
  });
});

describe('GetCareerUseCase', () => {
  it('maps the repository result, valid against Career, with span attributes', async () => {
    const { span, startActiveSpan } = setupSpan();
    const repo: ICareerEntryRepository = { findAll: async () => [WORK, EDU] };

    const dto = await new GetCareerUseCase(repo).execute('1');

    expectValid('Career', dto);
    expect(dto.entries.map((e) => e.order)).toEqual([1, 2]);
    expect(startActiveSpan.mock.calls[0]?.[0]).toBe('content.get career');
    expect(span.setAttributes).toHaveBeenCalledWith({
      'content.item_count': 2,
    });
    expect(span.end).toHaveBeenCalled();
  });

  it('empty collection is valid', async () => {
    setupSpan();
    const dto = await new GetCareerUseCase({ findAll: async () => [] }).execute(
      '1',
    );

    expect(dto).toEqual({ entries: [] });
    expectValid('Career', dto);
  });

  it('marks the span ERROR with error.type and no exception event', async () => {
    const { span } = setupSpan();
    const err = Object.assign(new Error('host 10.0.0.1'), {
      code: 'ECONNREFUSED',
    });
    const uc = new GetCareerUseCase({
      findAll: async () => {
        throw err;
      },
    });

    await expect(uc.execute('1')).rejects.toBe(err);

    expect(span.setAttribute).toHaveBeenCalledWith(
      'error.type',
      'ECONNREFUSED',
    );
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.recordException).not.toHaveBeenCalled();
  });
});
