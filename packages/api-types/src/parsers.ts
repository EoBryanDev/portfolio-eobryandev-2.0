import { ContentSchemaError } from './errors';
import { SCHEMA_KEYS } from './schema-keys';
import {
  CAREER_ENTRY_TYPES,
  type ICareerEntryV1,
  type ICareerV1,
  type IEducationSummaryV1,
  type IHeroV1,
  type IImageV1,
  type IProjectsV1,
  type IProjectV1,
  type IStoryPassagesV1,
  type IStoryPassageV1,
  type ITechCategoryV1,
  type ITechSkillV1,
  type ITechStackV1,
  SKILL_LEVELS,
  TECH_ICON_KEYS,
} from './types';

export interface IParseOptions {
  /** Exact assets prefix (`ASSETS_BASE_URL`); an Image outside it is parsed as null. */
  readonly assetsBaseUrl: string;
}

type TRecord = Readonly<Record<string, unknown>>;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const YEAR_MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const HTTPS = /^https:\/\//;

function fail(schema: string, path: string, reason: string): never {
  throw new ContentSchemaError(schema, path, reason);
}

function child(path: string, key: string): string {
  return `${path}.${key}`;
}

function object(
  schema: keyof typeof SCHEMA_KEYS,
  path: string,
  value: unknown,
): TRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(schema, path, 'expected object');
  }
  const record = value as TRecord;
  const { properties, required } = SCHEMA_KEYS[schema];
  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      return fail(schema, child(path, key), 'missing required property');
    }
  }
  for (const key of Object.keys(record)) {
    if (!properties.includes(key)) {
      return fail(schema, path, 'unexpected property');
    }
  }
  return record;
}

function str(
  schema: string,
  path: string,
  value: unknown,
  pattern?: RegExp,
): string {
  if (typeof value !== 'string') return fail(schema, path, 'expected string');
  if (pattern && !pattern.test(value)) {
    return fail(schema, path, 'invalid format');
  }
  return value;
}

function nullableStr(
  schema: string,
  path: string,
  value: unknown,
  pattern?: RegExp,
): string | null {
  return value === null ? null : str(schema, path, value, pattern);
}

function order(schema: string, path: string, value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) {
    return fail(schema, path, 'expected integer >= 1');
  }
  return value as number;
}

function bool(schema: string, path: string, value: unknown): boolean {
  if (typeof value !== 'boolean') return fail(schema, path, 'expected boolean');
  return value;
}

function oneOf<T extends string>(
  schema: string,
  path: string,
  value: unknown,
  allowed: readonly T[],
): T {
  const found = allowed.find((candidate) => candidate === value);
  if (found === undefined) return fail(schema, path, 'unexpected enum value');
  return found;
}

function list<T>(
  schema: string,
  path: string,
  value: unknown,
  item: (element: unknown, elementPath: string) => T,
): readonly T[] {
  if (!Array.isArray(value)) return fail(schema, path, 'expected array');
  return value.map((element, index) => item(element, `${path}[${index}]`));
}

/** Parses an Image; a well-formed one outside the assets prefix becomes null. */
function image(
  path: string,
  value: unknown,
  options: IParseOptions,
): IImageV1 | null {
  if (value === null) return null;
  const record = object('Image', path, value);
  const url = str('Image', child(path, 'url'), record.url, HTTPS);
  const alt = str('Image', child(path, 'alt'), record.alt);
  if (alt.length < 1) return fail('Image', child(path, 'alt'), 'empty string');
  const width = order('Image', child(path, 'width'), record.width);
  const height = order('Image', child(path, 'height'), record.height);
  if (
    !HTTPS.test(options.assetsBaseUrl) ||
    !url.startsWith(options.assetsBaseUrl)
  ) {
    return null;
  }
  return { url, alt, width, height };
}

function education(path: string, value: unknown): IEducationSummaryV1 | null {
  if (value === null) return null;
  const s = 'EducationSummary';
  const record = object(s, path, value);
  const endYearPath = child(path, 'endYear');
  const endYear = record.endYear;
  if (
    endYear !== null &&
    (!Number.isInteger(endYear) ||
      (endYear as number) < 1900 ||
      (endYear as number) > 2100)
  ) {
    fail(s, endYearPath, 'expected integer 1900-2100 or null');
  }
  return {
    careerEntryId: str(
      s,
      child(path, 'careerEntryId'),
      record.careerEntryId,
      SLUG,
    ),
    fieldOfStudy: str(s, child(path, 'fieldOfStudy'), record.fieldOfStudy),
    institution: str(s, child(path, 'institution'), record.institution),
    endYear: endYear as number | null,
    label: str(s, child(path, 'label'), record.label),
  };
}

export function parseHero(input: unknown, options: IParseOptions): IHeroV1 {
  const record = object('Hero', '$', input);
  return {
    location: str('Hero', '$.location', record.location),
    role: str('Hero', '$.role', record.role),
    education: education('$.education', record.education),
    portrait: image('$.portrait', record.portrait, options),
  };
}

function techSkill(value: unknown, path: string): ITechSkillV1 {
  const s = 'TechSkill';
  const record = object(s, path, value);
  return {
    name: str(s, child(path, 'name'), record.name),
    level: oneOf(s, child(path, 'level'), record.level, SKILL_LEVELS),
    order: order(s, child(path, 'order'), record.order),
  };
}

function techCategory(value: unknown, path: string): ITechCategoryV1 {
  const s = 'TechCategory';
  const record = object(s, path, value);
  return {
    id: str(s, child(path, 'id'), record.id, SLUG),
    title: str(s, child(path, 'title'), record.title),
    description: str(s, child(path, 'description'), record.description),
    iconKey: oneOf(s, child(path, 'iconKey'), record.iconKey, TECH_ICON_KEYS),
    order: order(s, child(path, 'order'), record.order),
    skills: list(s, child(path, 'skills'), record.skills, techSkill),
  };
}

export function parseTechStack(input: unknown): ITechStackV1 {
  const record = object('TechStack', '$', input);
  return {
    categories: list(
      'TechStack',
      '$.categories',
      record.categories,
      techCategory,
    ),
  };
}

function careerEntry(value: unknown, path: string): ICareerEntryV1 {
  const s = 'CareerEntry';
  const record = object(s, path, value);
  return {
    id: str(s, child(path, 'id'), record.id, SLUG),
    type: oneOf(s, child(path, 'type'), record.type, CAREER_ENTRY_TYPES),
    title: str(s, child(path, 'title'), record.title),
    organization: str(s, child(path, 'organization'), record.organization),
    location: str(s, child(path, 'location'), record.location),
    period: str(s, child(path, 'period'), record.period),
    startDate: str(s, child(path, 'startDate'), record.startDate, YEAR_MONTH),
    endDate: nullableStr(s, child(path, 'endDate'), record.endDate, YEAR_MONTH),
    description: str(s, child(path, 'description'), record.description),
    highlights: list(s, child(path, 'highlights'), record.highlights, (e, p) =>
      str(s, p, e),
    ),
    order: order(s, child(path, 'order'), record.order),
  };
}

export function parseCareer(input: unknown): ICareerV1 {
  const record = object('Career', '$', input);
  return {
    entries: list('Career', '$.entries', record.entries, careerEntry),
  };
}

function project(
  value: unknown,
  path: string,
  options: IParseOptions,
): IProjectV1 {
  const s = 'Project';
  const record = object(s, path, value);
  return {
    id: str(s, child(path, 'id'), record.id, SLUG),
    title: str(s, child(path, 'title'), record.title),
    description: str(s, child(path, 'description'), record.description),
    tags: list(s, child(path, 'tags'), record.tags, (e, p) => str(s, p, e)),
    githubUrl: nullableStr(
      s,
      child(path, 'githubUrl'),
      record.githubUrl,
      HTTPS,
    ),
    liveUrl: nullableStr(s, child(path, 'liveUrl'), record.liveUrl, HTTPS),
    isFeatured: bool(s, child(path, 'isFeatured'), record.isFeatured),
    image: image(child(path, 'image'), record.image, options),
    order: order(s, child(path, 'order'), record.order),
  };
}

export function parseProjects(
  input: unknown,
  options: IParseOptions,
): IProjectsV1 {
  const record = object('Projects', '$', input);
  return {
    projects: list('Projects', '$.projects', record.projects, (e, p) =>
      project(e, p, options),
    ),
  };
}

function storyPassage(value: unknown, path: string): IStoryPassageV1 {
  const s = 'StoryPassage';
  const record = object(s, path, value);
  const text = str(s, child(path, 'text'), record.text);
  if (text.length < 1) return fail(s, child(path, 'text'), 'empty string');
  return {
    id: str(s, child(path, 'id'), record.id, SLUG),
    text,
    order: order(s, child(path, 'order'), record.order),
  };
}

export function parseStoryPassages(input: unknown): IStoryPassagesV1 {
  const record = object('StoryPassages', '$', input);
  return {
    passages: list(
      'StoryPassages',
      '$.passages',
      record.passages,
      storyPassage,
    ),
  };
}
