import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { KYSELY_RO } from '../../database/database.tokens';
import type { IDatabase } from '../../database/database.types';
import { Project } from './project.entity';
import type { IProjectRepository } from './project.repository';

@Injectable()
export class KyselyProjectRepository implements IProjectRepository {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  async findAll(): Promise<readonly Project[]> {
    const rows = await this.db
      .selectFrom('projects')
      .select([
        'slug',
        'title',
        'description',
        'tags',
        'github_url',
        'live_url',
        'is_featured',
        'image_url',
        'image_alt',
        'image_width',
        'image_height',
        'sort_order',
      ])
      .orderBy('sort_order')
      .execute();
    return rows.map(
      (r) =>
        new Project(
          r.slug,
          r.title,
          r.description,
          r.tags,
          r.github_url,
          r.live_url,
          r.is_featured,
          {
            url: r.image_url,
            alt: r.image_alt,
            width: r.image_width,
            height: r.image_height,
          },
          r.sort_order,
        ),
    );
  }
}
