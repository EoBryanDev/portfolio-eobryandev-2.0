'use client';

import { useGSAP } from '@gsap/react';
import type { IProjectsV1 } from '@portfolio/api-types';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ExternalLink, FolderGit2 } from 'lucide-react';
import Link from 'next/link';
import type React from 'react';
import { useRef } from 'react';
import { FaGithub } from 'react-icons/fa';
import { ProjectImage } from './ProjectImage';
import { SectionUnavailable } from './section-state';

gsap.registerPlugin(ScrollTrigger);

interface IProjectShowcaseProps {
  /** Structurally a TSectionResult<IProjectsV1>; no server-only import here. */
  readonly content:
    | { readonly status: 'ok'; readonly data: IProjectsV1 }
    | { readonly status: 'unavailable' };
}

/** SR-WEB-2: only https:// links are rendered. */
function isHttps(url: string | null): url is string {
  return typeof url === 'string' && url.startsWith('https://');
}

export function ProjectShowcase({
  content,
}: IProjectShowcaseProps): React.JSX.Element {
  const projects =
    content.status === 'ok'
      ? [...content.data.projects].sort((x, y) => x.order - y.order)
      : [];
  const containerRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      gsap.fromTo(
        '.projects-header',
        { y: 30, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.6,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: '.projects-header',
            start: 'top 85%',
            toggleActions: 'play none none reverse',
          },
        },
      );

      const cards = gsap.utils.toArray<HTMLElement>('.project-card');
      cards.forEach((card) => {
        gsap.fromTo(
          card as HTMLElement,
          { y: 50, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: card,
              start: 'top 85%',
              toggleActions: 'play none none reverse',
            },
          },
        );
      });
    },
    { scope: containerRef, dependencies: [projects.length] },
  );

  return (
    <section
      ref={containerRef}
      id="projects"
      className="py-24 border-t border-white/10"
    >
      <div className="container mx-auto px-6 max-w-6xl">
        <div className="projects-header flex flex-col md:flex-row md:items-end justify-between gap-6 mb-16">
          <div>
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white mb-4">
              Projetos em Destaque
            </h2>
            <p className="text-neutral-400 max-w-xl text-base">
              Um catálogo curado de sistemas escaláveis, soluções complexas de
              engenharia de UI e arquiteturas distribuídas construídas com
              rigorosos padrões estéticos.
            </p>
          </div>
          <Link
            href="https://github.com/EoBryanDev"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline transition-all"
          >
            <FaGithub className="w-4 h-4" />
            Ver Arquivo Completo
          </Link>
        </div>

        {content.status === 'unavailable' ? (
          <SectionUnavailable />
        ) : (
          <div className="projects-grid grid grid-cols-1 md:grid-cols-2 gap-8">
            {projects.map((project) => (
              <div
                key={project.id}
                className={`project-card flex flex-col h-full rounded-2xl border border-white/10 bg-white/3 backdrop-blur-md hover:border-primary/50 hover:shadow-[0_0_24px_rgba(49,140,231,0.1)] transition-all duration-300 group overflow-hidden ${
                  project.isFeatured ? 'md:col-span-1' : ''
                }`}
              >
                <ProjectImage image={project.image} title={project.title} />

                {/* Card Content */}
                <div className="flex flex-col p-8 flex-1">
                  <div className="flex items-center justify-between gap-4 mb-6">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-primary group-hover:scale-110 transition-transform duration-300">
                      <FolderGit2 className="w-6 h-6" />
                    </div>
                    <div className="flex items-center gap-3">
                      {isHttps(project.githubUrl) && (
                        <Link
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-neutral-400 hover:text-primary transition-colors p-2 rounded-lg hover:bg-white/5"
                          aria-label={`GitHub repository for ${project.title}`}
                        >
                          <FaGithub className="w-5 h-5" />
                        </Link>
                      )}
                      {isHttps(project.liveUrl) && (
                        <Link
                          href={project.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-neutral-400 hover:text-primary transition-colors p-2 rounded-lg hover:bg-white/5"
                          aria-label={`Live demo for ${project.title}`}
                        >
                          <ExternalLink className="w-5 h-5" />
                        </Link>
                      )}
                    </div>
                  </div>

                  <h3 className="text-2xl font-bold text-white mb-3 group-hover:text-primary transition-colors line-clamp-2">
                    {project.title}
                  </h3>

                  <p className="text-sm text-neutral-400 mb-8 leading-relaxed line-clamp-4 flex-1">
                    {project.description}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-4 border-t border-white/5 mt-auto">
                    {project.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-xs px-3 py-1 rounded-md bg-white/5 text-primary font-medium border border-primary/10"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
