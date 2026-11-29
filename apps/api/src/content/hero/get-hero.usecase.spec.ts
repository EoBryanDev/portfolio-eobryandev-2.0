import { NotFoundException } from '@nestjs/common';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { expectValid } from '../../testing/contract';
import { EducationSummary } from './education-summary.entity';
import { GetHeroUseCase } from './get-hero.usecase';
import type { IHeroRepository } from './hero.repository';
import { HeroSnapshot } from './hero-snapshot.entity';
import { Profile } from './profile.entity';

const IMAGE = {
  url: 'https://example.com/a.webp',
  alt: 'Alt',
  width: 10,
  height: 20,
};
const NO_IMAGE = { url: null, alt: null, width: null, height: null };
const EDU = new EducationSummary(
  'edu-eng',
  'Engenharia de Software',
  'Cruzeiro do Sul',
  2025,
);

function useCase(snapshot: HeroSnapshot | Error): GetHeroUseCase {
  const repository: IHeroRepository = {
    getHeroSnapshot: async () => {
      if (snapshot instanceof Error) throw snapshot;
      return snapshot;
    },
  };
  return new GetHeroUseCase(repository);
}

function fakeTracer() {
  const span = {
    setAttribute: vi.fn(),
    setAttributes: vi.fn(),
    setStatus: vi.fn(),
    recordException: vi.fn(),
    end: vi.fn(),
  };
  const startActiveSpan = vi.fn(
    (_n: string, _o: unknown, fn: (s: typeof span) => unknown) => fn(span),
  );
  vi.spyOn(trace, 'getTracer').mockReturnValue({
    startActiveSpan,
  } as unknown as ReturnType<typeof trace.getTracer>);
  return { span, startActiveSpan };
}

describe('EducationSummary.label', () => {
  it('appends the year when present and omits it when endYear is null', () => {
    expect(EDU.label).toBe('Engenharia de Software, Cruzeiro do Sul 2025');
    expect(new EducationSummary('e', 'Curso', 'Inst', null).label).toBe(
      'Curso, Inst',
    );
  });
});

describe('GetHeroUseCase', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps profile, education and portrait, valid against Hero', async () => {
    const dto = await useCase(
      new HeroSnapshot(new Profile('main', 'Itu', 'Dev', IMAGE), EDU),
    ).execute('1');

    expect(dto).toEqual({
      location: 'Itu',
      role: 'Dev',
      education: {
        careerEntryId: 'edu-eng',
        fieldOfStudy: 'Engenharia de Software',
        institution: 'Cruzeiro do Sul',
        endYear: 2025,
        label: 'Engenharia de Software, Cruzeiro do Sul 2025',
      },
      portrait: IMAGE,
    });
    expectValid('Hero', dto);
  });

  it('returns education null and portrait null when absent, valid against Hero', async () => {
    const dto = await useCase(
      new HeroSnapshot(new Profile('main', 'Itu', 'Dev', NO_IMAGE), null),
    ).execute('1');

    expect(dto.education).toBeNull();
    expect(dto.portrait).toBeNull();
    expectValid('Hero', dto);
  });

  it('throws NotFoundException without the profile', async () => {
    await expect(
      useCase(new HeroSnapshot(null, EDU)).execute('1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('traces content.get hero with db.snapshot and the has_* flags', async () => {
    const { span, startActiveSpan } = fakeTracer();

    await useCase(
      new HeroSnapshot(new Profile('main', 'Itu', 'Dev', NO_IMAGE), EDU),
    ).execute('1');

    expect(startActiveSpan.mock.calls[0]?.[0]).toBe('content.get hero');
    expect(span.setAttributes).toHaveBeenCalledWith({
      'content.hero.has_education': true,
      'content.hero.has_portrait': false,
      'db.snapshot': true,
    });
  });

  it('marks the span ERROR with error.type when the repository fails', async () => {
    const { span } = fakeTracer();
    const error = Object.assign(new Error('host x'), { code: '57P03' });

    await expect(useCase(error).execute('1')).rejects.toBe(error);

    expect(span.setAttribute).toHaveBeenCalledWith('error.type', '57P03');
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.recordException).not.toHaveBeenCalled();
  });
});
