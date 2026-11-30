import 'server-only';
import type React from 'react';
import { ProjectShowcase } from '@/components/ProjectShowcase';
import { parserFor } from '@/lib/content';
import { loadSection } from '@/lib/content/load-section';
import { BUILT_IN_PROJECTS } from '../built-in/projects';

export async function ProjectsSection(): Promise<React.JSX.Element> {
  const content = await loadSection(
    '/projects',
    parserFor('/projects'),
    BUILT_IN_PROJECTS,
  );
  return <ProjectShowcase content={content} />;
}
