'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef } from 'react';
import { ParticleBackground } from './ParticleBackground';

gsap.registerPlugin(ScrollTrigger);

const words = [
  '📚 eterno aprendiz',
  '🌧️ pluviófilo',
  '💻 amante da tecnologia',
  '✨ otimista',
];

export function PersonaWords() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Reduced motion: no pin, no animation; words stay as a static list.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const wordElements = gsap.utils.toArray(
          '.persona-word',
        ) as HTMLElement[];

        gsap.set(wordElements, { opacity: 0, y: 50 });
        gsap.set(wordElements[0], { opacity: 1, y: 0 });

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: containerRef.current,
            start: 'top top',
            end: `+=${words.length * 60}%`,
            scrub: 0.5,
            pin: true,
            snap: {
              snapTo: 'labels',
              directional: true,
              duration: { min: 0.2, max: 0.5 },
              delay: 0.05,
              ease: 'power2.inOut',
            },
          },
        });

        // One label per word, placed where that word is fully visible.
        tl.addLabel('word-0');
        for (let i = 1; i < wordElements.length; i++) {
          tl.to(wordElements[i - 1], {
            opacity: 0,
            y: -50,
            duration: 0.5,
            ease: 'power2.in',
          })
            .to(wordElements[i], {
              opacity: 1,
              y: 0,
              duration: 0.5,
              ease: 'power2.out',
            })
            .addLabel(`word-${i}`);
        }
      });

      return () => mm.revert();
    },
    { scope: containerRef },
  );

  return (
    <section
      ref={containerRef}
      className="h-screen motion-reduce:h-auto motion-reduce:min-h-screen w-full flex items-center justify-center bg-background overflow-hidden relative border-t border-b border-border/10"
    >
      <ParticleBackground />
      <ul className="relative z-10 flex flex-col items-center justify-center motion-reduce:gap-6">
        {words.map((word) => (
          <li key={word} className="persona-word absolute motion-reduce:static">
            <h2 className="text-5xl md:text-7xl lg:text-[10rem] font-black text-center uppercase tracking-tighter text-foreground px-4 leading-none motion-reduce:lg:text-7xl">
              {word}
              <span className="text-primary">.</span>
            </h2>
          </li>
        ))}
      </ul>
    </section>
  );
}
