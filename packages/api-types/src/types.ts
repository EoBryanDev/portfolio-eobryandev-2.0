export const SKILL_LEVELS = ['BASIC', 'INTERMEDIATE', 'ADVANCED'] as const;
export type TSkillLevel = (typeof SKILL_LEVELS)[number];

export const TECH_ICON_KEYS = ['LAYERS', 'TERMINAL', 'USERS'] as const;
export type TTechIconKey = (typeof TECH_ICON_KEYS)[number];

export const CAREER_ENTRY_TYPES = ['WORK', 'EDUCATION'] as const;
export type TCareerEntryType = (typeof CAREER_ENTRY_TYPES)[number];

export interface IImageV1 {
  readonly url: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

export interface IEducationSummaryV1 {
  readonly careerEntryId: string;
  readonly fieldOfStudy: string;
  readonly institution: string;
  readonly endYear: number | null;
  readonly label: string;
}

export interface IHeroV1 {
  readonly location: string;
  readonly role: string;
  readonly education: IEducationSummaryV1 | null;
  readonly portrait: IImageV1 | null;
}

export interface ITechSkillV1 {
  readonly name: string;
  readonly level: TSkillLevel;
  readonly order: number;
}

export interface ITechCategoryV1 {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly iconKey: TTechIconKey;
  readonly order: number;
  readonly skills: readonly ITechSkillV1[];
}

export interface ITechStackV1 {
  readonly categories: readonly ITechCategoryV1[];
}

export interface ICareerEntryV1 {
  readonly id: string;
  readonly type: TCareerEntryType;
  readonly title: string;
  readonly organization: string;
  readonly location: string;
  readonly period: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly description: string;
  readonly highlights: readonly string[];
  readonly order: number;
}

export interface ICareerV1 {
  readonly entries: readonly ICareerEntryV1[];
}

export interface IProjectV1 {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly githubUrl: string | null;
  readonly liveUrl: string | null;
  readonly isFeatured: boolean;
  readonly image: IImageV1 | null;
  readonly order: number;
}

export interface IProjectsV1 {
  readonly projects: readonly IProjectV1[];
}

export interface IStoryPassageV1 {
  readonly id: string;
  readonly text: string;
  readonly order: number;
}

export interface IStoryPassagesV1 {
  readonly passages: readonly IStoryPassageV1[];
}
