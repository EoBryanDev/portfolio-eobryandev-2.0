import type { TSkillLevel, TTechIconKey } from './tech-category.entity';

/** Contract schema `TechSkill`. */
export interface ITechSkillV1Dto {
  readonly name: string;
  readonly level: TSkillLevel;
  readonly order: number;
}

/** Contract schema `TechCategory`. */
export interface ITechCategoryV1Dto {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly iconKey: TTechIconKey;
  readonly order: number;
  readonly skills: readonly ITechSkillV1Dto[];
}

/** Contract schema `TechStack`. */
export interface ITechStackV1Dto {
  readonly categories: readonly ITechCategoryV1Dto[];
}
