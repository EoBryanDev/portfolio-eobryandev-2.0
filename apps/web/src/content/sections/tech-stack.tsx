import type { ITechStackV1 } from '@portfolio/api-types';
import type React from 'react';
import { TechStack } from '@/components/TechStack';
import { loadSection, parserFor } from '@/lib/content';
import { BUILT_IN_TECH_STACK } from '../built-in/tech-stack';

export async function TechStackSection(): Promise<React.JSX.Element> {
  const content = await loadSection<ITechStackV1>(
    '/tech-stack',
    parserFor('/tech-stack'),
    BUILT_IN_TECH_STACK,
  );
  return <TechStack content={content} />;
}
