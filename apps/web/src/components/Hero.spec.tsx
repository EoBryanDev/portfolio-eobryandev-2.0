import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HERO_BUILT_IN } from '@/content/built-in/hero';
import { Hero } from './Hero';

// Mock GSAP and @gsap/react
vi.mock('gsap', () => {
  const gsap = {
    timeline: () => ({
      fromTo: vi.fn().mockReturnThis(),
      to: vi.fn().mockReturnThis(),
    }),
    fromTo: vi.fn(),
    to: vi.fn(),
  };
  return { default: gsap };
});

vi.mock('@gsap/react', () => ({
  useGSAP: (callback: () => void) => {
    // We execute the callback synchronously to cover the animation initialization
    // without actually animating anything in tests.
    callback();
  },
}));

const ok = { status: 'ok', data: HERO_BUILT_IN } as const;

describe('Hero', () => {
  it('renders built-in content', () => {
    render(<Hero content={ok} />);
    expect(
      screen.getAllByText(/MAURICIO BRYAN DE ANDRADE VIANA/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('Itu, São Paulo, Brasil.')).toBeDefined();
    expect(screen.getByText('DESENVOLVEDOR')).toBeDefined();
    expect(screen.getByText('FULLSTACK')).toBeDefined();
    expect(
      screen.getByText('Engenharia de Software, Cruzeiro do Sul 2025'),
    ).toBeDefined();
    expect(screen.getByAltText('Mauricio Bryan')).toBeDefined();
  });

  it('shows inline unavailable when education is missing', () => {
    render(
      <Hero
        content={{ status: 'ok', data: { ...HERO_BUILT_IN, education: null } }}
      />,
    );
    expect(screen.getByRole('status').textContent).toMatch(/indispon/);
    expect(screen.getByText('Indisponível no momento')).toBeDefined();
    expect(screen.getByText('Itu, São Paulo, Brasil.')).toBeDefined();
  });

  it('shows neutral dot and unavailable when location is missing', () => {
    const { container } = render(
      <Hero
        content={{ status: 'ok', data: { ...HERO_BUILT_IN, location: '' } }}
      />,
    );
    expect(container.querySelector('.animate-ping')).toBeNull();
    expect(container.querySelector('.bg-neutral-500.h-2')).not.toBeNull();
  });

  it('keeps the role block when role is missing', () => {
    render(
      <Hero content={{ status: 'ok', data: { ...HERO_BUILT_IN, role: '' } }} />,
    );
    expect(screen.getByText('Informação indisponível')).toBeDefined();
  });

  it('hides the portrait when null but keeps the section', () => {
    render(
      <Hero
        content={{ status: 'ok', data: { ...HERO_BUILT_IN, portrait: null } }}
      />,
    );
    expect(screen.queryByAltText('Mauricio Bryan')).toBeNull();
    expect(screen.getByText('FULLSTACK')).toBeDefined();
  });

  it('renders every field unavailable', () => {
    const { container } = render(<Hero content={{ status: 'unavailable' }} />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(container.querySelector('.animate-ping')).toBeNull();
    expect(screen.queryByAltText('Mauricio Bryan')).toBeNull();
  });
});
