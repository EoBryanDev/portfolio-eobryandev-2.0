import type { ISeedContext, ISeedData } from '../src/database/seed/types';

export const BASE =
  'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';

export const CTX: ISeedContext = { profile: 'ci', assetsBaseUrl: BASE };

/** Fresh deep copy per call so tests can mutate freely. */
export function makeSeedData(): ISeedData {
  return structuredClone({
    profile: 'ci',
    profiles: [
      {
        slug: 'main',
        location: 'Sao Paulo, Brasil',
        role: 'Desenvolvedor',
        image_url: `${BASE}profile/main.0123abcd.webp`,
        image_alt: 'Retrato',
        image_width: 800,
        image_height: 1000,
      },
    ],
    careerEntries: [
      {
        slug: 'job-a',
        type: 'WORK',
        title: 'Dev',
        organization: 'Acme',
        location: 'Remoto',
        period_label: '2023 - atual',
        start_date: '2023-01-01',
        end_date: null,
        description: 'Trabalho',
        highlights: ['um', 'dois'],
        is_primary: false,
        field_of_study: null,
        institution_short: null,
        sort_order: 1,
      },
      {
        slug: 'edu-eng',
        type: 'EDUCATION',
        title: 'Bacharelado',
        organization: 'Universidade',
        location: 'SP',
        period_label: '2022 - 2025',
        start_date: '2022-02-01',
        end_date: '2025-12-01',
        description: 'Curso',
        highlights: [],
        is_primary: true,
        field_of_study: 'Engenharia de Software',
        institution_short: 'Cruzeiro do Sul',
        sort_order: 2,
      },
    ],
    techCategories: [
      {
        slug: 'fullstack',
        title: 'Full Stack',
        description: 'Web',
        icon_key: 'LAYERS',
        sort_order: 1,
      },
      {
        slug: 'devops',
        title: 'DevOps',
        description: 'Infra',
        icon_key: 'TERMINAL',
        sort_order: 2,
      },
    ],
    techSkills: [
      {
        category_slug: 'fullstack',
        name: 'React',
        level: 'ADVANCED',
        sort_order: 1,
      },
      {
        category_slug: 'fullstack',
        name: 'Node',
        level: 'INTERMEDIATE',
        sort_order: 2,
      },
      {
        category_slug: 'devops',
        name: 'Docker',
        level: 'BASIC',
        sort_order: 1,
      },
    ],
    projects: [
      {
        slug: 'project-a',
        title: 'A',
        description: 'Primeiro',
        tags: ['ts'],
        github_url: 'https://github.com/x/a',
        live_url: null,
        is_featured: true,
        image_url: null,
        image_alt: null,
        image_width: null,
        image_height: null,
        sort_order: 1,
      },
      {
        slug: 'project-b',
        title: 'B',
        description: 'Segundo',
        tags: [],
        github_url: null,
        live_url: 'https://example.com/',
        is_featured: false,
        image_url: null,
        image_alt: null,
        image_width: null,
        image_height: null,
        sort_order: 2,
      },
    ],
    storyPassages: [
      { slug: 'p-one', text: 'Linha um\nlinha dois', sort_order: 1 },
      { slug: 'p-two', text: 'Texto dois', sort_order: 2 },
    ],
  } satisfies ISeedData);
}

export function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('fixture index out of range');
  return value;
}
