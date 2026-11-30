import type { ITechStackV1 } from '@portfolio/api-types';

/** Same data as the production seed (apps/api/src/database/seed/data/production/tech-*.ts). */
export const BUILT_IN_TECH_STACK = {
  categories: [
    {
      id: 'fullstack',
      title: 'Fullstack',
      description:
        'Aplicações web de alta performance, interfaces responsivas e desenvolvimento de APIs escaláveis.',
      iconKey: 'LAYERS',
      order: 1,
      skills: [
        { name: 'Node.js / Express', level: 'ADVANCED', order: 1 },
        { name: 'React.js / Next.js', level: 'ADVANCED', order: 2 },
        { name: 'TypeScript / JavaScript', level: 'ADVANCED', order: 3 },
        { name: 'PL/SQL & PostgreSQL', level: 'ADVANCED', order: 4 },
        { name: 'MongoDB / Redis', level: 'INTERMEDIATE', order: 5 },
        { name: 'Tailwind CSS', level: 'ADVANCED', order: 6 },
        { name: 'IA', level: 'INTERMEDIATE', order: 7 },
      ],
    },
    {
      id: 'devops',
      title: 'DevOps',
      description:
        'Automação de infraestrutura, pipelines de integração contínua e orquestração de deploys.',
      iconKey: 'TERMINAL',
      order: 2,
      skills: [
        { name: 'Docker / Containers', level: 'ADVANCED', order: 1 },
        { name: 'Kubernetes', level: 'INTERMEDIATE', order: 2 },
        { name: 'Ansible / Terraform', level: 'INTERMEDIATE', order: 3 },
        { name: 'Linux', level: 'INTERMEDIATE', order: 4 },
        { name: 'Git', level: 'ADVANCED', order: 5 },
        { name: 'Pipelines CI/CD', level: 'INTERMEDIATE', order: 6 },
        { name: 'Cloud Computing', level: 'BASIC', order: 7 },
      ],
    },
    {
      id: 'softskills',
      title: 'Soft Skills',
      description:
        'Comunicação técnica eficaz, resolução autônoma de problemas e metodologias ágeis.',
      iconKey: 'USERS',
      order: 3,
      skills: [
        { name: 'Inglês Profissional', level: 'INTERMEDIATE', order: 1 },
        { name: 'Comunicação Técnica', level: 'ADVANCED', order: 2 },
        { name: 'Engenharia Iterativa', level: 'ADVANCED', order: 3 },
        { name: 'Resolução de Problemas', level: 'ADVANCED', order: 4 },
        { name: 'Colaboração & Ágil', level: 'ADVANCED', order: 5 },
      ],
    },
  ],
} as const satisfies ITechStackV1;
