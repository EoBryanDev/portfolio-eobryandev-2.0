import { Inject, Injectable } from '@nestjs/common';
import type { TApiVersion } from '../shared/content.dto';
import { withContentSpan } from '../shared/content-span';
import type { StoryPassage } from './story-passage.entity';
import {
  type IStoryPassageRepository,
  STORY_PASSAGE_REPOSITORY,
} from './story-passage.repository';
import type {
  IStoryPassagesV1Dto,
  IStoryPassageV1Dto,
} from './story-passages.dto';

/** Allowlist mapper: only contract fields leave the entity (SR-API-7). */
export function toStoryPassageV1(p: StoryPassage): IStoryPassageV1Dto {
  return { id: p.slug, text: p.text, order: p.sortOrder };
}

export function toStoryPassagesV1(
  passages: readonly StoryPassage[],
): IStoryPassagesV1Dto {
  return { passages: passages.map(toStoryPassageV1) };
}

const MAPPERS: Record<
  TApiVersion,
  (passages: readonly StoryPassage[]) => IStoryPassagesV1Dto
> = { '1': toStoryPassagesV1 };

@Injectable()
export class GetStoryPassagesUseCase {
  constructor(
    @Inject(STORY_PASSAGE_REPOSITORY)
    private readonly repository: IStoryPassageRepository,
  ) {}

  execute(version: TApiVersion): Promise<IStoryPassagesV1Dto> {
    return withContentSpan('story-passages', version, async (setAttributes) => {
      const passages = await this.repository.findAll();
      setAttributes({ 'content.item_count': passages.length });
      return MAPPERS[version](passages);
    });
  }
}
