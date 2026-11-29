import { DEVELOPMENT_STORY_PASSAGES } from '../development/story-passages';
import { seedData as production } from '../production';
import type { ISeedData } from '../../types';

/** Production content plus `dev-` story passage placeholders (the runner refuses `dev-` slugs in production). */
export const seedData: ISeedData = {
  ...production,
  profile: 'development',
  storyPassages: DEVELOPMENT_STORY_PASSAGES,
};
