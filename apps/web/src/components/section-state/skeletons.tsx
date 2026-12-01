import type React from 'react';
import { CAREER_COPY, PROJECTS_COPY, TECH_STACK_COPY } from '../section-copy';

const BLOCK = 'rounded-md bg-white/5 motion-safe:animate-pulse';
const GLASS = 'rounded-2xl border border-white/10 bg-white/3 backdrop-blur-md';

function Block({
  className,
}: {
  readonly className: string;
}): React.JSX.Element {
  return <div aria-hidden="true" className={`${BLOCK} ${className}`} />;
}

export function HeroSkeleton(): React.JSX.Element {
  return (
    <section
      aria-busy="true"
      aria-label="Carregando apresentação"
      className="relative -mt-16 flex h-svh w-full flex-col items-center justify-center overflow-hidden bg-background"
    >
      <div className="absolute left-4 top-28 z-30 flex flex-col gap-6 md:left-12 md:top-[25%]">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-neutral-500"
          />
          <Block className="h-5 w-48" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Block className="h-10 w-[8em] md:h-14" />
            <Block className="h-10 w-[8em] md:h-14" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 rounded-full bg-white/5 md:h-5 md:w-5"
            />
            <Block className="h-4 w-64" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function TechStackSkeleton(): React.JSX.Element {
  return (
    <section
      aria-busy="true"
      aria-label="Carregando stack tecnológico"
      className="mt-24 border-t border-white/10 py-24"
    >
      <div className="container mx-auto max-w-5xl px-6">
        <div className="mb-16 text-center md:text-left">
          <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white mb-4">
            {TECH_STACK_COPY.title}
          </h2>
          <p className="text-neutral-400 max-w-2xl text-base">
            {TECH_STACK_COPY.intro}
          </p>
        </div>
        <div className="flex flex-col gap-6">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`${GLASS} flex items-center gap-6 px-8 py-6`}
            >
              <Block className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="flex flex-col gap-2">
                <Block className="h-6 w-32" />
                <Block className="h-4 w-48" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CareerSkeleton(): React.JSX.Element {
  return (
    <section
      aria-busy="true"
      aria-label="Carregando carreira"
      className="border-t border-white/10 py-24"
    >
      <div className="container mx-auto max-w-5xl px-6">
        <div className="mb-20 text-center">
          <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white mb-4">
            {CAREER_COPY.title}
          </h2>
          <p className="text-neutral-400 max-w-2xl mx-auto text-base">
            {CAREER_COPY.intro}
          </p>
        </div>
        <div className="relative">
          <div className="absolute bottom-0 left-6 top-0 w-0.5 -translate-x-1/2 bg-white/10 md:left-1/2" />
          <div className="flex flex-col gap-12">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`relative flex flex-col items-start md:flex-row md:items-center ${
                  i % 2 === 0 ? '' : 'md:flex-row-reverse'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="absolute left-6 top-6 z-10 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary/40 bg-background md:left-1/2 md:top-1/2"
                />
                <div className="hidden md:block md:w-1/2" />
                <div className="w-full pl-16 md:w-1/2 md:px-8 md:pl-0">
                  <div
                    aria-hidden="true"
                    className={`${GLASS} h-40 motion-safe:animate-pulse`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ProjectsSkeleton(): React.JSX.Element {
  return (
    <section
      aria-busy="true"
      aria-label="Carregando projetos"
      className="border-t border-white/10 py-24"
    >
      <div className="container mx-auto max-w-6xl px-6">
        <div className="mb-16">
          <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white mb-4">
            {PROJECTS_COPY.title}
          </h2>
          <p className="text-neutral-400 max-w-xl text-base">
            {PROJECTS_COPY.intro}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`${GLASS} flex h-full flex-col overflow-hidden`}
            >
              <div
                aria-hidden="true"
                className="aspect-video w-full border-b border-white/5 bg-linear-to-br from-white/5 to-transparent motion-safe:animate-pulse"
              />
              <div className="flex flex-1 flex-col gap-3 p-8">
                <Block className="mb-3 h-12 w-12 rounded-xl" />
                <Block className="h-7 w-3/4" />
                <Block className="h-4 w-full" />
                <Block className="h-4 w-full" />
                <Block className="h-4 w-2/3" />
                <div className="mt-4 flex flex-wrap gap-2 border-t border-white/5 pt-4">
                  {[0, 1, 2].map((t) => (
                    <Block key={t} className="h-6 w-16" />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
