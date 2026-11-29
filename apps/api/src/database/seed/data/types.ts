/**
 * Plain row shapes of the seed data files (EOB-270/268/269/271/272). One typed const array
 * per table and profile; the seed runner (EOB-254) validates and writes them. Column names
 * are the schema.md section 3 names (snake_case) minus `created_at` / `updated_at`.
 * Dates are `YYYY-MM-DD` strings (first day of the month); `null` = no value (`''` is never stored).
 */
export interface ISeedImage {
  readonly image_url: string | null;
  readonly image_alt: string | null;
  readonly image_width: number | null;
  readonly image_height: number | null;
}

export interface ISeedProfile extends ISeedImage {
  readonly slug: string;
  readonly location: string;
  readonly role: string;
}

export interface ISeedCareerEntry {
  readonly slug: string;
  readonly type: 'WORK' | 'EDUCATION';
  readonly title: string;
  readonly organization: string;
  readonly location: string;
  readonly period_label: string;
  readonly start_date: string;
  readonly end_date: string | null;
  readonly description: string;
  readonly highlights: readonly string[];
  readonly is_primary: boolean;
  readonly field_of_study: string | null;
  readonly institution_short: string | null;
  readonly sort_order: number;
}

export interface ISeedTechCategory {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly icon_key: 'LAYERS' | 'TERMINAL' | 'USERS';
  readonly sort_order: number;
}

export interface ISeedTechSkill {
  readonly category_slug: string;
  readonly name: string;
  readonly level: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  readonly sort_order: number;
}

export interface ISeedProject extends ISeedImage {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly github_url: string | null;
  readonly live_url: string | null;
  readonly is_featured: boolean;
  readonly sort_order: number;
}

export interface ISeedStoryPassage {
  readonly slug: string;
  readonly text: string;
  readonly sort_order: number;
}

export type TSeedProfileName = 'production' | 'development' | 'ci';

/**
 * Everything one SEED_PROFILE writes. Same name and shape as `ISeedData` of the seed runner
 * (EOB-254, seed/types.ts); defined here because that file is not in this branch, so the merge is a
 * replacement of the declaration. `profile` is the SEED_PROFILE name, `profiles` the profile rows.
 */
export interface ISeedData {
  readonly profile: TSeedProfileName;
  readonly profiles: readonly ISeedProfile[];
  readonly careerEntries: readonly ISeedCareerEntry[];
  readonly techCategories: readonly ISeedTechCategory[];
  readonly techSkills: readonly ISeedTechSkill[];
  readonly projects: readonly ISeedProject[];
  readonly storyPassages: readonly ISeedStoryPassage[];
}
