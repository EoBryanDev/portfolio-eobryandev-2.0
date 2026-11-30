import type { TechCategory } from './tech-category.entity';

export const TECH_CATEGORY_REPOSITORY = Symbol('TECH_CATEGORY_REPOSITORY');

export interface ITechCategoryRepository {
  /** Categories ordered by `order`, each with its skills ordered by `order`, from one snapshot. */
  findAllWithSkills(): Promise<readonly TechCategory[]>;
}
