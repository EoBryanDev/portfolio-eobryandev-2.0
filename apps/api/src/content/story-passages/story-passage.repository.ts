import type { StoryPassage } from './story-passage.entity';

export const STORY_PASSAGE_REPOSITORY = Symbol('STORY_PASSAGE_REPOSITORY');

export interface IStoryPassageRepository {
  /** All passages ordered by `sort_order`; an empty table yields `[]`. */
  findAll(): Promise<readonly StoryPassage[]>;
}
