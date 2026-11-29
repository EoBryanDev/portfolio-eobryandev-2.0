import { Inject, Injectable } from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { KYSELY_RO } from '../../database/database.tokens';
import type { IDatabase } from '../../database/database.types';
import { CareerEntry } from './career-entry.entity';
import type { ICareerEntryRepository } from './career-entry.repository';

@Injectable()
export class KyselyCareerEntryRepository implements ICareerEntryRepository {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  async findAll(): Promise<CareerEntry[]> {
    const rows = await this.db
      .selectFrom('career-entries')
      .select([
        'slug',
        'type',
        'title',
        'organization',
        'location',
        'period_label',
        'description',
        'highlights',
        'sort_order',
        sql<string>`to_char(start_date, 'YYYY-MM')`.as('start_month'),
        sql<string | null>`to_char(end_date, 'YYYY-MM')`.as('end_month'),
      ])
      .orderBy('sort_order')
      .execute();
    return rows.map(
      (row) =>
        new CareerEntry(
          row.slug,
          row.type,
          row.title,
          row.organization,
          row.location,
          row.period_label,
          row.start_month,
          row.end_month,
          row.description,
          row.highlights,
          row.sort_order,
        ),
    );
  }
}
