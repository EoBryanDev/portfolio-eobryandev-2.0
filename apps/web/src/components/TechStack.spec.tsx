import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BUILT_IN_TECH_STACK } from '@/content/built-in/tech-stack';
import { TechStack } from './TechStack';

vi.mock('./section-state', () => ({
  SectionUnavailable: () => <div role="status">indisponivel</div>,
}));

const ok = { status: 'ok', data: BUILT_IN_TECH_STACK } as const;

describe('TechStack', () => {
  it('renders technical stack categories', () => {
    render(<TechStack content={ok} />);
    expect(screen.getByText(/Fullstack/i)).toBeDefined();
    expect(screen.getByText(/DevOps/i)).toBeDefined();
    expect(screen.getByText(/Soft Skills/i)).toBeDefined();
  });

  it('renders skills for the default expanded category', () => {
    render(<TechStack content={ok} />);
    expect(screen.getByText('React.js / Next.js')).toBeDefined();
    expect(screen.getByText('TypeScript / JavaScript')).toBeDefined();
  });

  it('toggles category expansion on click', () => {
    render(<TechStack content={ok} />);
    fireEvent.click(screen.getByRole('button', { name: /Fullstack/i }));
    expect(screen.queryByText('React.js / Next.js')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /DevOps/i }));
    expect(screen.getByText('Linux')).toBeDefined();
  });

  it('built-in content has 3 categories and 19 skills', () => {
    const c = BUILT_IN_TECH_STACK.categories;
    expect(c.map((x) => x.iconKey)).toEqual(['LAYERS', 'TERMINAL', 'USERS']);
    expect(c.reduce((n, x) => n + x.skills.length, 0)).toBe(19);
  });

  it('orders categories and skills by order', () => {
    render(
      <TechStack
        content={{
          status: 'ok',
          data: {
            categories: [
              {
                id: 'fullstack',
                title: 'Segundo',
                description: 'd',
                iconKey: 'LAYERS',
                order: 2,
                skills: [],
              },
              {
                id: 'devops',
                title: 'Primeiro',
                description: 'd',
                iconKey: 'TERMINAL',
                order: 1,
                skills: [],
              },
            ],
          },
        }}
      />,
    );
    const titles = screen.getAllByRole('heading', { level: 3 });
    expect(titles.map((h) => h.textContent)).toEqual(['Primeiro', 'Segundo']);
  });

  it('orders skills inside the expanded category', () => {
    render(
      <TechStack
        content={{
          status: 'ok',
          data: {
            categories: [
              {
                id: 'fullstack',
                title: 'T',
                description: 'd',
                iconKey: 'USERS',
                order: 1,
                skills: [
                  { name: 'B', level: 'BASIC', order: 2 },
                  { name: 'A', level: 'ADVANCED', order: 1 },
                ],
              },
            ],
          },
        }}
      />,
    );
    const names = screen.getAllByText(/^[AB]$/).map((e) => e.textContent);
    expect(names).toEqual(['A', 'B']);
  });

  it('renders an expanded category with empty skills without crashing', () => {
    const { container } = render(
      <TechStack
        content={{
          status: 'ok',
          data: {
            categories: [
              {
                id: 'fullstack',
                title: 'Vazio',
                description: 'd',
                iconKey: 'LAYERS',
                order: 1,
                skills: [],
              },
            ],
          },
        }}
      />,
    );
    expect(screen.getByText('Vazio')).toBeDefined();
    expect(container.querySelectorAll('.grid > div').length).toBe(0);
  });

  it('maps skill levels to labels', () => {
    render(
      <TechStack
        content={{
          status: 'ok',
          data: {
            categories: [
              {
                id: 'fullstack',
                title: 'T',
                description: 'd',
                iconKey: 'LAYERS',
                order: 1,
                skills: [
                  { name: 'a', level: 'ADVANCED', order: 1 },
                  { name: 'b', level: 'INTERMEDIATE', order: 2 },
                  { name: 'c', level: 'BASIC', order: 3 },
                ],
              },
            ],
          },
        }}
      />,
    );
    expect(screen.getByText('Avançado')).toBeDefined();
    expect(screen.getByText('Intermediário')).toBeDefined();
    expect(screen.getByText('Básico')).toBeDefined();
  });

  it('maps icon keys to distinct icons', () => {
    const { container } = render(<TechStack content={ok} />);
    const icons = container.querySelectorAll('button svg.text-primary');
    expect(icons.length).toBe(3);
    const classes = [...icons].map((i) => i.getAttribute('class'));
    expect(classes.some((c) => c?.includes('lucide-layers'))).toBe(true);
    expect(classes.some((c) => c?.includes('lucide-terminal'))).toBe(true);
    expect(classes.some((c) => c?.includes('lucide-users'))).toBe(true);
  });

  it('shows the unavailable state under the heading', () => {
    render(<TechStack content={{ status: 'unavailable' }} />);
    expect(screen.getByRole('heading', { level: 2 })).toBeDefined();
    expect(screen.getByRole('status')).toBeDefined();
    expect(screen.queryAllByRole('heading', { level: 3 }).length).toBe(0);
  });
});
