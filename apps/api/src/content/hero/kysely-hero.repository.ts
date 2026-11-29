import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TRANSACTION_RUNNER } from '../../database/database.tokens';
import type { ITransactionRunner } from '../../database/transaction-runner';
import { EducationSummary } from './education-summary.entity';
import { HERO_PROFILE_SLUG, type IHeroRepository } from './hero.repository';
import { HeroSnapshot } from './hero-snapshot.entity';
import { Profile } from './profile.entity';

@Injectable()
export class KyselyHeroRepository implements IHeroRepository {
  constructor(
    @Inject(TRANSACTION_RUNNER) private readonly runner: ITransactionRunner,
  ) {}

  getHeroSnapshot(): Promise<HeroSnapshot> {
    return this.runner.readSnapshot(async (trx) => {
      const profile = await trx
        .selectFrom('profiles')
        .select([
          'slug',
          'location',
          'role',
          'image_url',
          'image_alt',
          'image_width',
          'image_height',
        ])
        .where('slug', '=', HERO_PROFILE_SLUG)
        .executeTakeFirst();
      const education = await trx
        .selectFrom('career-entries')
        .select([
          'slug',
          'field_of_study',
          'institution_short',
          sql<number | null>`extract(year from end_date)::int`.as('end_year'),
        ])
        .where('is_primary', '=', true)
        .executeTakeFirst();

      return new HeroSnapshot(
        profile
          ? new Profile(profile.slug, profile.location, profile.role, {
              url: profile.image_url,
              alt: profile.image_alt,
              width: profile.image_width,
              height: profile.image_height,
            })
          : null,
        education?.field_of_study && education.institution_short
          ? new EducationSummary(
              education.slug,
              education.field_of_study,
              education.institution_short,
              education.end_year,
            )
          : null,
      );
    });
  }
}
