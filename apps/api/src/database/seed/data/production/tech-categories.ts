import type { ISeedTechCategoryRow } from '../../types';

/** Transcribed 1:1 from apps/web/src/components/TechStack.tsx (icons Layers/Terminal/Users -> LAYERS/TERMINAL/USERS). */
export const PRODUCTION_TECH_CATEGORIES: readonly ISeedTechCategoryRow[] = [
  {
    slug: 'fullstack',
    title: 'Fullstack',
    description:
      'Aplicações web de alta performance, interfaces responsivas e desenvolvimento de APIs escaláveis.',
    icon_key: 'LAYERS',
    sort_order: 1,
  },
  {
    slug: 'devops',
    title: 'DevOps',
    description:
      'Automação de infraestrutura, pipelines de integração contínua e orquestração de deploys.',
    icon_key: 'TERMINAL',
    sort_order: 2,
  },
  {
    slug: 'softskills',
    title: 'Soft Skills',
    description:
      'Comunicação técnica eficaz, resolução autônoma de problemas e metodologias ágeis.',
    icon_key: 'USERS',
    sort_order: 3,
  },
];
