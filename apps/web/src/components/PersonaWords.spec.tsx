import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonaWords } from './PersonaWords';

const h = vi.hoisted(() => ({
  mmQuery: '',
  mmCalls: 0,
  revert: vi.fn(),
  set: vi.fn(),
  disable: vi.fn(),
  tlTo: vi.fn(),
  observerOpts: undefined as Record<string, unknown> | undefined,
  stOpts: undefined as Record<string, unknown> | undefined,
  scroll: vi.fn(),
}));

vi.mock('gsap', () => {
  const tl = { to: h.tlTo, fromTo: vi.fn() };
  tl.to.mockReturnValue(tl);
  tl.fromTo.mockReturnValue(tl);
  return {
    default: {
      registerPlugin: vi.fn(),
      matchMedia: () => ({
        add: (q: string, fn: () => unknown) => {
          h.mmQuery = q;
          h.mmCalls++;
          fn();
        },
        revert: h.revert,
      }),
      set: h.set,
      killTweensOf: vi.fn(),
      timeline: () => tl,
      delayedCall: vi.fn(),
      utils: {
        toArray: (selector: string) => document.querySelectorAll(selector),
      },
    },
  };
});

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: {
    create: (opts: Record<string, unknown>) => {
      h.stOpts = opts;
      return {
        start: 100,
        end: 200,
        isActive: false,
        scroll: h.scroll,
        kill: vi.fn(),
      };
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  },
}));

vi.mock('gsap/Observer', () => ({
  Observer: {
    create: (opts: Record<string, unknown>) => {
      h.observerOpts = opts;
      return {
        isEnabled: false,
        enable: vi.fn(),
        disable: h.disable,
        kill: vi.fn(),
      };
    },
  },
}));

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
  beforeEach(() => {
    h.mmCalls = 0;
  });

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
    expect(h.mmCalls).toBe(1);
  });

  it('pins for about one viewport (not a few px) and no scrub', () => {
    render(<PersonaWords />);
    expect(h.stOpts?.pin).toBe(true);
    expect(h.stOpts?.scrub).toBeUndefined();
    expect(h.stOpts?.invalidateOnRefresh).toBe(true);
    expect(h.stOpts?.end).toBeDefined();
    const end = (h.stOpts as { end: () => string }).end();
    expect(Number(end.replace('+=', ''))).toBeGreaterThanOrEqual(400);
  });

  it('steps by wheel via Observer with a gesture tolerance and preventDefault', () => {
    render(<PersonaWords />);
    expect(h.observerOpts?.type).toBe('wheel');
    expect(h.observerOpts?.preventDefault).toBe(true);
    expect(typeof h.observerOpts?.onUp).toBe('function');
    expect(typeof h.observerOpts?.onDown).toBe('function');
  });

  it('turns the Observer off when the scroll leaves the pinned range', () => {
    render(<PersonaWords />);
    h.disable.mockClear();
    (h.stOpts as { onLeave: () => void }).onLeave();
    (h.stOpts as { onLeaveBack: () => void }).onLeaveBack();
    expect(h.disable).toHaveBeenCalledTimes(2);
  });

  it('keeps all words in the DOM for the static (reduced motion) list', () => {
    render(<PersonaWords />);
    expect(document.querySelectorAll('.persona-word')).toHaveLength(4);
  });
});
