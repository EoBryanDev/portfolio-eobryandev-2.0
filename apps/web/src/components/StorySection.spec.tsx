import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorySection } from './StorySection';

const h = vi.hoisted(() => ({
  reduced: false,
  timeline: vi.fn(),
  refresh: vi.fn(),
  tl: { to: vi.fn().mockReturnThis() },
  revert: vi.fn(),
}));

vi.mock('gsap', () => {
  const tl = h.tl;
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
  h.tl.to.mockClear();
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

  it('stacks the trail above the current passage: 2 on desktop, rest at 0, all in DOM', () => {
    const four = [...passages, { id: 'd', text: 'Quarta', order: 4 }];
    render(<StorySection passages={four} />);
    const calls = h.tl.to.mock.calls as [
      unknown,
      Record<string, unknown>,
      number,
    ][];
    const trail = calls.filter(([, v]) => typeof v['y'] === 'function');
    // transition into passage 4 (at 2.75): ranks 1..3 -> 0.25, 0.12, 0
    const last = trail
      .filter(([, , at]) => at === 2.75)
      .map(([, v]) => v['opacity']);
    expect(last).toEqual([0, 0.12, 0.25]);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    const y = trail.find(([, , at]) => at === 0.75)?.[1]['y'] as () => number;
    expect(y()).toBeLessThan(0);
  });

  it('limits the trail to 1 passage on mobile', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
    render(<StorySection passages={passages} />);
    const calls = h.tl.to.mock.calls as [
      unknown,
      Record<string, unknown>,
      number,
    ][];
    const last = calls
      .filter(([, v]) => typeof v['y'] === 'function')
      .filter(([, , at]) => at === 1.75)
      .map(([, v]) => v['opacity']);
    expect(last).toEqual([0, 0.25]);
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
