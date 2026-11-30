import type { IProjectsV1 } from '@portfolio/api-types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BUILT_IN_PROJECTS } from '@/content/built-in/projects';
import { ProjectShowcase } from './ProjectShowcase';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const ok = { status: 'ok', data: BUILT_IN_PROJECTS } as const;

describe('ProjectShowcase', () => {
  it('renders section title and complete archive link', () => {
    render(<ProjectShowcase content={ok} />);
    expect(screen.getByText(/Projetos em Destaque/i)).toBeDefined();
    expect(screen.getByText(/Ver Arquivo Completo/i)).toBeDefined();
  });

  it('renders the 5 built-in projects in order', () => {
    render(<ProjectShowcase content={ok} />);
    const titles = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(titles).toEqual(BUILT_IN_PROJECTS.projects.map((p) => p.title));
    expect(titles).toHaveLength(5);
  });

  it('sorts by order', () => {
    const [a, b] = BUILT_IN_PROJECTS.projects;
    const data: IProjectsV1 = {
      projects: [
        { ...b, order: 2 },
        { ...a, order: 1 },
      ],
    };
    render(<ProjectShowcase content={{ status: 'ok', data }} />);
    const titles = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(titles).toEqual([a.title, b.title]);
  });

  it('renders technology tags', () => {
    render(<ProjectShowcase content={ok} />);
    expect(screen.getByText('Drizzle ORM')).toBeDefined();
    expect(screen.getByText('Spline 3D')).toBeDefined();
  });

  it('built-in matches the seed shape: first two featured, synit without github', () => {
    const p = BUILT_IN_PROJECTS.projects;
    expect(p.map((x) => x.isFeatured)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(p[0].githubUrl).toBeNull();
    expect(p[1].liveUrl).toBe('https://example.com/');
    expect(p.every((x) => x.image === null)).toBe(true);
  });

  it('hides the github link when null and keeps safe rel on links', () => {
    render(<ProjectShowcase content={ok} />);
    expect(
      screen.queryByLabelText('GitHub repository for Synit e-commerce'),
    ).toBeNull();
    const gh = screen.getByLabelText(
      'GitHub repository for Health Check System',
    );
    expect(gh.getAttribute('rel')).toBe('noopener noreferrer');
    const live = screen.getByLabelText('Live demo for Synit e-commerce');
    expect(live.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('does not render non-https links', () => {
    const [a] = BUILT_IN_PROJECTS.projects;
    const data: IProjectsV1 = {
      projects: [
        { ...a, githubUrl: 'http://x.test/', liveUrl: 'javascript:alert(1)' },
      ],
    };
    render(<ProjectShowcase content={{ status: 'ok', data }} />);
    expect(screen.queryByLabelText(/GitHub repository/)).toBeNull();
    expect(screen.queryByLabelText(/Live demo/)).toBeNull();
  });

  it('shows the fallback box for projects without image', () => {
    render(<ProjectShowcase content={ok} />);
    expect(screen.getAllByText('Sem imagem')).toHaveLength(5);
  });

  it('renders the unavailable state under the heading', () => {
    render(<ProjectShowcase content={{ status: 'unavailable' }} />);
    expect(screen.getByText(/Projetos em Destaque/i)).toBeDefined();
    expect(screen.getByText(/temporariamente indisponível/i)).toBeDefined();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
  });
});
