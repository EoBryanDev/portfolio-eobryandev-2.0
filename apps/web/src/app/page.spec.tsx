import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ failPath: '' }));

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ connection: async () => undefined }));
vi.mock('@/components/PersonaWords', () => ({
  PersonaWords: () => <div data-testid="persona" />,
}));
vi.mock('@/components/Hero', () => ({
  Hero: () => <div data-testid="hero" />,
}));
vi.mock('@/components/TechStack', () => ({
  TechStack: () => <div data-testid="tech" />,
}));
vi.mock('@/components/CareerTimeline', () => ({
  CareerTimeline: ({ content }: { content: { status: string } }) => (
    <div data-testid="career" data-status={content.status} />
  ),
}));
vi.mock('@/components/ProjectShowcase', () => ({
  ProjectShowcase: ({ content }: { content: { status: string } }) => (
    <div data-testid="projects" data-status={content.status} />
  ),
}));
vi.mock('@/components/StorySection', () => ({ StorySection: () => null }));
vi.mock('@/lib/content/cached', () => ({
  getCachedContent: async (path: string, parse: (v: unknown) => unknown) => {
    if (path === h.failPath) throw new Error('boom');
    return { data: parse(undefined), cache: 'revalidated' };
  },
}));
vi.mock('@/lib/content', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/content')>('@/lib/content');
  return { ...actual, parserFor: () => (v: unknown) => v ?? {} };
});

import Home from './page';

async function html(): Promise<string> {
  const stream = await renderToReadableStream(await Home());
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => {
  process.env['FEATURE_CONTENT_API'] = 'true';
  process.env['FEATURE_STORY_SECTION'] = 'false';
  h.failPath = '';
});

describe('Home page', () => {
  it('renders all sections when the API answers', async () => {
    const out = await html();
    for (const id of ['hero', 'persona', 'tech', 'career', 'projects']) {
      expect(out).toContain(`data-testid="${id}"`);
    }
    expect(out).not.toContain('data-status="unavailable"');
  });

  it('one failing section leaves the others rendered', async () => {
    h.failPath = '/career';
    const out = await html();
    expect(out).toContain('data-testid="career" data-status="unavailable"');
    expect(out).toContain('data-testid="projects" data-status="ok"');
    for (const id of ['hero', 'persona', 'tech']) {
      expect(out).toContain(`data-testid="${id}"`);
    }
  });
});
