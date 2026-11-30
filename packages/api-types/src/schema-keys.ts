import type {
  ICareerEntryV1,
  ICareerV1,
  IEducationSummaryV1,
  IHeroV1,
  IImageV1,
  IProjectsV1,
  IProjectV1,
  IStoryPassagesV1,
  IStoryPassageV1,
  ITechCategoryV1,
  ITechSkillV1,
  ITechStackV1,
} from './types';
import { CAREER_ENTRY_TYPES, SKILL_LEVELS, TECH_ICON_KEYS } from './types';

export interface ISchemaKeys {
  readonly properties: readonly string[];
  readonly required: readonly string[];
  readonly nullable: readonly string[];
}

/** Compile-time: `keys` must list every property of T (and only properties of T). */
type TExhaustive<T, K extends readonly (keyof T)[]> = [
  Exclude<keyof T, K[number]>,
] extends [never]
  ? K
  : never;

function schema<T>() {
  return <
    const K extends readonly (keyof T & string)[],
    const N extends readonly (keyof T & string)[],
  >(
    keys: K & TExhaustive<T, K>,
    nullable: N,
  ): ISchemaKeys => ({
    properties: keys,
    // Every property of every v1 schema is required in openapi.yaml.
    required: keys,
    nullable,
  });
}

/** Property sets, required lists and nullability per object schema (drift-tested against openapi.yaml). */
export const SCHEMA_KEYS = {
  Image: schema<IImageV1>()(['url', 'alt', 'width', 'height'], []),
  EducationSummary: schema<IEducationSummaryV1>()(
    ['careerEntryId', 'fieldOfStudy', 'institution', 'endYear', 'label'],
    ['endYear'],
  ),
  Hero: schema<IHeroV1>()(
    ['location', 'role', 'education', 'portrait'],
    ['education', 'portrait'],
  ),
  TechSkill: schema<ITechSkillV1>()(['name', 'level', 'order'], []),
  TechCategory: schema<ITechCategoryV1>()(
    ['id', 'title', 'description', 'iconKey', 'order', 'skills'],
    [],
  ),
  TechStack: schema<ITechStackV1>()(['categories'], []),
  CareerEntry: schema<ICareerEntryV1>()(
    [
      'id',
      'type',
      'title',
      'organization',
      'location',
      'period',
      'startDate',
      'endDate',
      'description',
      'highlights',
      'order',
    ],
    ['endDate'],
  ),
  Career: schema<ICareerV1>()(['entries'], []),
  Project: schema<IProjectV1>()(
    [
      'id',
      'title',
      'description',
      'tags',
      'githubUrl',
      'liveUrl',
      'isFeatured',
      'image',
      'order',
    ],
    ['githubUrl', 'liveUrl', 'image'],
  ),
  Projects: schema<IProjectsV1>()(['projects'], []),
  StoryPassage: schema<IStoryPassageV1>()(['id', 'text', 'order'], []),
  StoryPassages: schema<IStoryPassagesV1>()(['passages'], []),
} as const satisfies Record<string, ISchemaKeys>;

export const SCHEMA_ENUMS = {
  SkillLevel: SKILL_LEVELS,
  TechIconKey: TECH_ICON_KEYS,
  CareerEntryType: CAREER_ENTRY_TYPES,
} as const;
