import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv, { type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { ASSETS_BASE_URL, CI_FIXTURES, PRODUCTION_FIXTURES } from '../fixtures';
import {
  parseCareer,
  parseHero,
  parseProjects,
  parseStoryPassages,
  parseTechStack,
} from './parsers';
import { SCHEMA_ENUMS, SCHEMA_KEYS } from './schema-keys';

interface IOpenApiSchema {
  type?: string | string[];
  enum?: string[];
  required?: string[];
  properties?: Record<string, IOpenApiSchema>;
  items?: IOpenApiSchema;
  oneOf?: IOpenApiSchema[];
  $ref?: string;
}

const document = parse(
  readFileSync(resolve(__dirname, '../../../docs/api/openapi.yaml'), 'utf8'),
) as { components: { schemas: Record<string, IOpenApiSchema> } };
const schemas = document.components.schemas;

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: 'openapi', ...document }, 'openapi');

function validator(name: string): ValidateFunction {
  const validate = ajv.getSchema(`openapi#/components/schemas/${name}`);
  if (!validate) throw new Error(`Schema ${name} not found`);
  return validate;
}

const ROOTS = ['Hero', 'TechStack', 'Career', 'Projects', 'StoryPassages'];

function refName(node: IOpenApiSchema): string | undefined {
  return node.$ref?.replace('#/components/schemas/', '');
}

function isNullable(node: IOpenApiSchema): boolean {
  if (Array.isArray(node.type)) return node.type.includes('null');
  if (node.type === 'null') return true;
  return (node.oneOf ?? []).some(isNullable);
}

function referenced(node: IOpenApiSchema, into: Set<string>): void {
  const name = refName(node);
  if (name) into.add(name);
  for (const property of Object.values(node.properties ?? {})) {
    referenced(property, into);
  }
  if (node.items) referenced(node.items, into);
  for (const option of node.oneOf ?? []) referenced(option, into);
}

function reachable(): Set<string> {
  const seen = new Set<string>(ROOTS);
  const queue = [...ROOTS];
  while (queue.length > 0) {
    const name = queue.pop() as string;
    const found = new Set<string>();
    referenced(schemas[name] as IOpenApiSchema, found);
    for (const next of found) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

describe('SCHEMA_KEYS vs docs/api/openapi.yaml', () => {
  it.each(Object.entries(SCHEMA_KEYS))(
    '%s: properties, required, nullability',
    (name, keys) => {
      const schema = schemas[name] as IOpenApiSchema;
      const properties = schema.properties ?? {};
      expect([...keys.properties].sort()).toEqual(
        Object.keys(properties).sort(),
      );
      expect([...keys.required].sort()).toEqual(
        [...(schema.required ?? [])].sort(),
      );
      const nullable = Object.entries(properties)
        .filter(([, property]) => isNullable(property))
        .map(([key]) => key);
      expect([...keys.nullable].sort()).toEqual(nullable.sort());
    },
  );

  it.each(Object.entries(SCHEMA_ENUMS))('enum %s matches', (name, values) => {
    expect([...values]).toEqual((schemas[name] as IOpenApiSchema).enum);
  });

  it('covers every object schema and enum reachable from the five responses', () => {
    const objects: string[] = [];
    const enums: string[] = [];
    for (const name of reachable()) {
      const schema = schemas[name] as IOpenApiSchema;
      if (schema.properties) objects.push(name);
      if (schema.enum) enums.push(name);
    }
    expect(objects.sort()).toEqual(Object.keys(SCHEMA_KEYS).sort());
    expect(enums.sort()).toEqual(Object.keys(SCHEMA_ENUMS).sort());
  });
});

const options = { assetsBaseUrl: ASSETS_BASE_URL };
const parsers: Record<string, (input: unknown) => unknown> = {
  Hero: (input) => parseHero(input, options),
  TechStack: parseTechStack,
  Career: parseCareer,
  Projects: (input) => parseProjects(input, options),
  StoryPassages: parseStoryPassages,
};
const fixtureKey: Record<string, keyof typeof CI_FIXTURES> = {
  Hero: 'hero',
  TechStack: 'techStack',
  Career: 'career',
  Projects: 'projects',
  StoryPassages: 'storyPassages',
};

type TJson = Record<string, unknown> | unknown[];

function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Every path (array of keys) that points at a plain object inside value. */
function objectPaths(
  value: unknown,
  path: (string | number)[] = [],
): (string | number)[][] {
  if (typeof value !== 'object' || value === null) return [];
  const own = Array.isArray(value) ? [] : [path];
  const nested = Object.entries(value).flatMap(([key, child]) =>
    objectPaths(child, [...path, Array.isArray(value) ? Number(key) : key]),
  );
  return [...own, ...nested];
}

function at(root: unknown, path: (string | number)[]): Record<string, unknown> {
  let node = root as TJson;
  for (const key of path)
    node = (node as Record<string | number, TJson>)[key] as TJson;
  return node as Record<string, unknown>;
}

const sets = [
  ['ci', CI_FIXTURES],
  ['production', PRODUCTION_FIXTURES],
] as const;

describe.each(Object.keys(parsers))('%s fixtures and mutations', (name) => {
  const validate = validator(name);
  const parser = parsers[name] as (input: unknown) => unknown;

  it.each(sets)(
    'accepts the %s fixture (Ajv and parser)',
    (_profile, fixtures) => {
      const fixture = fixtures[fixtureKey[name] as keyof typeof fixtures];
      expect(validate(fixture)).toBe(true);
      expect(parser(fixture)).toEqual(fixture);
    },
  );

  it('rejects, in Ajv and the parser, every missing key and every extra key', () => {
    const base = CI_FIXTURES[fixtureKey[name] as keyof typeof CI_FIXTURES];
    for (const path of objectPaths(base)) {
      for (const key of Object.keys(at(base, path))) {
        const mutated = clone(base);
        delete at(mutated, path)[key];
        expect(validate(mutated), `missing ${[...path, key].join('.')}`).toBe(
          false,
        );
        expect(() => parser(mutated)).toThrow();
      }
      const extra = clone(base);
      at(extra, path).unexpected = 1;
      expect(validate(extra), `extra at ${path.join('.')}`).toBe(false);
      expect(() => parser(extra)).toThrow();
    }
  });
});

describe('enum and URL mutations', () => {
  const cases: [string, unknown][] = [
    [
      'TechStack',
      mutate(CI_FIXTURES.techStack, ['categories', 0, 'iconKey'], 'ROCKET'),
    ],
    [
      'TechStack',
      mutate(
        CI_FIXTURES.techStack,
        ['categories', 0, 'skills', 0, 'level'],
        'EXPERT',
      ),
    ],
    ['Career', mutate(CI_FIXTURES.career, ['entries', 0, 'type'], 'VOLUNTEER')],
    [
      'Hero',
      mutate(
        CI_FIXTURES.hero,
        ['portrait', 'url'],
        'http://example.com/a.webp',
      ),
    ],
    [
      'Projects',
      mutate(
        CI_FIXTURES.projects,
        ['projects', 0, 'githubUrl'],
        'http://github.com/x',
      ),
    ],
    [
      'Projects',
      mutate(
        CI_FIXTURES.projects,
        ['projects', 0, 'image', 'url'],
        'http://example.com/a.webp',
      ),
    ],
  ];

  function mutate(
    base: unknown,
    path: (string | number)[],
    value: unknown,
  ): unknown {
    const copy = clone(base);
    const parent = at(copy, path.slice(0, -1));
    parent[String(path[path.length - 1])] = value;
    return copy;
  }

  it.each(cases)(
    '%s mutation is rejected by Ajv and the parser',
    (name, mutated) => {
      expect(validator(name)(mutated)).toBe(false);
      expect(() =>
        (parsers[name] as (input: unknown) => unknown)(mutated),
      ).toThrow();
    },
  );
});
