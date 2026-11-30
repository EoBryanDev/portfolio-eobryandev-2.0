import { Module } from '@nestjs/common';
import { GetStoryPassagesUseCase } from './get-story-passages.usecase';
import { KyselyStoryPassageRepository } from './kysely-story-passage.repository';
import { STORY_PASSAGE_REPOSITORY } from './story-passage.repository';
import { StoryPassagesController } from './story-passages.controller';

// No imports: the read-only database module is global (D-230-1).
@Module({
  controllers: [StoryPassagesController],
  providers: [
    GetStoryPassagesUseCase,
    {
      provide: STORY_PASSAGE_REPOSITORY,
      useClass: KyselyStoryPassageRepository,
    },
  ],
})
export class StoryPassagesModule {}
