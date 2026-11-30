import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorySection } from './StorySection';

const h = vi.hoisted(() => ({
  reduced: false,
  timeline: vi.fn(),
  refresh: vi.fn(),
  revert: vi.fn(),
}));

vi.mock('gsap', () => {
  const tl = { to: vi.fn().mockReturnThis() };
  h.timeline.mockImplementation(() => tl);
  return {
    default: {
      registerPlugin: vi.fn(),
      set: vi.fn(),
      timeline: h.timeline,
      utils: { toArray: (s: string, r: Element) => r.querySelectorAll(s) },
      matchMedia: () => ({
        add: (_q: string, fn: () => void) => {
          if (!h.reduced) fn();
        },
        revert: h.revert,
      }),
    },
  };
});
vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: { refresh: h.refresh },
}));
vi.mock('@gsap/react', async () => {
  const { useEffect } = await import('react');
  return {
    useGSAP: (cb: () => unknown, o: { dependencies: unknown[] }) =>
      useEffect(() => {
        const c = cb();
        return typeof c === 'function' ? (c as () => void) : undefined;
      }, o.dependencies),
  };
});

const passages = [
  { id: 'b', text: 'Segunda', order: 2 },
  { id: 'a', text: 'Primeira', order: 1 },
  { id: 'c', text: 'Terceira', order: 3 },
];

beforeEach(() => {
  h.reduced = false;
  h.timeline.mockClear();
  h.refresh.mockClear();
  h.revert.mockClear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as never;
});

describe('StorySection', () => {
  it('is a labelled section with a hidden h2 and passages ordered by order', () => {
    const { container } = render(<StorySection passages={passages} />);
    const section = container.querySelector('section');
    expect(section).toHaveAttribute('aria-labelledby', 'story-heading');
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass('sr-only');
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['Primeira', 'Segunda', 'Terceira']);
  });

  it('keeps every passage in the DOM, never aria-hidden, counter aria-hidden', () => {
    const { container } = render(<StorySection passages={passages} />);
    for (const t of ['Primeira', 'Segunda', 'Terceira']) {
      expect(screen.getByText(t)).toBeInTheDocument();
      expect(screen.getByText(t).closest('[aria-hidden="true"]')).toBeNull();
    }
    expect(container.querySelector('.story-counter')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(container.querySelector('.story-counter')?.textContent).toContain(
      '/ 03',
    );
  });

  it('builds one timeline and refreshes ScrollTrigger on mount; reverts on unmount', () => {
    const { unmount } = render(<StorySection passages={passages} />);
    expect(h.timeline).toHaveBeenCalledTimes(1);
    expect(h.timeline.mock.calls[0]?.[0].scrollTrigger).toMatchObject({
      pin: true,
      scrub: 1,
      end: '+=240%',
    });
    expect(h.refresh).toHaveBeenCalled();
    unmount();
    expect(h.revert).toHaveBeenCalled();
  });

  it('under reduced motion creates no timeline and keeps a static list', () => {
    h.reduced = true;
    const { container } = render(<StorySection passages={passages} />);
    expect(h.timeline).not.toHaveBeenCalled();
    expect(container.querySelector('section')).not.toHaveAttribute(
      'data-motion',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('renders nothing for zero passages', () => {
    const { container } = render(<StorySection passages={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
