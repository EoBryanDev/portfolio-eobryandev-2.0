import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProjectImage } from './ProjectImage';

const IMAGE = {
  url: 'https://assets.example.test/p/a.webp',
  alt: 'Capa',
  width: 1600,
  height: 900,
};

describe('ProjectImage', () => {
  it('renders the image in the 16:9 box', () => {
    const { container } = render(<ProjectImage image={IMAGE} title="T" />);
    expect(screen.getByRole('img', { name: 'Capa' })).toBeDefined();
    expect(container.firstElementChild?.className).toContain('aspect-video');
    expect(screen.queryByText('Sem imagem')).toBeNull();
  });

  it('shows the fallback when image is null', () => {
    const { container } = render(<ProjectImage image={null} title="T" />);
    expect(screen.getByText('Sem imagem')).toBeDefined();
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.firstElementChild?.className).toContain('aspect-video');
  });

  it('swaps to the fallback on error', () => {
    render(<ProjectImage image={IMAGE} title="T" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('Sem imagem')).toBeDefined();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('disables the fade transition under reduced motion', () => {
    render(<ProjectImage image={IMAGE} title="T" />);
    expect(screen.getByRole('img').className).toContain(
      'motion-reduce:transition-none',
    );
  });
});
