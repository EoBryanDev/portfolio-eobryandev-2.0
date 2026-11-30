import type { IHeroV1 } from '@portfolio/api-types';
import type React from 'react';
import { Hero } from '@/components/Hero';
import { loadSection, parserFor } from '@/lib/content';
import { HERO_BUILT_IN } from '../built-in/hero';

export async function HeroSection(): Promise<React.JSX.Element> {
  const content = await loadSection<IHeroV1>(
    '/hero',
    parserFor('/hero'),
    HERO_BUILT_IN,
  );
  return <Hero content={content} />;
}
