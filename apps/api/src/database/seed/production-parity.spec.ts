import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { seedData } from './data/production';

/**
 * EOB-254 / EOB-266 parity: production seed data == the web built-in (flag-off) content (EOB-218).
 * The web files are read as text and evaluated from the TypeScript AST (no import, so api does not
 * depend on web). The test fails when either side changes.
 */
const BUILT_IN = resolve(__dirname, '../../../../web/src/content/built-in');
const COMPONENTS = resolve(__dirname, '../../../../web/src/components');

function source(dir: string, file: string): ts.SourceFile {
  const path = resolve(dir, file);
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

type TValue =
  | string
  | number
  | boolean
  | null
  | TValue[]
  | { [key: string]: TValue };
type TObj = { [key: string]: TValue };

/** Evaluates literal strings/numbers/booleans/null/arrays/objects, unwrapping `as const`/`satisfies`. */
function evaluate(node: ts.Node): TValue {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken
  ) {
    return -(evaluate(node.operand) as number);
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  ) {
    return evaluate(node.expression);
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(evaluate);
  if (ts.isObjectLiteralExpression(node)) {
    const out: TObj = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop)) throw new Error('unsupported prop');
      const name = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteralLike(prop.name)
          ? prop.name.text
          : prop.name.getText();
      out[name] = evaluate(prop.initializer);
    }
    return out;
  }
  throw new Error(`unsupported literal: ${ts.SyntaxKind[node.kind]}`);
}

function constObject(file: string, name: string): TObj {
  let found: TValue | undefined;
  source(BUILT_IN, file).forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const decl of node.declarationList.declarations) {
      if (decl.name.getText() === name && decl.initializer) {
        found = evaluate(decl.initializer);
      }
    }
  });
  if (found === undefined || found === null || typeof found !== 'object') {
    throw new Error(`${name} not found in ${file}`);
  }
  return found as TObj;
}

describe('production seed data parity with the web built-in content', () => {
  it('career: same entries, order, titles, organizations, periods, locations, highlights', () => {
    const web = constObject('career.ts', 'BUILT_IN_CAREER').entries as TObj[];
    expect(web.length).toBe(3);
    expect(
      [...seedData.careerEntries]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((e) => ({
          id: e.slug,
          type: e.type,
          title: e.title,
          organization: e.organization,
          period: e.period_label,
          startDate: e.start_date?.slice(0, 7) ?? null,
          endDate: e.end_date?.slice(0, 7) ?? null,
          description: e.description,
          location: e.location,
          highlights: e.highlights,
          order: e.sort_order,
        })),
    ).toEqual(
      web.map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        organization: e.organization,
        period: e.period,
        startDate: e.startDate,
        endDate: e.endDate,
        description: e.description,
        location: e.location,
        highlights: e.highlights,
        order: e.order,
      })),
    );
  });

  it('tech stack: same categories, icons, skills, levels and order', () => {
    const web = constObject('tech-stack.ts', 'BUILT_IN_TECH_STACK')
      .categories as TObj[];
    const fromWeb = web.map((c) => ({
      slug: c.id,
      title: c.title,
      description: c.description,
      icon_key: c.iconKey,
      order: c.order,
      skills: (c.skills as TObj[]).map((s) => [s.name, s.level, s.order]),
    }));
    const fromSeed = [...seedData.techCategories]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({
        slug: c.slug,
        title: c.title,
        description: c.description,
        icon_key: c.icon_key,
        order: c.sort_order,
        skills: seedData.techSkills
          .filter((s) => s.category_slug === c.slug)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((s) => [s.name, s.level, s.sort_order]),
      }));
    expect(fromSeed).toEqual(fromWeb);
    expect(seedData.techSkills).toHaveLength(19);
  });

  it('projects: same titles, tags, links, featured flag and order', () => {
    const web = constObject('projects.ts', 'BUILT_IN_PROJECTS')
      .projects as TObj[];
    const fromWeb = web.map((p) => ({
      slug: p.id,
      title: p.title,
      description: p.description,
      tags: p.tags,
      github_url: p.githubUrl,
      live_url: p.liveUrl,
      is_featured: p.isFeatured,
      image: p.image,
      order: p.order,
    }));
    const fromSeed = [...seedData.projects]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((p) => ({
        slug: p.slug,
        title: p.title,
        description: p.description,
        tags: p.tags,
        github_url: p.github_url,
        live_url: p.live_url,
        is_featured: p.is_featured,
        image: p.image_url,
        order: p.sort_order,
      }));
    expect(fromSeed).toEqual(fromWeb);
  });

  it('hero: location, role, portrait alt and education label', () => {
    const hero = constObject('hero.ts', 'HERO_BUILT_IN');
    const profile = seedData.profiles[0];
    expect(seedData.profiles).toHaveLength(1);
    expect(hero.location).toBe(profile?.location);
    expect((hero.role as string).toUpperCase()).toBe(
      profile?.role.toUpperCase(),
    );
    expect((hero.portrait as TObj).alt).toBe(profile?.image_alt);
    const primary = seedData.careerEntries.filter((e) => e.is_primary);
    expect(primary).toHaveLength(1);
    const edu = hero.education as TObj;
    const year = primary[0]?.end_date?.slice(0, 4);
    expect(edu.fieldOfStudy).toBe(primary[0]?.field_of_study);
    expect(edu.institution).toBe(primary[0]?.institution_short);
    expect(String(edu.endYear)).toBe(year);
    expect(edu.label).toBe(
      `${primary[0]?.field_of_study}, ${primary[0]?.institution_short} ${year}`,
    );
  });

  it('story: the site has no story passages yet, so production seeds none', () => {
    expect(seedData.storyPassages).toHaveLength(0);
    expect(
      readFileSync(resolve(COMPONENTS, 'PersonaWords.tsx'), 'utf8'),
    ).not.toMatch(/story-passage/i);
  });
});
