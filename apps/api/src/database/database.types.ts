import type { Generated } from 'kysely';

/** Column with a database default (now()). */
type TTimestampDefault = Generated<Date>;

export interface IKyselyMigrationTable {
  readonly name: string;
  readonly timestamp: string;
}

export interface IProfilesTable {
  slug: string;
  location: string;
  role: string;
  image_url: string | null;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

export interface ICareerEntriesTable {
  slug: string;
  type: 'WORK' | 'EDUCATION';
  title: string;
  organization: string;
  location: string;
  period_label: string;
  start_date: Date;
  end_date: Date | null;
  description: string;
  highlights: Generated<string[]>;
  is_primary: Generated<boolean>;
  field_of_study: string | null;
  institution_short: string | null;
  sort_order: number;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

export interface ITechCategoriesTable {
  slug: string;
  title: string;
  description: string;
  icon_key: 'LAYERS' | 'TERMINAL' | 'USERS';
  sort_order: number;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

export interface ITechSkillsTable {
  category_slug: string;
  name: string;
  level: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  sort_order: number;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

export interface IProjectsTable {
  slug: string;
  title: string;
  description: string;
  tags: Generated<string[]>;
  github_url: string | null;
  live_url: string | null;
  is_featured: Generated<boolean>;
  image_url: string | null;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
  sort_order: number;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

export interface IStoryPassagesTable {
  slug: string;
  text: string;
  sort_order: number;
  created_at: TTimestampDefault;
  updated_at: TTimestampDefault;
}

/** Kysely schema, kept in sync with docs/data/schema.md section 3 (table names are kebab-case). */
export interface IDatabase {
  kysely_migration: IKyselyMigrationTable;
  profiles: IProfilesTable;
  'career-entries': ICareerEntriesTable;
  'tech-categories': ITechCategoriesTable;
  'tech-skills': ITechSkillsTable;
  projects: IProjectsTable;
  'story-passages': IStoryPassagesTable;
}
