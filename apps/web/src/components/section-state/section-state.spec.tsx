import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CAREER_COPY, PROJECTS_COPY, TECH_STACK_COPY } from '../section-copy';
import {
  CareerSkeleton,
  HeroSkeleton,
  InlineUnavailable,
  ProjectsSkeleton,
  RetryButton,
  SectionUnavailable,
  TechStackSkeleton,
} from './index';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

beforeEach(() => refresh.mockClear());

describe('RetryButton', () => {
  it('is a link to / with touch target and focus ring', () => {
    render(<RetryButton />);
    const link = screen.getByRole('link', { name: 'Tentar novamente' });
    expect(link).toHaveAttribute('href', '/');
    expect(link.className).toContain('min-h-11');
    expect(link.className).toContain('focus-visible:ring-2');
  });

  it('click refreshes the router and prevents navigation', () => {
    render(<RetryButton />);
    const link = screen.getByRole('link', { name: 'Tentar novamente' });
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('is keyboard focusable', () => {
    render(<RetryButton />);
    const link = screen.getByRole('link');
    link.focus();
    expect(link).toHaveFocus();
  });
});

describe('SectionUnavailable', () => {
  it('renders pt-BR copy in a polite status region with retry', () => {
    render(<SectionUnavailable />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Conteúdo temporariamente indisponível');
    expect(status).toHaveTextContent('Tente novamente em instantes');
    expect(
      screen.getByRole('link', { name: 'Tentar novamente' }),
    ).toBeVisible();
    expect(status.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('reserves a min-height so the fallback does not collapse the page', () => {
    const { container } = render(<SectionUnavailable />);
    expect((container.firstChild as HTMLElement).className).toContain(
      'min-h-80',
    );
  });
});

describe('InlineUnavailable', () => {
  it('renders default and custom copy', () => {
    const { rerender } = render(<InlineUnavailable />);
    expect(screen.getByText('Indisponível no momento')).toBeInTheDocument();
    rerender(<InlineUnavailable label="Informação indisponível" />);
    expect(screen.getByText('Informação indisponível')).toBeInTheDocument();
  });
});

describe('skeletons', () => {
  it.each([
    ['HeroSkeleton', HeroSkeleton],
    ['TechStackSkeleton', TechStackSkeleton],
    ['CareerSkeleton', CareerSkeleton],
    ['ProjectsSkeleton', ProjectsSkeleton],
  ])('%s is aria-busy and pulses only when motion is allowed', (_n, C) => {
    const { container } = render(<C />);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    const html = container.innerHTML;
    expect(html).not.toMatch(/(^|[\s"])animate-pulse/);
    expect(html).toContain('motion-safe:animate-pulse');
  });

  it.each([
    [TechStackSkeleton, TECH_STACK_COPY],
    [CareerSkeleton, CAREER_COPY],
    [ProjectsSkeleton, PROJECTS_COPY],
  ])('renders the real heading and intro', (C, copy) => {
    render(<C />);
    expect(
      screen.getByRole('heading', { level: 2, name: copy.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(copy.intro)).toBeInTheDocument();
  });

  it('ProjectsSkeleton has 4 cards at 16:9', () => {
    const { container } = render(<ProjectsSkeleton />);
    expect(container.querySelectorAll('.aspect-video')).toHaveLength(4);
  });

  it('CareerSkeleton has 3 hollow ring dots, TechStack 3 cards', () => {
    const c = render(<CareerSkeleton />).container;
    expect(c.querySelectorAll('.h-40')).toHaveLength(3);
    const t = render(<TechStackSkeleton />).container;
    expect(t.querySelectorAll('.px-8.py-6')).toHaveLength(3);
  });
});
