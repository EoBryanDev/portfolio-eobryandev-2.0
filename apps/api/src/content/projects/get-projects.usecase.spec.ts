import { SpanStatusCode, trace } from '@opentelemetry/api';
import { expectValid } from '../../testing/contract';
import { GetProjectsUseCase } from './get-projects.usecase';
import { Project } from './project.entity';
import type { IProjectRepository } from './project.repository';

const NO_IMAGE = { url: null, alt: null, width: null, height: null };

function project(over: Partial<Project> = {}): Project {
  return Object.assign(
    new Project(
      'project-a',
      'A',
      'Desc',
      ['x', 'y'],
      'https://github.com/a/b',
      'https://a.example/',
      true,
      NO_IMAGE,
      1,
    ),
    over,
  );
}

function useCase(findAll: IProjectRepository['findAll']): GetProjectsUseCase {
  return new GetProjectsUseCase({ findAll });
}

describe('GetProjectsUseCase', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps entities to the contract allowlist, keeping repository order', async () => {
    const dto = await useCase(async () => [
      project({ slug: 'project-b', sortOrder: 1 }),
      project({ slug: 'project-a', sortOrder: 2 }),
    ]).execute('1');

    expect(dto.projects.map((p) => p.id)).toEqual(['project-b', 'project-a']);
    expect(Object.keys(dto.projects[0] as object).sort()).toEqual(
      [
        'description',
        'githubUrl',
        'id',
        'image',
        'isFeatured',
        'liveUrl',
        'order',
        'tags',
        'title',
      ].sort(),
    );
    expectValid('Projects', dto);
  });

  it('keeps null links and null image', async () => {
    const dto = await useCase(async () => [
      project({ githubUrl: null, liveUrl: null }),
    ]).execute('1');

    expect(dto.projects[0]).toMatchObject({
      githubUrl: null,
      liveUrl: null,
      image: null,
    });
    expectValid('Projects', dto);
  });

  it('maps a complete image object', async () => {
    const dto = await useCase(async () => [
      project({
        image: {
          url: 'https://cdn.example/p.png',
          alt: 'Shot',
          width: 640,
          height: 480,
        },
      }),
    ]).execute('1');

    expect(dto.projects[0]?.image).toEqual({
      url: 'https://cdn.example/p.png',
      alt: 'Shot',
      width: 640,
      height: 480,
    });
    expectValid('Projects', dto);
  });

  it('returns an empty list', async () => {
    expect(await useCase(async () => []).execute('1')).toEqual({
      projects: [],
    });
  });

  it('opens a content span with the item count and marks errors without recording the exception', async () => {
    const span = {
      setAttributes: vi.fn(),
      setAttribute: vi.fn(),
      setStatus: vi.fn(),
      recordException: vi.fn(),
      end: vi.fn(),
    };
    const startActiveSpan = vi.fn(
      (_n: string, _o: unknown, fn: (s: typeof span) => unknown) => fn(span),
    );
    vi.spyOn(trace, 'getTracer').mockReturnValue({
      startActiveSpan,
    } as never);

    await useCase(async () => [project()]).execute('1');
    expect(startActiveSpan.mock.calls[0]?.[0]).toBe('content.get projects');
    expect(span.setAttributes).toHaveBeenCalledWith({
      'content.item_count': 1,
    });

    const failure = Object.assign(new Error('boom host'), { code: '57P03' });
    await expect(
      useCase(async () => {
        throw failure;
      }).execute('1'),
    ).rejects.toBe(failure);
    expect(span.setAttribute).toHaveBeenCalledWith('error.type', '57P03');
    expect(span.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
    });
    expect(span.recordException).not.toHaveBeenCalled();
  });
});
