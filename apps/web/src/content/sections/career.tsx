import type React from 'react';
import { CareerTimeline } from '../../components/CareerTimeline';
import { parserFor } from '../../lib/content';
import { loadSection } from '../../lib/content/load-section';
import { BUILT_IN_CAREER } from '../built-in/career';

export async function CareerSection(): Promise<React.JSX.Element> {
  const content = await loadSection(
    '/career',
    parserFor('/career'),
    BUILT_IN_CAREER,
  );
  return <CareerTimeline content={content} />;
}
