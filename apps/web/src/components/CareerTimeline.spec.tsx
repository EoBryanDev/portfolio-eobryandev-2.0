import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BUILT_IN_CAREER } from '../content/built-in/career';
import { CareerTimeline, type TCareerContent } from './CareerTimeline';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const ok: TCareerContent = { status: 'ok', data: BUILT_IN_CAREER };
const unavailable: TCareerContent = { status: 'unavailable' };

describe('CareerTimeline', () => {
  it('renders section title', () => {
    render(<CareerTimeline content={ok} />);
    expect(
      screen.getByText(/Trajetória Profissional & Educação/i),
    ).toBeDefined();
  });

  it('renders all milestone titles, organizations and periods (built-in)', () => {
    render(<CareerTimeline content={ok} />);
    expect(screen.getByText('Fullstack Developer')).toBeDefined();
    expect(
      screen.getByText('Bacharelado em Engenharia de Software'),
    ).toBeDefined();
    expect(
      screen.getByText('Técnico em Desenvolvimento Web Full Stack'),
    ).toBeDefined();
    expect(screen.getByText('Senior Sistemas (Senior Mega)')).toBeDefined();
    expect(
      screen.getByText(
        'Centro Universitário Nossa Senhora do Patrocínio (CEUNSP)',
      ),
    ).toBeDefined();
    // endDate null: the API period text is shown as is
    expect(BUILT_IN_CAREER.entries[0]?.endDate).toBeNull();
    expect(screen.getByText('Dez 2022 - Atualmente')).toBeDefined();
    expect(screen.getByText('2022 - 2025')).toBeDefined();
  });

  it('renders highlights', () => {
    render(<CareerTimeline content={ok} />);
    expect(screen.getByText('MEGA ERP')).toBeDefined();
    expect(screen.getByText('Javascript / Angular / Jasmine')).toBeDefined();
  });

  it('orders by `order` and alternates layout', () => {
    const [a, b, c] = BUILT_IN_CAREER.entries;
    if (!a || !b || !c) throw new Error('fixture');
    const { container } = render(
      <CareerTimeline
        content={{
          status: 'ok',
          data: {
            entries: [c, a, b].map((e, i) => ({
              ...e,
              order: [3, 1, 2][i] ?? 0,
            })),
          },
        }}
      />,
    );
    const items = container.querySelectorAll('.timeline-item');
    expect(items).toHaveLength(3);
    expect(items[0]?.textContent).toContain('Fullstack Developer');
    expect(items[2]?.textContent).toContain('Técnico em Desenvolvimento');
    expect(items[0]?.className).toContain('md:flex-row-reverse');
    expect(items[1]?.className).not.toContain('md:flex-row-reverse');
    expect(items[2]?.className).toContain('md:flex-row-reverse');
  });

  it('uses the work and education icons by type', () => {
    const { container } = render(<CareerTimeline content={ok} />);
    expect(container.querySelectorAll('.lucide-briefcase')).toHaveLength(1);
    expect(container.querySelectorAll('.lucide-graduation-cap')).toHaveLength(
      2,
    );
  });

  it('unavailable keeps the heading and the timeline line, no entries', () => {
    const { container } = render(<CareerTimeline content={unavailable} />);
    expect(container.querySelector('.timeline-line')).not.toBeNull();
    expect(container.querySelectorAll('.timeline-item')).toHaveLength(0);
    expect(screen.getByRole('status')).toBeDefined();
    expect(screen.getByText(/Trajetória Profissional/)).toBeDefined();
  });
});
