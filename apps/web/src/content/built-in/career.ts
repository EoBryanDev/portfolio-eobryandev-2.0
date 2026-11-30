import type { ICareerV1 } from '@portfolio/api-types';

/** Equals the production seed (career-entries.ts); flag-off content (D-218-5). */
export const BUILT_IN_CAREER = {
  entries: [
    {
      id: 'role-senior',
      type: 'WORK',
      title: 'Fullstack Developer',
      organization: 'Senior Sistemas (Senior Mega)',
      period: 'Dez 2022 - Atualmente',
      startDate: '2022-12',
      endDate: null,
      location: 'Itu, São Paulo',
      description:
        'Desenvolvimento de integrações complexas entre sistemas de terceiros e o MEGA ERP (segmentos de manufatura, empresarial, construção, etc...). Atuação em equipe de serviços de software focada no cliente, prestando suporte técnico avançado e apoiando a revitalização de sistemas legados. Apoio técnico estratégico em iniciativas de DevOps e inovação, incluindo a estruturação e automação de servidores de publicação.',
      highlights: [
        'Integrações de Sistemas',
        'MEGA ERP',
        'PLSQL',
        'DevOps & Inovação',
        'Node.js / TS',
        'Revitalização de Legados',
      ],
      order: 1,
    },

    {
      id: 'edu-eng',
      type: 'EDUCATION',
      title: 'Bacharelado em Engenharia de Software',
      organization: 'Centro Universitário Nossa Senhora do Patrocínio (CEUNSP)',
      period: '2022 - 2025',
      startDate: '2022-01',
      endDate: '2025-12',
      location: 'Itu, São Paulo',
      description:
        'Formação transdisciplinar focada no ciclo de vida completo do software. Experiência prática em arquitetura de sistemas, metodologias ágeis, segurança da informação e governança de TI. Ênfase em engenharia de qualidade, automação (DevOps) e soluções escaláveis em nuvem.',
      highlights: [
        'Arquitetura de Sistemas',
        'Engenharia de Qualidade',
        'Segurança da Informação',
        'DevOps & Nuvem',
        'Metodologias Ágeis',
        'Governança de TI',
        'PLSQL / JAVA',
      ],
      order: 2,
    },

    {
      id: 'edu-senai',
      type: 'EDUCATION',
      title: 'Técnico em Desenvolvimento Web Full Stack',
      organization: 'Escola SENAI de Informática',
      period: '2020 - 2022',
      startDate: '2020-01',
      endDate: '2022-12',
      location: 'Itu, São Paulo',
      description:
        'Formação técnica intensiva focada no desenvolvimento de ponta a ponta. Experiência prática com estruturação de interfaces responsivas, modelagem de banco de dados, construção de APIs robustas, testes de software e implantação de sistemas.',
      highlights: [
        'Desenvolvimento Front-end',
        'APIs RESTful',
        'Modelagem de Dados',
        'Testes de Software',
        'Implantação de Sistemas',
        'Java',
        'Javascript / Angular / Jasmine',
      ],
      order: 3,
    },
  ],
} satisfies ICareerV1;
