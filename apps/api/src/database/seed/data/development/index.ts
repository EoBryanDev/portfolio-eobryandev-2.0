import type { ISeedData } from '../../types';
import { seedData as production } from '../production';

/** Production content with the profile set. */
export const seedData: ISeedData = {
  ...production,
  profile: 'development',
};
