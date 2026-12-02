import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PersonaWords } from './PersonaWords';

const h = vi.hoisted(() => ({
  tl: { to: vi.fn(), addLabel: vi.fn() },
  timeline: vi.fn(),
  matchMedia: vi.fn(),
  set: vi.fn(),
  revert: vi.fn(),
  mmQuery: '',
}));

vi.mock('gsap', () => {
  h.tl.to.mockReturnValue(h.tl);
  h.tl.addLabel.mockReturnValue(h.tl);
  h.timeline.mockReturnValue(h.tl);
  h.matchMedia.mockReturnValue({
    add: (q: string, fn: () => void) => {
      h.mmQuery = q;
      fn();
    },
    revert: h.revert,
  });
  return {
    default: {
      registerPlugin: vi.fn(),
      matchMedia: h.matchMedia,
      set: h.set,
      timeline: h.timeline,
      utils: {
        toArray: (selector: string) => document.querySelectorAll(selector),
      },
    },
  };
});

vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

vi.mock('@gsap/react', async () => {
  const { useEffect } = await import('react');
  return {
    useGSAP: (cb: () => void) => {
      useEffect(() => cb(), [cb]);
    },
  };
});

vi.mock('./ParticleBackground', () => ({ ParticleBackground: () => null }));

describe('PersonaWords Component', () => {
  it('renders without crashing', () => {
    render(<PersonaWords />);

    // Check if a word exists
    expect(screen.getByText('📚 eterno aprendiz')).toBeInTheDocument();
  });

  it('renders all the persona words', () => {
    render(<PersonaWords />);

    // Just checking for a few words
    expect(screen.getByText('📚 eterno aprendiz')).toBeInTheDocument();
    expect(screen.getByText('🌧️ pluviófilo')).toBeInTheDocument();
    expect(screen.getByText('💻 amante da tecnologia')).toBeInTheDocument();
    expect(screen.getByText('✨ otimista')).toBeInTheDocument();
  });

  it('renders the words as a list', () => {
    render(<PersonaWords />);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('animates only under no-preference (reduced motion stays static)', () => {
    render(<PersonaWords />);
    expect(h.mmQuery).toBe('(prefers-reduced-motion: no-preference)');
  });

  it('pins for words * 60% and snaps directionally to labels', () => {
    render(<PersonaWords />);
    const cfg = h.timeline.mock.calls[0][0].scrollTrigger;
    expect(cfg.pin).toBe(true);
    expect(cfg.end).toBe('+=240%');
    expect(cfg.snap.snapTo).toBe('labels');
    expect(cfg.snap.directional).toBe(true);
    expect(cfg.snap.duration.max).toBeLessThanOrEqual(0.5);
  });

  it('adds one label per word', () => {
    render(<PersonaWords />);
    const labels = h.tl.addLabel.mock.calls.map((c) => c[0]);
    expect(labels).toEqual(['word-0', 'word-1', 'word-2', 'word-3']);
  });
});
