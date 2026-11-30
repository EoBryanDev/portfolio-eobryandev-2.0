import 'server-only';
import type React from 'react';
import { StorySection } from '../../components/StorySection';
import { parserFor } from '../../lib/content';
import { loadSection } from '../../lib/content/load-section';
import { getFlags } from '../../lib/flags';

/**
 * Renders nothing unless both flags are on and there is at least one passage.
 * Errors render nothing too (no fallback card, no gap).
 */
export async function StorySectionGate(): Promise<React.JSX.Element | null> {
  const flags = getFlags();
  if (!flags.storySection || !flags.contentApi) return null;

  const result = await loadSection(
    '/story-passages',
    parserFor('/story-passages'),
    { passages: [] },
  );
  if (result.status !== 'ok' || result.data.passages.length < 1) return null;

  return <StorySection passages={result.data.passages} />;
}
