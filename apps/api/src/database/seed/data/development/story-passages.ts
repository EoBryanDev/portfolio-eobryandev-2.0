import type { ISeedStoryPassageRow } from '../../types';

/**
 * Placeholders for the development and ci profiles only. The `dev-` slug prefix is how
 * the seed runner refuses them in production. Not real content.
 */
export const DEVELOPMENT_STORY_PASSAGES: readonly ISeedStoryPassageRow[] = [
  {
    slug: 'dev-passage-1',
    text: 'Texto de exemplo 1 (placeholder de desenvolvimento).',
    sort_order: 1,
  },
  {
    slug: 'dev-passage-2',
    text: 'Texto de exemplo 2 (placeholder de desenvolvimento).',
    sort_order: 2,
  },
  {
    slug: 'dev-passage-3',
    text: 'Texto de exemplo 3 (placeholder de desenvolvimento).',
    sort_order: 3,
  },
];
