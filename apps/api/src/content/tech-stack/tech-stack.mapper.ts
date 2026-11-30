import type { TechCategory } from './tech-category.entity';
import type { ITechStackV1Dto } from './tech-stack.dto';

/** Allowlist mapper: only contract fields leave the entity. */
export function toTechStackV1(
  categories: readonly TechCategory[],
): ITechStackV1Dto {
  return {
    categories: categories.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      iconKey: c.iconKey,
      order: c.order,
      skills: c.skills.map((s) => ({
        name: s.name,
        level: s.level,
        order: s.order,
      })),
    })),
  };
}
