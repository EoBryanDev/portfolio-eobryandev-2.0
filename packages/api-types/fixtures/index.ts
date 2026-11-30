/** Test base (same shape as the API's seed assets prefix). */
export const ASSETS_BASE_URL =
  'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';

const portrait = {
  url: `${ASSETS_BASE_URL}profile/main.0123abcd.webp`,
  alt: 'Retrato',
  width: 800,
  height: 1000,
};

const techStack = {
  categories: [
    {
      id: 'fullstack',
      title: 'Full Stack',
      description: 'Web',
      iconKey: 'LAYERS',
      order: 1,
      skills: [
        { name: 'React', level: 'ADVANCED', order: 1 },
        { name: 'Node', level: 'INTERMEDIATE', order: 2 },
      ],
    },
    {
      id: 'devops',
      title: 'DevOps',
      description: 'Infra',
      iconKey: 'TERMINAL',
      order: 2,
      skills: [{ name: 'Docker', level: 'BASIC', order: 1 }],
    },
  ],
};

const career = {
  entries: [
    {
      id: 'job-a',
      type: 'WORK',
      title: 'Dev',
      organization: 'Acme',
      location: 'Remoto',
      period: '2023 - atual',
      startDate: '2023-01',
      endDate: null,
      description: 'Trabalho',
      highlights: ['um', 'dois'],
      order: 1,
    },
    {
      id: 'edu-eng',
      type: 'EDUCATION',
      title: 'Bacharelado',
      organization: 'Universidade',
      location: 'SP',
      period: '2022 - 2025',
      startDate: '2022-02',
      endDate: '2025-12',
      description: 'Curso',
      highlights: [],
      order: 2,
    },
  ],
};

/** `ci` seed shape: images present, passages present. */
export const CI_FIXTURES = {
  hero: {
    location: 'Sao Paulo, Brasil',
    role: 'Desenvolvedor',
    education: {
      careerEntryId: 'edu-eng',
      fieldOfStudy: 'Engenharia de Software',
      institution: 'Cruzeiro do Sul',
      endYear: 2025,
      label: 'Engenharia de Software, Cruzeiro do Sul 2025',
    },
    portrait,
  },
  techStack,
  career,
  projects: {
    projects: [
      {
        id: 'project-a',
        title: 'A',
        description: 'Primeiro',
        tags: ['ts'],
        githubUrl: 'https://github.com/x/a',
        liveUrl: null,
        isFeatured: true,
        image: {
          ...portrait,
          url: `${ASSETS_BASE_URL}projects/a.4567cdef.webp`,
        },
        order: 1,
      },
      {
        id: 'project-b',
        title: 'B',
        description: 'Segundo',
        tags: [],
        githubUrl: null,
        liveUrl: 'https://example.com/',
        isFeatured: false,
        image: null,
        order: 2,
      },
    ],
  },
  storyPassages: {
    passages: [
      { id: 'p-one', text: 'Linha um\nlinha dois', order: 1 },
      { id: 'p-two', text: 'Texto dois', order: 2 },
    ],
  },
};

/** `production` seed shape: no portrait, no project images, no passages. */
export const PRODUCTION_FIXTURES = {
  hero: { ...CI_FIXTURES.hero, portrait: null },
  techStack,
  career,
  projects: {
    projects: CI_FIXTURES.projects.projects.map((p) => ({ ...p, image: null })),
  },
  storyPassages: { passages: [] },
};
