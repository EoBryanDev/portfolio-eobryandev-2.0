import type { IHeroV1 } from '@portfolio/api-types';

export const HERO_BUILT_IN = {
  location: 'Itu, São Paulo, Brasil.',
  role: 'DESENVOLVEDOR FULLSTACK',
  education: {
    careerEntryId: 'built-in-education',
    fieldOfStudy: 'Engenharia de Software',
    institution: 'Cruzeiro do Sul',
    endYear: 2025,
    label: 'Engenharia de Software, Cruzeiro do Sul 2025',
  },
  portrait: {
    url: '/hero-me.png',
    alt: 'Mauricio Bryan',
    width: 1000,
    height: 1000,
  },
} satisfies IHeroV1;
