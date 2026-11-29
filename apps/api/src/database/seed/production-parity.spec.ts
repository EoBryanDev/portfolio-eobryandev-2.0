import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { seedData } from './data/production';

/**
 * EOB-254 / EOB-266 parity: production seed data == what the live site components render today.
 * The web constants are not exported, so the component sources are read as text and evaluated from
 * the TypeScript AST (no rendering). The test fails when either side changes.
 */
const COMPONENTS = resolve(__dirname, '../../../../web/src/components');

function source(file: string): ts.SourceFile {
  const path = resolve(COMPONENTS, file);
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

type TValue = string | boolean | TValue[] | { [key: string]: TValue };

/** Evaluates literal strings/booleans/arrays/objects. JSX becomes its tag name (the icon). */
function evaluate(node: ts.Node): TValue {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(evaluate);
  if (ts.isJsxSelfClosingElement(node)) return node.tagName.getText();
  if (ts.isObjectLiteralExpression(node)) {
    const out: { [key: string]: TValue } = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop)) throw new Error('unsupported prop');
      out[prop.name.getText()] = evaluate(prop.initializer);
    }
    return out;
  }
  throw new Error(`unsupported literal: ${ts.SyntaxKind[node.kind]}`);
}

function constArray(file: string, name: string): Record<string, TValue>[] {
  let found: TValue | undefined;
  source(file).forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const decl of node.declarationList.declarations) {
      if (decl.name.getText() === name && decl.initializer) {
        found = evaluate(decl.initializer);
      }
    }
  });
  if (!Array.isArray(found)) throw new Error(`${name} not found in ${file}`);
  return found as Record<string, TValue>[];
}

const LEVELS = {
  Avançado: 'ADVANCED',
  Intermediário: 'INTERMEDIATE',
  Básico: 'BASIC',
} as const;
const ICONS = {
  Layers: 'LAYERS',
  Terminal: 'TERMINAL',
  Users: 'USERS',
} as const;

function heroText(): string {
  return readFileSync(resolve(COMPONENTS, 'Hero.tsx'), 'utf8');
}

describe('production seed data parity with the site components', () => {
  it('career: same entries, order, titles, organizations, periods, locations, highlights', () => {
    const web = constArray('CareerTimeline.tsx', 'TIMELINE_ITEMS');
    expect(web.length).toBe(3);
    expect(
      seedData.careerEntries.map((e) => ({
        id: e.slug,
        type: e.type.toLowerCase(),
        title: e.title,
        organization: e.organization,
        period: e.period_label,
        description: e.description,
        location: e.location,
        highlights: e.highlights,
      })),
    ).toEqual(web);
    expect(seedData.careerEntries.map((e) => e.sort_order)).toEqual([1, 2, 3]);
  });

  it('tech stack: same categories, icons, skills, levels and order', () => {
    const web = constArray('TechStack.tsx', 'TECH_CATEGORIES');
    const fromWeb = web.map((c) => ({
      slug: c.id,
      title: c.title,
      description: c.description,
      icon_key: ICONS[c.icon as keyof typeof ICONS],
      skills: (c.skills as { name: string; level: string }[]).map((s) => [
        s.name,
        LEVELS[s.level as keyof typeof LEVELS],
      ]),
    }));
    const fromSeed = [...seedData.techCategories]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({
        slug: c.slug,
        title: c.title,
        description: c.description,
        icon_key: c.icon_key,
        skills: seedData.techSkills
          .filter((s) => s.category_slug === c.slug)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((s) => [s.name, s.level]),
      }));
    expect(fromSeed).toEqual(fromWeb);
    expect(seedData.techSkills).toHaveLength(19);
  });

  it('projects: same titles, tags, links (empty link = null), featured flag and order', () => {
    const web = constArray('ProjectShowcase.tsx', 'PROJECT_ITEMS');
    const fromWeb = web.map((p) => ({
      slug: p.id,
      title: p.title,
      description: p.description,
      tags: p.tags,
      github_url: p.githubUrl || null,
      live_url: p.liveUrl || null,
      is_featured: p.isFeatured === true,
      image_url: null,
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
        image_url: p.image_url,
      }));
    expect(fromSeed).toEqual(fromWeb);
  });

  it('hero: location, role, portrait alt and education label', () => {
    const hero = heroText();
    const profile = seedData.profiles[0];
    expect(seedData.profiles).toHaveLength(1);
    expect(hero).toContain(`${profile?.location}\n`);
    expect(
      /DESENVOLVEDOR\s*<br \/>\s*FULLSTACK/.test(hero) &&
        profile?.role.toUpperCase() === 'DESENVOLVEDOR FULLSTACK',
    ).toBe(true);
    expect(hero).toContain(`alt="${profile?.image_alt}"`);
    const primary = seedData.careerEntries.filter((e) => e.is_primary);
    expect(primary).toHaveLength(1);
    const year = primary[0]?.end_date?.slice(0, 4);
    expect(hero).toContain(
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
