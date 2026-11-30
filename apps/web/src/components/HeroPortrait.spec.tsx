import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HERO_BUILT_IN } from '@/content/built-in/hero';
import { HeroPortrait } from './HeroPortrait';

describe('HeroPortrait', () => {
  it('renders the image with alt and grayscale/translate classes', () => {
    render(<HeroPortrait image={HERO_BUILT_IN.portrait} />);
    const img = screen.getByAltText('Mauricio Bryan');
    expect(img.className).toContain('grayscale');
    expect(img.className).toContain('translate-x-4');
  });

  it('renders nothing for null', () => {
    const { container } = render(<HeroPortrait image={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('hides on error', () => {
    const { container } = render(
      <HeroPortrait image={HERO_BUILT_IN.portrait} />,
    );
    fireEvent.error(screen.getByAltText('Mauricio Bryan'));
    expect(container.firstChild).toBeNull();
  });
});
