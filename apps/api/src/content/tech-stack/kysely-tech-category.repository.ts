import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { KYSELY_RO } from '../../database/database.tokens';
import type { IDatabase } from '../../database/database.types';
import { TechCategory, TechSkill } from './tech-category.entity';
import type { ITechCategoryRepository } from './tech-category.repository';

/** One LEFT JOIN statement: atomic, so a skill never belongs to a category absent from the result (schema.md 10A). */
@Injectable()
export class KyselyTechCategoryRepository implements ITechCategoryRepository {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  async findAllWithSkills(): Promise<readonly TechCategory[]> {
    const rows = await this.db
      .selectFrom('tech-categories as c')
      .leftJoin('tech-skills as s', 's.category_slug', 'c.slug')
      .select([
        'c.slug as category_slug',
        'c.title as category_title',
        'c.description as category_description',
        'c.icon_key as category_icon_key',
        'c.sort_order as category_sort_order',
        's.name as skill_name',
        's.level as skill_level',
        's.sort_order as skill_sort_order',
      ])
      .orderBy('c.sort_order')
      .orderBy('s.sort_order')
      .execute();

    // Rows arrive ordered by category then skill: group in order of first appearance.
    const skillsBySlug = new Map<string, TechSkill[]>();
    const heads = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      let skills = skillsBySlug.get(row.category_slug);
      if (!skills) {
        skills = [];
        skillsBySlug.set(row.category_slug, skills);
        heads.set(row.category_slug, row);
      }
      if (
        row.skill_name !== null &&
        row.skill_level !== null &&
        row.skill_sort_order !== null
      ) {
        skills.push(
          new TechSkill(row.skill_name, row.skill_level, row.skill_sort_order),
        );
      }
    }
    const categories = [...heads].map(
      ([slug, row]) =>
        new TechCategory(
          slug,
          row.category_title,
          row.category_description,
          row.category_icon_key,
          row.category_sort_order,
          skillsBySlug.get(slug) ?? [],
        ),
    );
    return categories;
  }
}
