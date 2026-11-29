import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { KYSELY_RO } from '../../database/database.tokens';
import type { IDatabase } from '../../database/database.types';
import { StoryPassage } from './story-passage.entity';
import type { IStoryPassageRepository } from './story-passage.repository';

@Injectable()
export class KyselyStoryPassageRepository implements IStoryPassageRepository {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  async findAll(): Promise<readonly StoryPassage[]> {
    const rows = await this.db
      .selectFrom('story-passages')
      .select(['slug', 'text', 'sort_order'])
      .orderBy('sort_order')
      .execute();
    return rows.map((r) => new StoryPassage(r.slug, r.text, r.sort_order));
  }
}
