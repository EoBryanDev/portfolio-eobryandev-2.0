import type { IProjectsV1 } from '@portfolio/api-types';

/** Equals the production seed (apps/api/src/database/seed/data/production/projects.ts). */
export const BUILT_IN_PROJECTS = {
  projects: [
    {
      id: 'project-synit',
      title: 'Synit e-commerce',
      description:
        'E-commerce multi-tenant de alto desempenho com isolamento rigoroso de Row Level Security (RLS) no Postgres e Next.js server actions. Arquitetura personalizada de balanceamento de carga para imagens no Cloudflare R2.',
      tags: [
        'Next.js',
        'TypeScript',
        'PostgreSQL',
        'Drizzle ORM',
        'Cloudflare R2',
        'Docker',
        'Ansible',
        'ArgoCD',
        'Kubernetes',
      ],
      githubUrl: null,
      liveUrl: 'https://synit-ecommerce.synit.space/',
      isFeatured: true,
      image: null,
      order: 1,
    },
    {
      id: 'project-aesthetic',
      title: 'CyberAesthetic Portfolio Engine',
      description:
        'Framework de portfólio ultra-otimizado atingindo mais de 90 no Lighthouse. Integra letreiros contínuos em loop, mecânicas customizadas de pin do GSAP e gerenciamento de estado de fundo ambiente.',
      tags: ['React', 'GSAP', 'Tailwind CSS', 'Spline 3D'],
      githubUrl: 'https://github.com/EoBryanDev/my-portfolio',
      liveUrl: 'https://example.com/',
      isFeatured: true,
      image: null,
      order: 2,
    },
    {
      id: 'project-health-check',
      title: 'Health Check System',
      description:
        'Sistema de monitoramento de status de serviços na internet. Desenvolvido com Node.js (Express) no backend utilizando PostgreSQL para persistência e Redis para casos de uso. O frontend foi construído com Next.js, TypeScript e Tailwind CSS.',
      tags: [
        'Node.js',
        'Next.js',
        'PostgreSQL',
        'Redis',
        'TypeScript',
        'Tailwind CSS',
      ],
      githubUrl: 'https://github.com/EoBryanDev/health-check-system',
      liveUrl: null,
      isFeatured: false,
      image: null,
      order: 3,
    },
    {
      id: 'project-workshop-devops',
      title: 'Workshop DevOps - Infra Control Plane',
      description:
        'Ambiente de infraestrutura e control plane para o Workshop DevOps AWS. Utiliza um Node de Controle baseado em Docker provisionado via Ansible para garantir um espaço de trabalho consistente, isolado e de alta performance.',
      tags: ['Ansible', 'Docker', 'AWS', 'Terraform', 'Kubernetes'],
      githubUrl: 'https://github.com/EoBryanDev/workshop-devops-aws',
      liveUrl: null,
      isFeatured: false,
      image: null,
      order: 4,
    },
    {
      id: 'project-nlw-agents-web',
      title: 'NLW AI Agents Web',
      description:
        'Interface web para interação com agentes inteligentes baseados em IA. Desenvolvido durante o evento NLW Agents, utilizando React, Vite e Tailwind CSS para proporcionar uma experiência de usuário responsiva e dinâmica.',
      tags: ['React', 'TypeScript', 'Vite', 'Tailwind CSS', 'AI Agents'],
      githubUrl: 'https://github.com/EoBryanDev/nlw-agents-web',
      liveUrl: null,
      isFeatured: false,
      image: null,
      order: 5,
    },
  ],
} as const satisfies IProjectsV1;
