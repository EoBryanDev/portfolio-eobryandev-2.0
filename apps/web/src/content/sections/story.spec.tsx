import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  flags: { storySection: true, contentApi: true },
  result: { status: 'ok', data: { passages: [] as unknown[] } } as unknown,
  load: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/flags', () => ({ getFlags: () => h.flags }));
vi.mock('../../lib/content', () => ({ parserFor: () => (x: unknown) => x }));
vi.mock('../../lib/content/load-section', () => ({ loadSection: h.load }));
vi.mock('../../components/StorySection', () => ({
  StorySection: ({ passages }: { passages: unknown[] }) => (
    <section data-testid="story">{passages.length}</section>
  ),
}));

import { StorySectionGate } from './story';

const one = {
  status: 'ok',
  data: { passages: [{ id: 'a', text: 't', order: 1 }] },
};

async function renderGate() {
  return render(await StorySectionGate());
}

beforeEach(() => {
  h.flags = { storySection: true, contentApi: true };
  h.load.mockReset();
  h.load.mockResolvedValue(one);
});

describe('StorySectionGate', () => {
  it('renders the section when both flags on and >= 1 passage', async () => {
    const { getByTestId } = await renderGate();
    expect(getByTestId('story')).toHaveTextContent('1');
  });

  it('renders nothing when storySection is off (no I/O)', async () => {
    h.flags = { storySection: false, contentApi: true };
    const { container } = await renderGate();
    expect(container).toBeEmptyDOMElement();
    expect(h.load).not.toHaveBeenCalled();
  });

  it('renders nothing when contentApi is off', async () => {
    h.flags = { storySection: true, contentApi: false };
    const { container } = await renderGate();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing with zero passages', async () => {
    h.load.mockResolvedValue({ status: 'ok', data: { passages: [] } });
    const { container } = await renderGate();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing on error (unavailable)', async () => {
    h.load.mockResolvedValue({ status: 'unavailable' });
    const { container } = await renderGate();
    expect(container).toBeEmptyDOMElement();
  });
});
