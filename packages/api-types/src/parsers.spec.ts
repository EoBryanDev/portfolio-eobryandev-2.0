import { ASSETS_BASE_URL, CI_FIXTURES, PRODUCTION_FIXTURES } from '../fixtures';
import { ContentSchemaError } from './errors';
import {
  parseCareer,
  parseHero,
  parseProjects,
  parseStoryPassages,
  parseTechStack,
} from './parsers';

const options = { assetsBaseUrl: ASSETS_BASE_URL };
const OFF_BUCKET = 'https://evil.example.com/portfolio/a.webp';

function expectError(
  run: () => unknown,
  schema: string,
  path: string,
): ContentSchemaError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ContentSchemaError);
    const failure = error as ContentSchemaError;
    expect(failure.schema).toBe(schema);
    expect(failure.path).toBe(path);
    return failure;
  }
  throw new Error('expected parser to throw');
}

describe('parseHero', () => {
  it('accepts ci and production shapes (null education, null portrait)', () => {
    expect(parseHero(CI_FIXTURES.hero, options)).toEqual(CI_FIXTURES.hero);
    expect(parseHero(PRODUCTION_FIXTURES.hero, options).portrait).toBeNull();
    expect(
      parseHero({ ...CI_FIXTURES.hero, education: null }, options).education,
    ).toBeNull();
    const open = { ...CI_FIXTURES.hero.education, endYear: null };
    expect(
      parseHero({ ...CI_FIXTURES.hero, education: open }, options).education
        ?.endYear,
    ).toBeNull();
  });

  it('rejects extra field, missing field, wrong type, non-object', () => {
    expectError(
      () => parseHero({ ...CI_FIXTURES.hero, extra: 1 }, options),
      'Hero',
      '$',
    );
    const { role: _role, ...missing } = CI_FIXTURES.hero;
    expectError(() => parseHero(missing, options), 'Hero', '$.role');
    expectError(
      () => parseHero({ ...CI_FIXTURES.hero, location: 3 }, options),
      'Hero',
      '$.location',
    );
    expectError(() => parseHero(null, options), 'Hero', '$');
    expectError(() => parseHero([], options), 'Hero', '$');
    const badYear = { ...CI_FIXTURES.hero.education, endYear: '2025' };
    expectError(
      () => parseHero({ ...CI_FIXTURES.hero, education: badYear }, options),
      'EducationSummary',
      '$.education.endYear',
    );
  });

  it('maps an https portrait outside ASSETS_BASE_URL to null', () => {
    const hero = {
      ...CI_FIXTURES.hero,
      portrait: { ...CI_FIXTURES.hero.portrait, url: OFF_BUCKET },
    };
    expect(parseHero(hero, options).portrait).toBeNull();
  });

  it('maps every portrait to null when the base is not https', () => {
    expect(
      parseHero(CI_FIXTURES.hero, { assetsBaseUrl: '' }).portrait,
    ).toBeNull();
  });

  it('rejects an http portrait and an empty alt', () => {
    const http = { ...CI_FIXTURES.hero.portrait, url: 'http://x.test/a.webp' };
    expectError(
      () => parseHero({ ...CI_FIXTURES.hero, portrait: http }, options),
      'Image',
      '$.portrait.url',
    );
    const alt = { ...CI_FIXTURES.hero.portrait, alt: '' };
    expectError(
      () => parseHero({ ...CI_FIXTURES.hero, portrait: alt }, options),
      'Image',
      '$.portrait.alt',
    );
  });

  it('never puts values in the error', () => {
    const secret = 'S3CR3T-VALUE';
    const failure = expectError(
      () => parseHero({ ...CI_FIXTURES.hero, role: { secret } }, options),
      'Hero',
      '$.role',
    );
    expect(failure.message).not.toContain(secret);
    const extra = expectError(
      () => parseHero({ ...CI_FIXTURES.hero, [secret]: 1 }, options),
      'Hero',
      '$',
    );
    expect(extra.message).not.toContain(secret);
  });
});

describe('parseTechStack', () => {
  it('accepts a valid payload and an empty list', () => {
    expect(parseTechStack(CI_FIXTURES.techStack)).toEqual(
      CI_FIXTURES.techStack,
    );
    expect(parseTechStack({ categories: [] }).categories).toEqual([]);
  });

  it('rejects extra, missing, wrong type and bad enums with a path', () => {
    expectError(
      () => parseTechStack({ ...CI_FIXTURES.techStack, x: 1 }),
      'TechStack',
      '$',
    );
    expectError(() => parseTechStack({}), 'TechStack', '$.categories');
    expectError(
      () => parseTechStack({ categories: 'no' }),
      'TechStack',
      '$.categories',
    );
    const category = CI_FIXTURES.techStack.categories[0];
    expectError(
      () =>
        parseTechStack({ categories: [{ ...category, iconKey: 'ROCKET' }] }),
      'TechCategory',
      '$.categories[0].iconKey',
    );
    const skill = { name: 'x', level: 'EXPERT', order: 1 };
    expectError(
      () => parseTechStack({ categories: [{ ...category, skills: [skill] }] }),
      'TechSkill',
      '$.categories[0].skills[0].level',
    );
    expectError(
      () => parseTechStack({ categories: [{ ...category, order: 0 }] }),
      'TechCategory',
      '$.categories[0].order',
    );
    expectError(
      () => parseTechStack({ categories: [{ ...category, id: 'Bad Slug' }] }),
      'TechCategory',
      '$.categories[0].id',
    );
  });
});

describe('parseCareer', () => {
  const entry = CI_FIXTURES.career.entries[0] as Record<string, unknown>;

  it('accepts a valid payload (null endDate)', () => {
    expect(parseCareer(CI_FIXTURES.career)).toEqual(CI_FIXTURES.career);
  });

  it('rejects extra, missing, wrong type, bad enum and bad dates', () => {
    expectError(
      () => parseCareer({ entries: [{ ...entry, x: 1 }] }),
      'CareerEntry',
      '$.entries[0]',
    );
    const { title: _title, ...missing } = entry;
    expectError(
      () => parseCareer({ entries: [missing] }),
      'CareerEntry',
      '$.entries[0].title',
    );
    expectError(
      () => parseCareer({ entries: [{ ...entry, highlights: [1] }] }),
      'CareerEntry',
      '$.entries[0].highlights[0]',
    );
    expectError(
      () => parseCareer({ entries: [{ ...entry, type: 'VOLUNTEER' }] }),
      'CareerEntry',
      '$.entries[0].type',
    );
    expectError(
      () => parseCareer({ entries: [{ ...entry, startDate: '2023-13' }] }),
      'CareerEntry',
      '$.entries[0].startDate',
    );
    expectError(
      () => parseCareer({ entries: [{ ...entry, endDate: undefined }] }),
      'CareerEntry',
      '$.entries[0].endDate',
    );
  });
});

describe('parseProjects', () => {
  const [withImage, noImage] = CI_FIXTURES.projects.projects;

  it('accepts ci and production shapes', () => {
    expect(parseProjects(CI_FIXTURES.projects, options)).toEqual(
      CI_FIXTURES.projects,
    );
    expect(
      parseProjects(PRODUCTION_FIXTURES.projects, options).projects.every(
        (p) => p.image === null,
      ),
    ).toBe(true);
  });

  it('rejects extra, missing, wrong type and http urls', () => {
    expectError(
      () => parseProjects({ projects: [{ ...noImage, x: 1 }] }, options),
      'Project',
      '$.projects[0]',
    );
    expectError(() => parseProjects({}, options), 'Projects', '$.projects');
    expectError(
      () =>
        parseProjects(
          { projects: [{ ...noImage, isFeatured: 'yes' }] },
          options,
        ),
      'Project',
      '$.projects[0].isFeatured',
    );
    expectError(
      () =>
        parseProjects(
          { projects: [{ ...noImage, liveUrl: 'http://a.test' }] },
          options,
        ),
      'Project',
      '$.projects[0].liveUrl',
    );
    expectError(
      () =>
        parseProjects({ projects: [{ ...noImage, githubUrl: 5 }] }, options),
      'Project',
      '$.projects[0].githubUrl',
    );
  });

  it('maps an https image outside ASSETS_BASE_URL to null and keeps the project', () => {
    const outside = {
      ...withImage,
      image: { ...withImage?.image, url: OFF_BUCKET },
    };
    const parsed = parseProjects({ projects: [outside] }, options);
    expect(parsed.projects[0]?.image).toBeNull();
    expect(parsed.projects[0]?.id).toBe('project-a');
  });

  it('keeps an image inside the prefix', () => {
    expect(
      parseProjects({ projects: [withImage] }, options).projects[0]?.image,
    ).toEqual(withImage?.image);
  });
});

describe('parseStoryPassages', () => {
  const passage = CI_FIXTURES.storyPassages.passages[0];

  it('accepts ci and the empty production shape', () => {
    expect(parseStoryPassages(CI_FIXTURES.storyPassages)).toEqual(
      CI_FIXTURES.storyPassages,
    );
    expect(
      parseStoryPassages(PRODUCTION_FIXTURES.storyPassages).passages,
    ).toEqual([]);
  });

  it('rejects extra, missing, wrong type and empty text', () => {
    expectError(
      () => parseStoryPassages({ passages: [{ ...passage, x: 1 }] }),
      'StoryPassage',
      '$.passages[0]',
    );
    expectError(() => parseStoryPassages({}), 'StoryPassages', '$.passages');
    expectError(
      () => parseStoryPassages({ passages: [{ ...passage, order: '1' }] }),
      'StoryPassage',
      '$.passages[0].order',
    );
    expectError(
      () => parseStoryPassages({ passages: [{ ...passage, text: '' }] }),
      'StoryPassage',
      '$.passages[0].text',
    );
  });
});
