import type { ISeedData } from '../../types';
import { PRODUCTION_CAREER_ENTRIES } from './career-entries';
import { PRODUCTION_PROFILES } from './profiles';
import { PRODUCTION_PROJECTS } from './projects';
import { PRODUCTION_STORY_PASSAGES } from './story-passages';
import { PRODUCTION_TECH_CATEGORIES } from './tech-categories';
import { PRODUCTION_TECH_SKILLS } from './tech-skills';

/** What the live site shows today (D-221-4): 1 / 3 / 3 / 19 / 5 / 0 rows. */
export const seedData: ISeedData = {
  profile: 'production',
  profiles: PRODUCTION_PROFILES,
  careerEntries: PRODUCTION_CAREER_ENTRIES,
  techCategories: PRODUCTION_TECH_CATEGORIES,
  techSkills: PRODUCTION_TECH_SKILLS,
  projects: PRODUCTION_PROJECTS,
  storyPassages: PRODUCTION_STORY_PASSAGES,
};
