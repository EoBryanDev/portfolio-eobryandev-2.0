'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type React from 'react';
import { useRef } from 'react';

gsap.registerPlugin(ScrollTrigger);

/** Structural content type (client files stay free of server-only modules). */
export interface IStoryPassage {
  readonly id: string;
  readonly text: string;
  readonly order: number;
}

export interface IStorySectionProps {
  readonly passages: readonly IStoryPassage[];
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function StorySection({
  passages,
}: IStorySectionProps): React.JSX.Element | null {
  const containerRef = useRef<HTMLElement>(null);
  const sorted = [...passages].sort((a, b) => a.order - b.order);
  const total = sorted.length;

  useGSAP(
    () => {
      const section = containerRef.current;
      if (!section || total === 0) return;
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        section.dataset['motion'] = 'on';
        const items = gsap.utils.toArray(
          '.story-passage',
          section,
        ) as HTMLElement[];
        const counter = section.querySelector('.story-counter-current');
        const progress = section.querySelector('.story-progress');
        const horizontal = window.matchMedia('(max-width: 639px)').matches;
        const axis = horizontal ? 'scaleX' : 'scaleY';

        gsap.set(items, { opacity: 0, y: 24 });
        if (progress) {
          gsap.set(progress, {
            [axis]: 0,
            transformOrigin: horizontal ? 'left center' : 'top center',
          });
        }

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: `+=${total * 80}%`,
            pin: true,
            scrub: 1,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              if (!counter) return;
              const i = Math.min(total - 1, Math.floor(self.progress * total));
              counter.textContent = pad(i + 1);
            },
          },
        });

        items.forEach((item, i) => {
          const at = i;
          tl.to(
            item,
            { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' },
            at,
          );
          if (i < total - 1) {
            tl.to(
              item,
              { opacity: 0.25, y: -24, duration: 0.25, ease: 'power2.in' },
              at + 0.75,
            );
          }
        });
        if (progress) {
          tl.to(progress, { [axis]: 1, duration: total }, 0);
        }

        ScrollTrigger.refresh();

        return () => {
          delete section.dataset['motion'];
        };
      });

      return () => mm.revert();
    },
    { scope: containerRef, dependencies: [total] },
  );

  if (total === 0) return null;

  return (
    <section
      ref={containerRef}
      id="story"
      aria-labelledby="story-heading"
      className="group/story relative border-t border-white/10 py-12 group-data-[motion=on]/story:py-0"
    >
      <h2 id="story-heading" className="sr-only">
        Minha história
      </h2>
      <div
        aria-hidden="true"
        className="story-progress hidden absolute left-0 top-0 h-full w-0.5 origin-top bg-primary group-data-[motion=on]/story:block max-sm:h-0.5 max-sm:w-full"
      />
      <div className="mx-auto flex max-w-3xl flex-col px-6 sm:px-8 group-data-[motion=on]/story:relative group-data-[motion=on]/story:min-h-svh group-data-[motion=on]/story:justify-center">
        <ol className="m-0 list-none p-0 group-data-[motion=on]/story:relative group-data-[motion=on]/story:min-h-[12rem]">
          {sorted.map((p) => (
            <li
              key={p.id}
              className="story-passage border-t border-white/10 py-8 text-2xl font-bold leading-tight tracking-tight text-white md:text-4xl lg:text-5xl group-data-[motion=on]/story:absolute group-data-[motion=on]/story:inset-x-0 group-data-[motion=on]/story:top-1/2 group-data-[motion=on]/story:-translate-y-1/2 group-data-[motion=on]/story:border-t-0 group-data-[motion=on]/story:py-0"
            >
              {p.text}
            </li>
          ))}
        </ol>
        <p
          aria-hidden="true"
          className="story-counter hidden font-mono text-sm text-neutral-400 group-data-[motion=on]/story:block"
        >
          <span className="story-counter-current">01</span> / {pad(total)}
        </p>
      </div>
    </section>
  );
}
