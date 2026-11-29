/**
 * Seed data contract (EOB-254). The DBA's data files conform to these types:
 * `src/database/seed/data/<profile>/index.ts` must `export const seedData: ISeedData`
 * (one file per table inside the folder, re-exported by the index). Column names are the
 * database column names (snake_case); dates are ISO `YYYY-MM-01` strings; `''` is not allowed
 * for nullable fields (use `null`). Image URLs are built from `ASSETS_BASE_URL`.
 */
export type TSeedProfile = 'production' | 'development' | 'ci';

export const SEED_PROFILES: readonly TSeedProfile[] = [
  'production',
  'development',
  'ci',
];

export interface ISeedImage {
  image_url: string | null;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
}

export interface ISeedProfileRow extends ISeedImage {
  slug: string;
  location: string;
  role: string;
}

export interface ISeedCareerEntryRow {
  slug: string;
  type: 'WORK' | 'EDUCATION';
  title: string;
  organization: string;
  location: string;
  period_label: string;
  start_date: string;
  end_date: string | null;
  description: string;
  highlights: string[];
  is_primary: boolean;
  field_of_study: string | null;
  institution_short: string | null;
  sort_order: number;
}

export interface ISeedTechCategoryRow {
  slug: string;
  title: string;
  description: string;
  icon_key: 'LAYERS' | 'TERMINAL' | 'USERS';
  sort_order: number;
}

export interface ISeedTechSkillRow {
  category_slug: string;
  name: string;
  level: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  sort_order: number;
}

export interface ISeedProjectRow extends ISeedImage {
  slug: string;
  title: string;
  description: string;
  tags: string[];
  github_url: string | null;
  live_url: string | null;
  is_featured: boolean;
  sort_order: number;
}

export interface ISeedStoryPassageRow {
  slug: string;
  text: string;
  sort_order: number;
}

export interface ISeedData {
  readonly profile: TSeedProfile;
  readonly profiles: readonly ISeedProfileRow[];
  readonly careerEntries: readonly ISeedCareerEntryRow[];
  readonly techCategories: readonly ISeedTechCategoryRow[];
  readonly techSkills: readonly ISeedTechSkillRow[];
  readonly projects: readonly ISeedProjectRow[];
  readonly storyPassages: readonly ISeedStoryPassageRow[];
}

export interface ISeedContext {
  readonly profile: TSeedProfile;
  /** Validated `ASSETS_BASE_URL` (D-221-6). */
  readonly assetsBaseUrl: string;
}

/** `table/key/field: rule`. Never carries the rejected value. */
export interface IViolation {
  readonly table: string;
  readonly key: string;
  readonly field: string;
  readonly rule: string;
}

export interface ITableCounts {
  readonly table: string;
  readonly inserted: number;
  readonly updated: number;
  readonly deleted: number;
}
